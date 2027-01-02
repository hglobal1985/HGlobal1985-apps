"""主機的入口。工作單是一個 JSON：

{"clips": [{"id": "90", "audio": "in/90.m4a", "words": ["紐崔萊", …]}],
 "hear": ["qwen3-asr", …], "who": true}

用法：python3 -m host.run /work/jobs/名稱.json　結果放在 /work/out/名稱/。

每一步是一個獨立的程式，做完就結束：顯示卡的記憶體一定還乾淨，一步壞掉也不會拖垮前面做好的。
每一步做完馬上存，時間到被關掉，前面的成績還在。不會自己重試（重試要花錢）。
"""
import importlib
import json
import os
import pathlib
import re
import subprocess
import sys
import time

from .common import WORK, log, read, write

# 暫存磁碟剛掛上來是空的，這些資料夾要先建好，不然有的套件會改寫到記憶體裡，或直接停掉
TEMP = ["HOME", "TMPDIR", "HF_HOME", "XDG_CACHE_HOME", "VLLM_CACHE_ROOT", "TORCHINDUCTOR_CACHE_DIR", "TRITON_CACHE_DIR"]

ASR = ["qwen3-asr", "qwen3-asr-zh-tw", "tea-asr", "breeze-asr-25", "breeze-asr-26"]
LIMIT = int(os.environ.get("ASR_SECONDS", "1500"))     # 自己最多跑幾秒，要比雲端的上限短，才來得及存
BEGAN = time.monotonic()


def check(job: dict, home: pathlib.Path) -> dict:
    """工作單寫錯，在載入模型、開始花錢以前就停。"""
    ids = [c["id"] for c in job["clips"]]
    if not ids or len(set(ids)) != len(ids) or not all(re.fullmatch(r"[\w-]{1,64}", i) for i in ids):
        sys.exit("工作單的編號是空的、重複，或有不能用的字")
    wrong = [h for h in job["hear"] if h not in ASR]
    if not job["hear"] or wrong:
        sys.exit(f"工作單的聽寫模型不對：{wrong}")
    for c in job["clips"]:
        c["words"] = [re.sub(r"[<>|\s]+", " ", w).strip() for w in c.get("words", [])]     # 詞庫裡不可以夾帶模型的控制符號
        c["audio"] = str(home / c["audio"])
        if not pathlib.Path(c["audio"]).is_file():
            sys.exit(f"找不到聲音檔：{c['audio']}")
    return job


def step(*args: str) -> dict:
    left = LIMIT - (time.monotonic() - BEGAN)
    name = "-".join(args)
    if left < 30:
        return {"failed": "時間不夠，沒有做"}
    log(f"開始 {name}，還有 {left:.0f} 秒")
    began = time.monotonic()
    try:
        code = subprocess.run([sys.executable, "-m", "host.run", "--step", *args], timeout=left).returncode
    except subprocess.TimeoutExpired:
        code = "時間到"
    took = {"all": round(time.monotonic() - began, 1)}
    at = WORK / f"time-{name}.json"
    if code == 0 and at.is_file():
        return {**took, **read(at)}
    return {**took, "failed": str(code)}


def card() -> str:
    try:
        return subprocess.run(["nvidia-smi", "--query-gpu=name,driver_version,memory.total", "--format=csv,noheader"],
                              capture_output=True, text=True, timeout=20).stdout.strip()
    except OSError:
        return "沒有顯示卡"


def main(path: str) -> None:
    at = pathlib.Path(path)
    home, out = at.parent.parent, at.parent.parent / "out" / at.stem
    job = check(json.loads(at.read_text(encoding="utf-8")), home)
    for at in [WORK, *(pathlib.Path(os.environ[name]) for name in TEMP if os.environ.get(name))]:
        at.mkdir(parents=True, exist_ok=True)
    write(WORK / "job.json", job)
    report = {"card": card(), "steps": {}}

    def keep(found: str) -> None:
        for f in sorted(WORK.glob(found)):
            write(out / f.name, read(f))

    def do(save: str, *args: str) -> bool:
        report["steps"]["-".join(args)] = got = step(*args)
        keep(save)
        report["seconds"] = round(time.monotonic() - BEGAN, 1)
        write(out / "report.json", report)
        log(f"{'-'.join(args)}：{got}")
        return "failed" not in got

    good = do("*.plan.json", "prep")
    if good:
        heard = [do(f"*.hear-{name}.json", "hear", name) for name in job["hear"]]
        good = all(heard)
        if any(heard):                       # 一個都沒聽成就停，不再開下一步花錢
            good = do("*.done-*.json", "mark") and good
            keep("*.who.json")
    log(f"{'全部做完' if good else '有沒做完的'}，一共 {report['seconds']} 秒")
    sys.exit(0 if good else 1)


if __name__ == "__main__":
    if sys.argv[1] == "--step":
        name, rest = sys.argv[2], sys.argv[3:]
        write(WORK / f"time-{'-'.join(sys.argv[2:])}.json", importlib.import_module(f"host.{name}").main(read(WORK / "job.json"), *rest))
    else:
        main(sys.argv[1])
