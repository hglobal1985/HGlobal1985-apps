"""第四步：誰在講。先切成十分鐘一段各自分，再把同一個人接起來。

模型一次最多分八個人，課程可能有 12～40 個人，所以不整支一次分（杜杜龍定案）。
接人的時候用的聲音特徵只在記憶體裡比，做完就丟，不存檔、不寫進結果。
"""
import numpy as np
import torch

from .common import RATE, model

STEP = 0.01                       # 模型每 10 毫秒判斷一次
WINDOW, OVERLAP = 600, 120        # 十分鐘一段、重疊兩分鐘
SMALL, SMALL_OVERLAP = 210, 60    # 一段裡八個位子都滿了，改切小段
SAME = 0.60                       # 兩段聲音像到這樣才當同一個人（試做以後再調）
ENOUGH = 1.5                      # 至少要有這麼多秒單獨講話，才拿來比聲音


def pieces(total: float, size: float, overlap: float) -> list[tuple[float, float]]:
    out, a = [], 0.0
    while True:
        b = min(a + size, total)
        if total - b < overlap:      # 剩一點點就併進這一段
            b = total
        out.append((a, b))
        if b >= total:
            return out
        a = b - overlap


def runs(on: np.ndarray) -> list[tuple[int, int]]:
    edge = np.flatnonzero(np.diff(np.concatenate([[0], on.astype(np.int8), [0]])))
    return list(zip(edge[::2].tolist(), edge[1::2].tolist()))


def link(before: list[dict], now: list[dict], people: list[np.ndarray | None]) -> None:
    """now 裡每個人要接到 people 的哪一位；接不到就是新的人。直接寫進 now 的 id。

    先看重疊的那兩分鐘：兩段都說同一時間有人在講，就是同一個人，這最可靠。
    沒有重疊可以看的，才比聲音。同一段裡的兩個人不可以接到同一位。
    """
    pairs = []
    for i, n in enumerate(now):
        for b in before:
            both, either = (b["tail"] & n["head"]).sum(), (b["tail"] | n["head"]).sum()
            if either and both * STEP >= 1.0 and both / either >= 0.5:
                pairs.append((2 + both / either, i, b["id"]))
        for p, voice in enumerate(people):
            if voice is not None and n["voice"] is not None:
                like = float(voice @ n["voice"] / np.linalg.norm(voice))
                if like >= SAME:
                    pairs.append((like, i, p))
    used: set[int] = set()
    for _, i, p in sorted(pairs, reverse=True):
        if now[i].get("id") is None and p not in used:
            now[i]["id"] = p
            used.add(p)
    for n in now:
        if n.get("id") is None:
            n["id"] = len(people)
            people.append(None)
        if n["voice"] is not None:
            old = people[n["id"]]
            people[n["id"]] = n["voice"] * n["talk"] + (0 if old is None else old)     # 講越久的越算數


def tidy(found: list[tuple[float, float, int]]) -> list[dict]:
    """同一個人停不到半秒就接起來，不到 0.3 秒的不算；編號照第一次開口的順序。"""
    out: list[dict] = []
    last: dict[int, dict] = {}
    for a, b, p in sorted(found):
        if p in last and a - last[p]["to"] < 0.5:
            last[p]["to"] = max(last[p]["to"], b)
        else:
            last[p] = {"from": a, "to": b, "who": p}
            out.append(last[p])
    out = [x for x in out if x["to"] - x["from"] >= 0.3]
    order: dict[int, int] = {}
    for x in out:
        x["who"] = order.setdefault(x["who"], len(order) + 1)
        x["from"], x["to"] = round(x["from"], 2), round(x["to"], 2)
    return out


