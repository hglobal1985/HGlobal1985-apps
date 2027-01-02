"""把文字拆成對時間用的一個一個字，並記住在原文的第幾個字。只處理文字，可以單獨考。"""
import unicodedata

HAN = ((0x4E00, 0x9FFF), (0x3400, 0x4DBF), (0x20000, 0x2CEAF), (0xF900, 0xFAFF))


def han(ch: str) -> bool:
    return any(a <= ord(ch) <= b for a, b in HAN)


def units(text: str) -> list[tuple[int, str]]:
    """中文一個字一個，英文數字連在一起算一個；標點不算。回（在原文的位置，字）。"""
    out: list[tuple[int, str]] = []
    start = None
    for i, ch in enumerate(text + " "):
        keep = ch == "'" or unicodedata.category(ch)[0] in "LN"
        if start is not None and (not keep or han(ch)):
            out.append((start, text[start:i]))
            start = None
        if keep and han(ch):
            out.append((i, ch))
        elif keep and start is None:
            start = i
    return [(i, w) for i, w in out if w.strip("'")]


STOPS = set("。，、！？；：,.!?;:… ")


def snap(text: str, words: list[list[float]], talk: list[tuple[float, float]]) -> list[list[float]]:
    """對時間的模型偶爾把句子的第一個字放在前面的安靜裡。用真的有人開口的時間校正。

    落在安靜裡的字：前面是標點（新的一句）、或離下一次開口比較近，就移過去；不是就留在上一次講完的地方。
    """
    gaps = [(a[1], b[0]) for a, b in zip(talk, talk[1:]) if b[0] - a[1] >= 0.2]
    out = []
    for i, n, start, end in words:
        gap = next((g for g in gaps if g[0] + 0.05 < start < g[1] - 0.05), None)
        if gap:
            fresh = i == 0 or text[i - 1] in STOPS or start > sum(gap) / 2
            start = gap[1] if fresh or end > gap[1] else gap[0]
            end = max(end, start) if end > gap[1] else start
        if out and start < out[-1][2]:
            start = out[-1][2]
        out.append([i, n, round(start, 2), round(max(end, start), 2)])
    return out


def missed(words: list[list[float]], talk: list[tuple[float, float]], start: float, end: float) -> list[list[float]]:
    """有人講話滿一秒、字卻少得不合理的地方。整句漏聽比聽錯更難發現，所以自動找出來。

    不能只找「一個字都沒有」：漏掉整句時，對時間的模型會把下一句的第一個字拉過來填。
    實測正常講話每秒 2.2 個字以上，漏聽或亂寫的在 2.1 以下。只做記號，不改內容。
    """
    return [[a, b] for a, b in talk if b - a >= 1 and start <= (a + b) / 2 < end
            and sum(a - 0.1 <= w[2] < b for w in words) < 2 * (b - a)]
