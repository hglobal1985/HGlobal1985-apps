"""大家共用的：資料夾、模型放在哪、讀寫檔案、印紀錄。"""
import json
import os
import pathlib
import shutil
import sys
import time

RATE = 16000                                                     # 所有模型都吃 16 kHz 單聲道
MODELS = pathlib.Path(os.environ.get("ASR_MODELS", "/mnt/models"))   # 唯讀掛載的模型空間
WORK = pathlib.Path(os.environ.get("ASR_WORK", "/tmp/asr"))          # 這一次執行的暫存，關機就沒了
LOCK = pathlib.Path(__file__).resolve().parent.parent / "models" / "manifest.json"


def log(text: str) -> None:
    print(text, flush=True)


def model(name: str) -> pathlib.Path:
    """模型的資料夾。少檔、大小不對就停：不可以拿壞掉的模型硬跑。"""
    lock = next((m for m in json.loads(LOCK.read_text(encoding="utf-8")) if m["name"] == name), None)
    if lock is None:
        sys.exit(f"{name} 不在鎖定的清單裡")
    folder = MODELS / name / lock["revision"][:12]
    if not (folder / "manifest.json").is_file():
        sys.exit(f"{name} 還沒有下載完整（{folder} 沒有 manifest.json）")
    bad = [f["path"] for f in lock["files"] if not (folder / f["path"]).is_file() or (folder / f["path"]).stat().st_size != f["size"]]
    if bad:
        sys.exit(f"{name} 有檔案不見或大小不對：{'、'.join(bad)}")
    return folder


def read(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path: pathlib.Path, data) -> None:
    """先寫好再搬過去，中途被關掉也不會留下半個檔。"""
    path.parent.mkdir(parents=True, exist_ok=True)
    half = WORK / f".half-{os.getpid()}"
    half.parent.mkdir(parents=True, exist_ok=True)
    half.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    shutil.copyfile(half, path)
    half.unlink()


class Clock:
    """載入和真正在做的秒數分開記，才知道錢花在哪裡。"""

    def __init__(self) -> None:
        self.at = time.monotonic()
        self.times: dict[str, float] = {}

    def lap(self, name: str) -> None:
        now = time.monotonic()
        self.times[name] = round(self.times.get(name, 0) + now - self.at, 2)
        self.at = now
