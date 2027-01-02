"""第一步：解開聲音、找停頓、分辨音樂和掌聲、切段。只用處理器，不用顯示卡。"""
import concurrent.futures
import pathlib
import subprocess

import numpy as np

from .common import RATE, WORK, Clock, log, model, read, write
from .cut import lines, skips, spans

STEP = 2.0                                    # 每兩秒判斷一次是什麼聲音
SPEECH = [0, 1, 2, 3, 4, 5]                   # 編號是 AudioSet 的，寫在 sound-events 的 config.json
MUSIC, SINGING = [137], [27, 32, 33, 34, 35]
CLAP, LAUGH = [63, 66, 67], [16, 17, 20]


def decode(path: str) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
        capture_output=True, check=True).stdout
    audio = np.frombuffer(raw, np.float32)
    if len(audio) < RATE // 2:
        raise ValueError(f"{path} 解出來不到半秒，檔案可能是壞的")
    return audio


def session(path: pathlib.Path):
    import onnxruntime as ort
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1   # 一支聲音一個處理器，四支一起做
    return ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])


def hear_sounds(audio: np.ndarray) -> dict[str, list[float]]:
    size = int(STEP * RATE)
    parts = np.zeros((-(-len(audio) // size), size), np.float32)
    parts.reshape(-1)[:len(audio)] = audio
    run = session(model("sound-events") / "model.onnx")
    scores = np.concatenate([run.run(None, {"waveform": parts[i:i + 16]})[0] for i in range(0, len(parts), 16)])
    top = lambda ids: [round(float(x), 3) for x in scores[:, ids].max(axis=1)]
    return {"speech": top(SPEECH), "music": top(MUSIC + SINGING), "clap": top(CLAP), "laugh": top(LAUGH)}


def find_talk(audio: np.ndarray) -> list[tuple[float, float]]:
    from silero_vad import load_silero_vad
    from silero_vad.sequence_vad import get_speech_timestamps_sequence
    found = get_speech_timestamps_sequence(
        audio, load_silero_vad(sequence=True), min_silence_duration_ms=150, speech_pad_ms=0, max_speech_duration_s=29)
    return [(round(t["start"] / RATE, 3), round(t["end"] / RATE, 3)) for t in found]


def one(clip: dict) -> dict:
    clock = Clock()
    audio = decode(clip["audio"])
    np.save(WORK / f"{clip['id']}.npy", audio)
    clock.lap("decode")
    end = round(len(audio) / RATE, 3)
    talk = find_talk(audio)
    clock.lap("talk")
    heard = hear_sounds(audio)
    clock.lap("sounds")
    skip = skips(heard["music"], heard["speech"], STEP, end)
    plan = {
        "id": clip["id"], "seconds": end, "lines": lines(talk, skip, end), "skip": skip, "talk": talk,
        "sounds": {k: spans([x >= 0.3 for x in heard[k]], STEP, end) for k in ("music", "clap", "laugh")},
        "times": clock.times,
    }
    write(WORK / f"{clip['id']}.plan.json", plan)
    return plan


def main(job: dict) -> dict:
    with concurrent.futures.ProcessPoolExecutor(4) as pool:
        for p in pool.map(one, job["clips"]):
            log(f"{p['id']}：{p['seconds']:.0f} 秒，切成 {len(p['lines'])} 段，跳過純音樂 {len(p['skip'])} 段，{p['times']}")
    return {}
