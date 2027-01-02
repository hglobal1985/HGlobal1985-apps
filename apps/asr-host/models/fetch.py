"""在 Cloud Build 裡跑：把 manifest.json 列的模型抓下來、逐檔核對檢查碼。

有任何一個檔對不上就整個停（不上傳）。用法：python3 fetch.py 存放的資料夾 [只抓哪幾個模型…]
"""
import concurrent.futures
import hashlib
import json
import pathlib
import sys
import time

from huggingface_hub import hf_hub_download

TRIES = 4


def digest(path: pathlib.Path, want: dict) -> bool:
    """大檔核對 SHA-256；小檔照 git 的算法（前面多一段「blob 長度」）核對。"""
    if path.stat().st_size != want["size"]:
        return False
    if "sha256" in want:
        h, expect = hashlib.sha256(), want["sha256"]
    else:
        h, expect = hashlib.sha1(f'blob {want["size"]}\0'.encode()), want["git"]
    with path.open("rb") as f:
        while chunk := f.read(8 << 20):
            h.update(chunk)
    return h.hexdigest() == expect


def fetch(model: dict, file: dict, root: pathlib.Path) -> int:
    folder = root / model["name"]
    for n in range(1, TRIES + 1):
        try:
            got = pathlib.Path(hf_hub_download(model["repo"], file["path"], revision=model["revision"], local_dir=folder))
            if digest(got, file):
                return file["size"]
            got.unlink()
            problem = "檢查碼不對"
        except Exception as e:  # 網路斷、對方太忙：等一下再抓
            problem = f"{type(e).__name__}: {e}"
        print(f'{model["name"]}/{file["path"]} 第 {n} 次沒成功：{problem}', flush=True)
        time.sleep(5 * n)
    raise SystemExit(f'停止：{model["name"]}/{file["path"]} 抓了 {TRIES} 次都不行')


def main() -> None:
    root, only = pathlib.Path(sys.argv[1]), set(sys.argv[2:])
    models = json.loads(pathlib.Path(__file__).with_name("manifest.json").read_text(encoding="utf-8"))
    models = [m for m in models if not only or m["name"] in only]
    began = time.time()
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for m in models:
            size = sum(pool.map(lambda f, m=m: fetch(m, f, root), m["files"]))
            print(f'{m["name"]}：{len(m["files"])} 個檔、{size / 1e9:.2f} GB 都對', flush=True)
    print(f"全部核對完成，{time.time() - began:.0f} 秒")


main()