class Splitter:
    def __init__(self, device: str) -> None:
        from transformers import AutoModelForAudioFrameClassification, AutoProcessor
        from .prep import session
        folder = model("diarization")
        self.ready = AutoProcessor.from_pretrained(folder)
        self.net = AutoModelForAudioFrameClassification.from_pretrained(folder).to(device).eval()
        self.match = session(model("speaker-match") / "cnceleb_resnet34_LM.onnx")

    @torch.inference_mode()
    def active(self, audio: np.ndarray) -> np.ndarray:
        """回 [每 10 毫秒, 八個位子] 有沒有在講。"""
        inputs = self.ready(audio, sampling_rate=RATE).to(self.net.device, dtype=self.net.dtype)
        return (self.net(**inputs).logits[0].sigmoid() > 0.5).cpu().numpy()

    def voice(self, audio: np.ndarray, on: np.ndarray, others: np.ndarray) -> np.ndarray | None:
        """只有這個人在講的地方，挑最長的幾段，最多 20 秒。前處理照模型的 config.yaml。"""
        from torchaudio.compliance.kaldi import fbank
        alone = sorted(runs(on & ~others), key=lambda r: r[0] - r[1])[:8]
        alone = [r for r in alone if (r[1] - r[0]) * STEP >= 0.5]
        if sum(b - a for a, b in alone) * STEP < ENOUGH:
            return None
        hop = int(STEP * RATE)
        sound = np.concatenate([audio[a * hop:b * hop] for a, b in alone])[:20 * RATE]
        feats = fbank(torch.from_numpy(sound)[None] * 32768, num_mel_bins=80, frame_length=25, frame_shift=10,
                      dither=0.0, sample_frequency=RATE, window_type="hamming").numpy()
        found = self.match.run(None, {"feats": (feats - feats.mean(axis=0))[None]})[0][0]
        return found / np.linalg.norm(found)

    def split(self, audio: np.ndarray, size: float = WINDOW, overlap: float = OVERLAP) -> list[tuple[float, float]]:
        """要切成哪幾段：八個位子都有人講超過兩秒的那一段，再切小。"""
        out = []
        for a, b in pieces(len(audio) / RATE, size, overlap):
            on = self.active(audio[int(a * RATE):int(b * RATE)])
            full = (on.sum(axis=0) * STEP > 2).sum() >= 8
            if full and b - a > SMALL + SMALL_OVERLAP:
                small = [(a + x, a + y) for x, y in pieces(b - a, SMALL, SMALL_OVERLAP)]
                out += [(x, y, self.active(audio[int(x * RATE):int(y * RATE)])) for x, y in small]
            else:
                out.append((a, b, on))
        return out

    def who(self, audio: np.ndarray) -> list[dict]:
        people: list[np.ndarray | None] = []
        found: list[tuple[float, float, int]] = []
        before: list[dict] = []
        parts = self.split(audio)
        for n, (a, b, on) in enumerate(parts):
            ahead = parts[n + 1][0] if n + 1 < len(parts) else b             # 下一段從哪裡開始
            behind = parts[n - 1][1] if n else a                             # 上一段到哪裡
            lap_in, lap_out = round((behind - a) / STEP), round((b - ahead) / STEP)
            sound = audio[int(a * RATE):int(b * RATE)]
            now = []
            for s in range(on.shape[1]):
                if on[:, s].sum() * STEP < 0.3:
                    continue
                now.append({"seat": s, "talk": float(on[:, s].sum() * STEP), "head": on[:lap_in, s],
                            "tail": on[len(on) - lap_out:, s] if lap_out else on[:0, s],
                            "voice": self.voice(sound, on[:, s], np.delete(on, s, axis=1).any(axis=1))})
            cut = min([len(x["tail"]) for x in before] + [lap_in])           # 兩邊算的格數可能差一格
            for x in before:
                x["tail"] = x["tail"][:cut]
            for x in now:
                x["head"] = x["head"][:cut]
            link(before, now, people)
            # 重疊的兩分鐘，前半聽上一段的、後半聽這一段的
            start = a + lap_in * STEP / 2
            stop = b - lap_out * STEP / 2
            for x in now:
                for i, j in runs(on[:, x["seat"]]):
                    i, j = max(a + i * STEP, start), min(a + j * STEP, stop)
                    if j > i:
                        found.append((i, j, x["id"]))
            before = now
        return tidy(found)
