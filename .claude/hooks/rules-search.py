#!/usr/bin/env python3
"""每次杜杜龍送出訊息時，自動用訊息內容搜尋相關的杜杜龍規則，
把「規則標題＋所在檔案」列給 AI（只列標題，量很小），避免 AI 漏讀分檔裡的細節規則。
docs/rules＝現在還照著做的；docs/old-rules＝舊網站的規則原文（新網站上線、舊程式收起來以後才有），只用來查「當初為什麼這樣決定」。
找不到就完全不輸出。任何錯誤都靜默結束，不影響對話。（杜杜龍 2026-11-22）"""
import glob, json, os, re, sys

# 每一則訊息都先提醒：顯示給杜杜龍看的一律用台灣繁體中文（杜杜龍 2026-12-09：AI 又用英文回報，要求永久記住）。
print("【語言提醒・每次必守】顯示給杜杜龍看的每一句話（回覆、最後的完成報告、進度說明、指令說明、待辦清單、提交訊息、PR 標題與內容）一律用台灣繁體中文，不可以用英文句子；只有程式碼、檔名、指令本身照原樣。寫完回覆前先自我檢查有沒有英文句子。")

try:
    data = json.load(sys.stdin)
    prompt = data.get("prompt", "") or ""
    root = os.environ.get("CLAUDE_PROJECT_DIR", ".")
    if len(prompt.strip()) < 4:
        sys.exit(0)

    # 從訊息取出「三個字一組」的片段與英文代號
    cjk = re.sub(r"[^一-鿿]+", " ", prompt).split()
    grams = set()
    for seg in cjk:
        for i in range(len(seg) - 2):
            grams.add(seg[i:i + 3])
        if len(seg) == 2:
            grams.add(seg)
    words = {w.lower() for w in re.findall(r"[A-Za-z][A-Za-z0-9_\-]{3,}", prompt)}
    stop = {"main", "docs", "true", "false", "this", "that", "with", "from", "claude"}
    words -= stop
    if not grams and not words:
        sys.exit(0)

    def search(folder, limit):
        hits = []
        for path in sorted(glob.glob(os.path.join(root, folder, "*.md"))):
            name = os.path.basename(path)
            if "handoff" in name:  # 一天一天的工作紀錄，不是規則
                continue
            for line in open(path, encoding="utf8"):
                if not line.startswith("- "):
                    continue
                head = re.sub(r"\*\*|`", "", line[2:])[:90]
                low = line[:260].lower()
                score = sum(1 for g in grams if g in head) * 2 + sum(1 for w in words if w in low)
                if score >= 2:
                    hits.append((score, f"{folder}/{name}", head.split("：")[0][:50]))
        hits.sort(key=lambda h: -h[0])
        return hits[:limit]

    now = search("docs/rules", 8)
    if now:
        print("【自動規則搜尋】杜杜龍的訊息可能牽涉到以下已定案的規則（完整內容在對應檔案，動手改之前請先讀相關條目，後面的條目常會取代前面的）：")
        for _, name, title in now:
            print(f"- {name}：{title}")
        print("相關分檔：" + "、".join(sorted({h[1] for h in now})))
    old = search("docs/old-rules", 6)
    if old:
        print("【舊網站的規則】只看「當初為什麼這樣決定」；裡面的寫法、檔案位置已經不適用。和 CLAUDE.md 的二十條、docs/new、docs/pending-decisions.md 不一樣時，以它們為準：")
        for _, name, title in old:
            print(f"- {name}：{title}")
except Exception:
    sys.exit(0)
