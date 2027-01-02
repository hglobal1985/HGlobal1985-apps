"""第二步：聽寫。一次跑一個模型，用 vLLM；每一段都不超過 30 秒。"""
import os

import numpy as np

from .clean import collapse, tidy, trouble
from .common import RATE, WORK, Clock, log, model, read, write

MANY = 16            # 同時聽幾段
WORDS = 80           # 詞庫最多給幾個（杜杜龍定案：20～50 個，最多 80）


def quiet_middle(audio: np.ndarray) -> int:
    """中間一半裡面最安靜的地方（0.2 秒平均），重聽的時候從這裡分成兩半。"""
    step = RATE // 5
    loud = [float(np.abs(audio[i:i + step]).mean()) for i in range(len(audio) // 4, 3 * len(audio) // 4, step // 2)]
    return len(audio) // 4 + int(np.argmin(loud)) * (step // 2) + step // 2


class Ears:
    def __init__(self, name: str) -> None:
        from vllm import LLM
        folder = model(name)
        self.whisper = read(folder / "config.json")["architectures"][0].startswith("Whisper")
        self.room = 448 if self.whisper else 2048
        self.llm = LLM(
            model=str(folder), dtype="bfloat16", seed=0, max_model_len=self.room, max_num_seqs=MANY,
            limit_mm_per_prompt={"audio": 1}, gpu_memory_utilization=float(os.environ.get("ASR_GPU", "0.8")),
            # 0 是不做加速準備、馬上開始；跑得久才划算開到 2。哪個省錢，試做時量了才知道
            optimization_level=int(os.environ.get("ASR_FAST", "0")),
            # 模型在雲端空間上，先從頭到尾讀一遍比跳著讀快很多。
            # 不用 eager：它會在記憶體裡同時放兩份，16 GiB 的主機放不下
            safetensors_load_strategy="prefetch",
            release_weight_page_cache=True,      # 搬進顯示卡以後，把讀檔佔用的記憶體還回去
        )
        self.tokens = self.llm.get_tokenizer()

    def prompt(self, audio: np.ndarray, words: list[str]) -> tuple[dict, int]:
        """回（要給模型的東西，最多可以寫幾個字碼）。"""
        sound = {"audio": (audio, RATE)}
        if not self.whisper:
            return {"multi_modal_data": sound, "prompt": (
                f"<|im_start|>system\n{' '.join(words)}<|im_end|>\n"
                "<|im_start|>user\n<|audio_start|><|audio_pad|><|audio_end|><|im_end|>\n"
                "<|im_start|>assistant\nlanguage Chinese<asr_text>")}, 512
        # Breeze 全部只放得下 448 個字碼：詞庫最多用 200，放不下的從後面拿掉，剩下的都留給逐字稿
        kept = list(words)
        long = lambda: len(self.tokens.encode(" " + " ".join(kept), add_special_tokens=False))
        while kept and long() > 200:
            kept.pop()
        before = f"<|startofprev|> {' '.join(kept)}" if kept else ""
        return {"encoder_prompt": {"prompt": "", "multi_modal_data": sound},
                "decoder_prompt": f"{before}<|startoftranscript|><|zh|><|transcribe|><|notimestamps|>"}, self.room - 10 - (long() if kept else 0)

    def hear(self, asks: list[tuple[np.ndarray, list[str]]]) -> list[dict]:
        from vllm import SamplingParams
        prompts = [self.prompt(a, w) for a, w in asks]
        # 溫度 0：同一段聲音每次都要聽出一樣的字
        how = [SamplingParams(temperature=0, max_tokens=most, logprobs=1) for _, most in prompts]
        out = []
        for got in self.llm.generate([p for p, _ in prompts], how, use_tqdm=False):
            best = got.outputs[0]
            out.append({"text": tidy(best.text), "sure": round(best.cumulative_logprob / max(1, len(best.token_ids)), 3),
                        "cut": best.finish_reason == "length"})
        return out


def listen(ears: Ears, parts: list[np.ndarray], words: list[str]) -> list[dict]:
    """先全部聽一次；看起來亂寫的，分成兩半、不給詞庫，再聽一次。還是不行就留標記。"""
    first = ears.hear([(p, words) for p in parts])
    wrong = {i: t for i, (p, r) in enumerate(zip(parts, first)) if (t := trouble(r["text"], len(p) / RATE, words, r["cut"]))}
    if wrong:
        halves = [h for i in wrong for c in [quiet_middle(parts[i])] for h in (parts[i][:c], parts[i][c:])]
        again = ears.hear([(h, []) for h in halves])
        for n, (i, why) in enumerate(wrong.items()):
            a, b = again[2 * n:2 * n + 2]
            fixed = not any(trouble(r["text"], len(h) / RATE, words, r["cut"]) for r, h in ((a, halves[2 * n]), (b, halves[2 * n + 1])))
            if fixed:
                first[i] = {"text": (a["text"] + b["text"]).strip(), "sure": min(a["sure"], b["sure"]), "note": f"{why}，重聽過"}
            else:
                first[i] = {**first[i], "text": collapse(first[i]["text"]), "note": f"{why}，要人看"}
    for r in first:
        r.pop("cut", None)
    return first


def main(job: dict, name: str) -> dict:
    clock = Clock()
    ears = Ears(name)
    clock.lap("load")
    for clip in job["clips"]:
        plan = read(WORK / f"{clip['id']}.plan.json")
        audio = np.load(WORK / f"{clip['id']}.npy", mmap_mode="r")
        parts = [np.array(audio[int(a * RATE):int(b * RATE)]) for a, b in plan["lines"]]
        heard = listen(ears, parts, clip["words"][:WORDS])
        write(WORK / f"{clip['id']}.hear-{name}.json",
              [{"from": a, "to": b, **h} for (a, b), h in zip(plan["lines"], heard)])
        notes = [h["note"] for h in heard if "note" in h]
        log(f"{clip['id']}：{name} 聽完 {len(parts)} 段{'，' + '、'.join(notes) if notes else ''}")
    clock.lap("work")
    return clock.times
