"""在 Cloud Build 裡跑：把核對過的模型存進模型空間，再把清單讀回來比對。

位置：gs://空間/models/模型名稱/版本前 12 碼/。全部對了才放 manifest.json，主機看到它才當作完整。
用法：python3 upload.py 抓下來的資料夾 空間名稱
"""
import json
import pathlib
import shutil
import subprocess
import sys


def gcloud(*args: str) -> str:
    return subprocess.run(["gcloud", "storage", *args], check=True, stdout=subprocess.PIPE, text=True).stdout


def main() -> None:
    root, bucket = pathlib.Path(sys.argv[1]), sys.argv[2]
    models = json.loads(pathlib.Path(__file__).with_name("manifest.json").read_text(encoding="utf-8"))
    for m in models:
        folder = root / m["name"]
        if not folder.is_dir():
            continue
        shutil.rmtree(folder / ".cache", ignore_errors=True)  # 下載工具自己的紀錄，不用存
        prefix = f'models/{m["name"]}/{m["revision"][:12]}/'
        gcloud("rsync", "--recursive", "--delete-unmatched-destination-objects", str(folder), f"gs://{bucket}/{prefix}")
        rows = json.loads(gcloud("objects", "list", f"gs://{bucket}/{prefix}**", "--format=json"))
        have = {r["name"].removeprefix(prefix): int(r["size"]) for r in rows}
        want = {f["path"]: f["size"] for f in m["files"]}
        if have != want:
            raise SystemExit(f'停止：{m["name"]} 存好的和清單不一樣：{set(have.items()) ^ set(want.items())}')
        mark = root / f'{m["name"]}.json'
        mark.write_text(json.dumps(m, ensure_ascii=False, indent=1), encoding="utf-8")
        gcloud("cp", str(mark), f"gs://{bucket}/{prefix}manifest.json")
        shutil.rmtree(folder)
        print(f'{m["name"]}：{len(want)} 個檔、{sum(want.values()) / 1e9:.2f} GB 存好了', flush=True)


main()
