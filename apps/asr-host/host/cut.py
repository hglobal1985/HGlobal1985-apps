"""把一整支聲音切成一段一段去聽寫。只算時間，不碰模型，可以單獨考。

規矩（杜杜龍定案）：只在停頓切、不用固定字數；一段 20～30 秒、最長 30 秒；
連續 15 秒以上只有音樂、沒有人講話的不聽寫，留下標記。時間一律用秒。
"""
LONGEST = 30.0       # 聽寫模型一次最多聽這麼久
SHORTEST = 20.0      # 夠長了才開始找地方切
PAD = 0.25           # 每段前後多留一點，第一個字才不會被切掉
APART = 3.0          # 停超過這麼久就分開，不把長長的安靜送進去（模型會亂寫）
MUSIC_SKIP = 15.0

Span = tuple[float, float]


def spans(flags: list[bool], step: float, end: float) -> list[Span]:
    """一格一格的「是／不是」變成一段一段。"""
    out, start = [], None
    for i, on in enumerate([*flags, False]):
        if on and start is None:
            start = i * step
        elif not on and start is not None:
            out.append((round(start, 3), round(min(i * step, end), 3)))
            start = None
    return out


def skips(music: list[float], speech: list[float], step: float, end: float) -> list[Span]:
    """整段只有音樂：有音樂、而且沒有人講話，要連續 15 秒以上。配樂演講不算。"""
    only = [m >= 0.4 and s < 0.15 for m, s in zip(music, speech)]
    return [s for s in spans(only, step, end) if s[1] - s[0] >= MUSIC_SKIP]


def inside(span: Span, others: list[Span]) -> bool:
    middle = (span[0] + span[1]) / 2
    return any(a <= middle < b for a, b in others)


def lines(talk: list[Span], skip: list[Span], end: float) -> list[Span]:
    """talk 是有人講話的小段（每一段都不超過 30 秒）。合成 20～30 秒一段，挑停最久的地方切。"""
    most = LONGEST - 2 * PAD
    left = [t for t in talk if not inside(t, skip)]
    out: list[Span] = []
    while left:
        # 從第一段開始，最多能放進幾段
        fit = 1
        while fit < len(left) and left[fit][1] - left[0][0] <= most and left[fit][0] - left[fit - 1][1] < APART:
            fit += 1
        full = fit < len(left) and left[fit][0] - left[fit - 1][1] < APART   # 是因為放不下才停，不是因為停很久
        if full:
            # 夠長的地方裡，停最久的那一個；都不夠長就全部一起比
            long = [n for n in range(1, fit + 1) if left[n - 1][1] - left[0][0] >= SHORTEST] or list(range(1, fit + 1))
            fit = max(long, key=lambda n: left[n][0] - left[n - 1][1])
        out.append((left[0][0], left[fit - 1][1]))
        left = left[fit:]
    # 前後多留一點，但是不可以蓋到隔壁那一段
    padded = []
    for i, (a, b) in enumerate(out):
        before = (out[i - 1][1] + a) / 2 if i else 0.0
        after = (b + out[i + 1][0]) / 2 if i + 1 < len(out) else end
        padded.append((round(max(a - PAD, before, 0.0), 3), round(min(b + PAD, after, end), 3)))
    return padded
