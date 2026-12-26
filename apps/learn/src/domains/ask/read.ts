/**
 * 把講過的話整理成一段一段、編上號碼給 AI 讀；AI 在句尾標的號碼，再換回「哪一支、第幾秒」。全部是純函式。
 * 做法照繁星回聲：放得下就整份給 AI 讀，不先用關鍵字挑片段（挑片段會漏掉換句話說的內容，那是答不準的主因）；真的太長才挑。
 * 號碼不存在、或和那句話對不上的一律不算，所以不會出現假的出處。
 */
import type { DocPage, SpeechLine } from "../../shared.ts";

/** 一小段話（大約二十秒）：sec 是影片原始的秒數；文件的字沒有秒數，記第幾頁。 */
export type Passage = { n: number; lesson: string; parts: { sec: number | null; text: string }[]; doc: { file: string; page: number } | null };
export type Talk = { id: string; title: string; /** 什麼時候、誰講的。 */ note: string };
export type Reading = { talks: Talk[]; passages: Passage[] };

const CHARS = 90;
export const textOf = (p: Pick<Passage, "parts">): string => p.parts.map((x) => x.text).join("");

/** 一支影片的每一句 → 一段一段。 */
export function linesToPassages(lesson: string, lines: readonly SpeechLine[], from: number): Passage[] {
  const out: Passage[] = [];
  let open: Passage | null = null;
  let size = 0;
  for (const [sec, , said] of lines) {
    const text = said.trim();
    if (!text) continue;
    if (!open || size >= CHARS) {
      out.push((open = { n: from + out.length, lesson, parts: [], doc: null }));
      size = 0;
    }
    open.parts.push({ sec, text });
    size += text.length;
  }
  return out;
}
/** 文件的每一頁（簡報上的字、插圖上的字）→ 一頁一段；太長的只留前面。 */
export const pagesToPassages = (lesson: string, file: string, pages: readonly DocPage[], from: number): Passage[] =>
  pages
    .map((p) => ({ page: p.n, text: [p.text, ...p.pics].join(" ").replace(/\s+/g, " ").trim().slice(0, 600) }))
    .filter((p) => p.text.length > 3)
    .map((p, i) => ({ n: from + i, lesson, parts: [{ sec: null, text: p.text }], doc: { file, page: p.page } }));

/** 中文沒有空格：相鄰兩個字當一個詞；英文數字照單字。 */
export function terms(text: string): Set<string> {
  const found = new Set<string>(text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []);
  for (const run of text.match(/\p{Script=Han}{2,}/gu) ?? []) for (let i = 0; i + 1 < run.length; i++) found.add(run.slice(i, i + 2));
  return found;
}
/** 每一段和一句話有多相關：到處都有的詞（這個、可以）分數低，少見的詞分數高。 */
export function scorer(texts: readonly string[]): (said: string) => number[] {
  const bags = texts.map(terms);
  const seen = new Map<string, number>();
  for (const bag of bags) for (const t of bag) seen.set(t, (seen.get(t) ?? 0) + 1);
  return (said) => {
    const want = [...terms(said)].flatMap((t): [string, number][] => {
      const n = seen.get(t);
      return n ? [[t, Math.log(1 + texts.length / n)]] : [];
    });
    return bags.map((bag) => want.reduce((sum, [t, w]) => sum + (bag.has(t) ? w : 0), 0));
  };
}

/**
 * 放得下就整份都給，順序不變。放不下才挑：先放最相關的和它的前後文，剩下的空間平均取樣，
 * 「重點是什麼」這種比對不到詞的問題才也有完整的輪廓。
 */
export function fit(passages: readonly Passage[], question: string, room: number): readonly Passage[] {
  const sizes = passages.map((p) => textOf(p).length + 7);
  if (sizes.reduce((a, b) => a + b, 0) <= room) return passages;
  const own = scorer(passages.map(textOf))(question);
  const near = (i: number, step: number): number => (passages[i + step]?.lesson === passages[i]!.lesson ? own[i + step]! / 2 : 0);
  const score = own.map((s, i) => s + near(i, -1) + near(i, 1));
  const kept = new Set<number>();
  let used = 0;
  const add = (i: number, limit: number): void => {
    if (kept.has(i) || used + sizes[i]! > limit) return;
    kept.add(i);
    used += sizes[i]!;
  };
  for (const i of passages.map((_, x) => x).filter((x) => score[x]! > 0).sort((a, b) => score[b]! - score[a]!)) add(i, room * 0.8);
  const average = sizes.reduce((a, b) => a + b, 0) / sizes.length;
  const step = Math.max(1, passages.length / Math.max(1, (room - used) / average));
  for (let at = 0; at < passages.length; at += step) add(Math.floor(at), room);
  return passages.filter((_, i) => kept.has(i));
}
/** 交給 AI 讀的樣子：每一支一個標題，底下每一段前面有號碼。 */
export const evidence = ({ talks }: Reading, passages: readonly Passage[]): string =>
  talks
    .map((t, i) => {
      const mine = passages.filter((p) => p.lesson === t.id);
      return mine.length ? [`■ 第 ${i + 1} 場：${t.title}${t.note ? `（${t.note}）` : ""}`, ...mine.map((p) => `[${p.n}] ${p.doc ? `簡報第 ${p.doc.page} 頁：` : ""}${textOf(p)}`)].join("\n") : "";
    })
    .filter(Boolean)
    .join("\n\n");

