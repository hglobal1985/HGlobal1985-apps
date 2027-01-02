"""第三、四步一起跑：對每個字的時間、分出誰在講。兩個模型都小，放在同一次載入。"""
import numpy as np
import torch

from .common import RATE, WORK, Clock, log, read, write
from .units import missed, snap


def main(job: dict) -> dict:
    from .align import Aligner
    from .who import Splitter
    device = "cuda" if torch.cuda.is_available() else "cpu"
    clock = Clock()
    aligner = Aligner(device)
    splitter = Splitter(device) if job.get("who") else None
    clock.lap("load")
    for clip in job["clips"]:
        plan = read(WORK / f"{clip['id']}.plan.json")
        audio = np.load(WORK / f"{clip['id']}.npy")
        parts = [audio[int(a * RATE):int(b * RATE)] for a, b in plan["lines"]]
        for name in job["hear"]:
            at = WORK / f"{clip['id']}.hear-{name}.json"
            if not at.is_file():
                continue
            lines = read(at)
            for line, words in zip(lines, aligner.align(parts, [x["text"] for x in lines])):
                # 換成整支聲音的第幾秒
                whole = [[i, n, line["from"] + a, line["from"] + b] for i, n, a, b in words]
                line["words"] = snap(line["text"], whole, plan["talk"])
                if gone := missed(line["words"], plan["talk"], line["from"], line["to"]):
                    line["missed"] = gone
            write(at.with_name(f"{clip['id']}.done-{name}.json"), lines)
            gone = sum(b - a for x in lines for a, b in x.get("missed", []))
            log(f"{clip['id']}：{name} 對好時間，可能漏聽 {gone:.0f} 秒")
        clock.lap("align")
        if splitter:
            who = splitter.who(audio)
            write(WORK / f"{clip['id']}.who.json", who)
            log(f"{clip['id']}：分出 {len({x['who'] for x in who})} 個人")
            clock.lap("who")
    return clock.times
