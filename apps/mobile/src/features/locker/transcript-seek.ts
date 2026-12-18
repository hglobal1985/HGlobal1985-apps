/**
 * 逐字稿「點文字跳到那個時間」（杜杜龍 2026-12-17）：把畫面上的逐字稿，照字幕每一句的開始秒數切成一小段一小段。
 * 字幕（cues）和畫面文字是同一份內容，只差在空白、標點與分段，所以比對時先拿掉空白與標點再依序找。
 * 找不到對應的句子就跟著前一句的時間；完全沒有字幕＝整段都是一般文字（at＝null，不能點）。
 */
export type SeekCue = { s: number; e: number; t: string };
export type SeekSeg = { text: string; at: number | null };

const SKIP = /[\s\p{P}\p{S}]/u;

export function seekSegments(text: string, cues: SeekCue[]): SeekSeg[][] {
  // 一段一段（和畫面的分段方式一致：空行或換行分段、頭尾去空白）
  const paras: { from: number; to: number }[] = [];
  for (const m of text.matchAll(/[^\n]+/g)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    if (body) paras.push({ from: m.index! + lead, to: m.index! + lead + body.length });
  }
  if (!cues.length) return paras.map((p) => [{ text: text.slice(p.from, p.to), at: null }]);
  // 拿掉空白標點後的文字，以及每個字在原文的位置
  const pos: number[] = [];
  let norm = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (SKIP.test(ch)) continue;
    norm += ch.toLowerCase();
    pos.push(i);
  }
  // 每一句字幕在原文從哪裡開始
  const marks: { at: number; sec: number }[] = [];
  let p = 0;
  for (const c of cues) {
    let key = "";
    for (const ch of c.t) if (!SKIP.test(ch)) key += ch.toLowerCase();
    if (!key) continue;
    const i = norm.indexOf(key, p);
    if (i < 0 || i - p > 400) continue; // 對不上（文字被改過）就略過這一句，跟著前一句
    marks.push({ at: pos[i]!, sec: c.s });
    p = i + key.length;
  }
  if (!marks.length) return paras.map((x) => [{ text: text.slice(x.from, x.to), at: null }]);
  let k = 0;
  let cur = Math.max(0, marks[0]!.sec);
  return paras.map((x) => {
    const out: SeekSeg[] = [];
    let from = x.from;
    while (k < marks.length && marks[k]!.at < x.to) {
      const m = marks[k]!;
      if (m.at > from) out.push({ text: text.slice(from, m.at), at: cur });
      from = Math.max(from, m.at);
      cur = m.sec;
      k++;
    }
    if (from < x.to) out.push({ text: text.slice(from, x.to), at: cur });
    return out;
  });
}

/** 現在播到第幾秒 → 正在講的是哪一句（回那一句的開始秒數；還沒到第一句回 null）。marks＝每一句的開始秒數，由小到大。 */
export function activeAt(marks: number[], position: number): number | null {
  let lo = 0;
  let hi = marks.length - 1;
  let now: number | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (marks[mid]! <= position + 0.05) (now = marks[mid]!), (lo = mid + 1);
    else hi = mid - 1;
  }
  return now;
}
