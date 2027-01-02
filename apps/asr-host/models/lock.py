"""從 Hugging Face 讀出每個模型的固定版本、檔案大小和檢查碼，寫成 manifest.json。

為什麼要鎖：同一個名字的模型，作者隨時可以換內容。鎖住以後，今天試的和以後正式跑的一定是同一份。
要換版本時才重跑：python3 -I lock.py
"""
import fnmatch
import json
import pathlib
import urllib.request

# 用不到的檔案：圖片影片、訓練留下的暫存檔、附帶的程式。
# .pkl 和訓練用的 .bin 打開時會執行裡面夾帶的內容，附帶的 .py 也一樣，一律不收。
COMMON_SKIP = [".gitattributes", "*.png", "*.gif", "*.mp4", "*.jpg", "*.pkl", "*.py", "*.pt", "training_args.bin", "scheduler.bin", "optimizer.bin"]
MODELS = [
    {"name": "qwen3-asr", "repo": "Qwen/Qwen3-ASR-1.7B", "revision": "7278e1e70fe206f11671096ffdd38061171dd6e5"},
    {"name": "qwen3-asr-zh-tw", "repo": "Maxkuo/Qwen3-ASR-1.7B-zh-TW", "revision": "09e88a99fde196b52cc8d932b6c76cc4ba00d1bf"},
    {"name": "tea-asr", "repo": "JacobLinCool/TEA-ASR-1.1", "revision": "bda08df76d4fd6b487b4a1dd7f0bddf8541696f8"},
    {"name": "breeze-asr-25", "repo": "MediaTek-Research/Breeze-ASR-25", "revision": "cffe7ccb404d025296a00758d0a33468bec3a9d0", "skip": ["whisper-github/*"]},
    {"name": "breeze-asr-26", "repo": "MediaTek-Research/Breeze-ASR-26", "revision": "7b992682e7f5ceedd0a41ebec240f01ba469d19e"},
    {"name": "forced-aligner", "repo": "Qwen/Qwen3-ForcedAligner-0.6B-hf", "revision": "c07281df297b9905d24a508279258cccf987a064"},
    {"name": "diarization", "repo": "nvidia/Nemotron-3-Diarization", "revision": "52a432672732425e4c19765b9fec9b5810e6f4ba", "skip": ["*.gguf", "*.nemo"]},
    {"name": "sound-events", "repo": "mispeech/ced-mini", "revision": "26c3ebcae85d4330f4fc26763f029539a3afcda0"},
    {"name": "speaker-match", "repo": "Wespeaker/wespeaker-cnceleb-resnet34-LM", "revision": "ed25c1ecbd9e8d3c7944df95430da02bd3cdcf7a"},
]


def read(repo: str, revision: str) -> dict:
    url = f"https://huggingface.co/api/models/{repo}/revision/{revision}?blobs=true"
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.load(r)


def main() -> None:
    out = []
    for m in MODELS:
        info = read(m["repo"], m["revision"])
        skip = COMMON_SKIP + m.get("skip", [])
        files = []
        for s in info["siblings"]:
            path = s["rfilename"]
            if any(fnmatch.fnmatch(path, p) for p in skip):
                continue
            lfs = s.get("lfs")
            # 大檔有 SHA-256；小檔只有 git 的編號（也是用內容算出來的），一樣可以核對。
            files.append({"path": path, "size": s["size"], **({"sha256": lfs["sha256"]} if lfs else {"git": s["blobId"]})})
        licence = (info.get("cardData") or {}).get("license")
        out.append({"name": m["name"], "repo": m["repo"], "revision": info["sha"], "license": licence, "files": files})
    pathlib.Path(__file__).with_name("manifest.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for m in out:
        print(f'{m["name"]:16} {len(m["files"]):3} 個檔 {sum(f["size"] for f in m["files"]) / 1e9:6.2f} GB  {m["license"]}')
    print(f'合計 {sum(f["size"] for m in out for f in m["files"]) / 1e9:.2f} GB')


main()
