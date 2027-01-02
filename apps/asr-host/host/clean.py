"""整理聽寫模型吐出來的字，並且看出「亂寫」。只處理文字，可以單獨考。"""
import re

# TEA-ASR 的詞表裡有 1,161 個看不見的私人字元，其他模型也可能冒出控制符號
HIDDEN = re.compile(r"<\|[^|>]*\|>|<asr_text>|[\ue000-\uf8ff\u200b-\u200f\u2060\ufeff\ufffd]")
REPEAT = re.compile(r"(.{1,20}?)\1{7,}", re.S)      # 同樣的字連續八次以上，講話不會這樣
MARKS = re.compile(r"[\s\W_]+")
FASTEST = 12.0                                      # 一秒十二個字以上，沒有人講這麼快


def tidy(raw: str) -> str:
    text = raw.split("<asr_text>")[-1]
    return re.sub(r"[ \t\n]+", " ", HIDDEN.sub("", text)).strip()


def collapse(text: str) -> str:
    return REPEAT.sub(lambda m: m.group(1), text)


def size(text: str) -> int:
    """中文一個字算一個，英文一個單字算一個。"""
    return len(re.findall(r"[a-zA-Z0-9']+|[^\W\d_a-zA-Z]", text))


def trouble(text: str, seconds: float, words: list[str], cut_off: bool) -> str | None:
    """不對勁就說是哪一種；沒事回 None。"""
    if cut_off:
        return "太長"
    if REPEAT.search(text):
        return "重複"
    if size(text) > max(8.0, seconds * FASTEST):
        return "太快"
    said = [w for w in words if w in text]
    if len(said) >= 3:
        rest = text
        for w in sorted(said, key=len, reverse=True):
            rest = rest.replace(w, "")
        if len(MARKS.sub("", rest)) <= 0.2 * len(MARKS.sub("", text)):
            return "照抄詞庫"      # 沒聽清楚的時候，模型會把給它的提示詞整串寫出來
    return None