// ───────────── 出處 ─────────────
/** 根據哪一段；sec 是最像那一句話的地方，不用從整段的開頭聽起。 */
export type Mark = { lesson: string; sec: number | null; doc: Passage["doc"]; text: string };
const MARK = /\s*[[［【]\s*(?:段落?\s*)?(\d{1,5}(?:\s*[,，、;；~～–—-]\s*\d{1,5})*)\s*[\]］】]/g;
/** 一則回答最多附幾個出處。 */
const CITED = 4;

function quote(p: Passage, sentence: string): Mark {
  const scores = scorer(p.parts.map((x) => x.text))(sentence);
  const at = Math.max(0, scores.indexOf(Math.max(...scores)));
  const text = p.parts.slice(at).map((x) => x.text).join("");
  return { lesson: p.lesson, sec: p.parts[at]!.sec, doc: p.doc, text: text.length > 60 ? `${text.slice(0, 60)}…` : text };
}
/** 同一支、相鄰兩段講的是同一件事，只留前面那一段。 */
const close = (a: Passage, b: Passage): boolean => a.lesson === b.lesson && Math.abs(a.n - b.n) <= 1 && !a.doc === !b.doc;

/**
 * 標的是第 i 段：和那句話對得上才算，對不上回 -1。模型偶爾會標到隔壁一段，隔壁明顯比較像就用隔壁那一段。
 */
function near(passages: readonly Passage[], scores: readonly number[], best: number, i: number): number {
  if (i < 0 || !best) return -1;
  const at = [i, i - 1, i + 1].filter((x) => passages[x]?.lesson === passages[i]!.lesson).reduce((a, b) => (scores[b]! > scores[a]! * 1.5 ? b : a));
  return scores[at]! >= best * 0.25 ? at : -1;
}

/** 把號碼拿掉、換成出處。[0]＝沒有講過這件事。uses＝標到的每一筆教材：畫面只列前幾個出處，「誰看得到這一題」要照全部算。 */
export function readMarks(raw: string, passages: readonly Passage[]): { text: string; cites: Mark[]; uses: string[]; /** 說了沒有講過。 */ none: boolean } {
  const byN = new Map(passages.map((p, i) => [p.n, i]));
  const score = scorer(passages.map(textOf));
  const picked: { p: Passage; sentence: string }[] = [];
  const uses = new Set<string>();
  let none = false;
  for (const m of raw.matchAll(MARK)) {
    const sentence = raw.slice(0, m.index).replace(MARK, "").split(/[。！？!?\n]/).filter((x) => x.trim()).at(-1) ?? "";
    const scores = score(sentence);
    const best = scores.reduce((a, b) => Math.max(a, b), 0);
    for (const said of m[1]!.match(/\d+/g)!) {
      const n = Number(said);
      if (!n) none = true;
      const at = byN.get(n) ?? -1;
      if (at >= 0) uses.add(passages[at]!.lesson);
      const p = passages[near(passages, scores, best, at)];
      if (p && !picked.some((x) => close(x.p, p))) picked.push({ p, sentence });
    }
  }
  return { text: raw.replace(MARK, ""), none, uses: [...uses], cites: picked.slice(0, CITED).map((x) => quote(x.p, x.sentence)) };
}
const shared = (a: Set<string>, p: Passage): number => [...terms(textOf(p))].filter((t) => a.has(t)).length;
/** 模型忘了標號碼時的備案：比對回答和每一段共同的詞，很像才算（只有「今天」這種常用詞一樣的不算）。 */
export function guess(answer: string, passages: readonly Passage[]): Mark[] {
  const scores = scorer(passages.map(textOf))(answer);
  const best = scores.reduce((a, b) => Math.max(a, b), 0);
  const words = terms(answer);
  const out: Passage[] = [];
  for (const { p } of passages.map((p, i) => ({ p, s: scores[i]! })).filter((x) => x.s > 0 && x.s > best * 0.6).sort((a, b) => b.s - a.s)) {
    if (out.length >= 2) break;
    if (shared(words, p) >= 4 && !out.some((x) => close(x, p))) out.push(p);
  }
  return out.map((p) => quote(p, answer));
}
/** 這個重點是在哪裡講的：先信它標的號碼，對不上就找最像的那一段；都不像就不附。 */
export function placeOf(n: unknown, said: string, passages: readonly Passage[]): Mark | null {
  const scores = scorer(passages.map(textOf))(said);
  const best = scores.reduce((a, b) => Math.max(a, b), 0);
  if (!best) return null;
  const at = near(passages, scores, best, passages.findIndex((p) => p.n === Number(n)));
  return quote(passages[at < 0 ? scores.indexOf(best) : at]!, said);
}
