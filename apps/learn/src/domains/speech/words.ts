/**
 * 專有名詞：聽錯的寫法 → 正確寫法。只在顯示和搜尋時換字，存著的原文不動：詞庫多一條，以前轉好的全部跟著變，不用重做。
 * 這裡是純計算；存取在 glossary.ts。
 */
import { SPEECH_WORD, type SpeechTerm, type SpeechWord, type WordKind, uniq, wordKind } from "../../shared.ts";

const tidy = (s: unknown, max: number): string => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const long = (s: string): number => [...s].length;
/** 「錯字1、錯字2,錯字3」→ 清單（頓號、逗號、換行都可以）。 */
export function splitWrongs(v: unknown): string[] {
  const list: unknown[] = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[、,，;；\n]+/) : [];
  return uniq(list.map((x) => tidy(x, SPEECH_WORD.term)).filter(Boolean)).slice(0, SPEECH_WORD.wrongs);
}
export type WordInput = { term: string; kind: WordKind; wrongs: string[]; hint: boolean; note: string };
export function cleanWordInput(v: unknown): WordInput {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const term = tidy(r["term"], SPEECH_WORD.term);
  return { term, kind: wordKind(r["kind"]), wrongs: splitWrongs(r["wrongs"]).filter((x) => x !== term), hint: r["hint"] !== false, note: tidy(r["note"], SPEECH_WORD.note) };
}
/** 整批貼上：一行一個詞「正確寫法=錯字1、錯字2」；沒有等號＝只有正確寫法。 */
export function parseWordLines(text: string): { term: string; wrongs: string[] }[] {
  const out = new Map<string, string[]>();
  for (const line of text.split(/\n+/)) {
    const [a, ...rest] = line.split(/[=＝]/);
    const term = tidy(a, SPEECH_WORD.term);
    if (term) out.set(term, uniq([...(out.get(term) ?? []), ...splitWrongs(rest.join("="))]).filter((x) => x !== term));
  }
  return [...out].map(([term, wrongs]) => ({ term, wrongs }));
}

const ascii = (s: string): boolean => /^[\x20-\x7e]+$/.test(s);
const letter = (ch: string | undefined): boolean => !!ch && /[A-Za-z0-9]/.test(ch);
export type Fixer = (text: string) => string;
/**
 * 做一個「換成正確寫法」的函式。錯字不到兩個字的不收（會亂換）；長的先比；一次掃過，換好的字不會再被別條換一次。
 * 英文要整個字才換；那個位置本來就是正確寫法就不動（「紐崔→紐崔萊」不會把「紐崔萊」變成「紐崔萊萊」）。
 */
export function makeFixer(words: readonly Pick<SpeechWord, "term" | "wrongs">[]): Fixer {
  const to = new Map<string, string>();
  for (const w of words) for (const x of w.wrongs) if (x && x !== w.term && long(x) >= 2 && !to.has(x.toLowerCase())) to.set(x.toLowerCase(), w.term);
  if (!to.size) return (t) => t;
  const list = [...to.keys()].sort((a, b) => b.length - a.length).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(list.join("|"), "gi");
  return (text) =>
    text.replace(re, (hit: string, at: number) => {
      const term = to.get(hit.toLowerCase());
      if (!term) return hit;
      if (ascii(hit) && ((letter(text[at - 1]) && letter(hit[0])) || (letter(text[at + hit.length]) && letter(hit[hit.length - 1])))) return hit;
      const [t, h] = [term.toLowerCase(), hit.toLowerCase()];
      for (let k = t.indexOf(h); k >= 0; k = t.indexOf(h, k + 1)) if (at - k >= 0 && text.slice(at - k, at - k + term.length).toLowerCase() === t) return hit;
      return term;
    });
}
/** 聽寫前給 AI 的提示：勾了 hint 的正確寫法，用頓號串起來，超過長度就停。 */
export function hintOf(words: readonly Pick<SpeechWord, "term" | "hint">[], more = "", max: number = SPEECH_WORD.hintChars): string {
  const out: string[] = [];
  let n = 0;
  for (const t of uniq([...words.filter((w) => w.hint).map((w) => w.term), ...more.split(/[、,，\s]+/)].filter(Boolean))) {
    if (n + t.length + 1 > max) break;
    out.push(t);
    n += t.length + 1;
  }
  return out.join("、");
}

// ---------- 改錯字時學到的詞 ----------
/** 只留有改到的那一段（前後一樣的去掉，各留 around 個字當上下文）：省 AI 用量，也不會被沒改的字干擾。完全沒改＝空的。 */
export function changedPart(before: string, after: string, around = 24, max = 3000): { before: string; after: string } {
  const [a, b] = [[...before], [...after]];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  if (head === a.length && head === b.length) return { before: "", after: "" };
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const from = Math.max(0, head - around);
  const cut = (x: string[]): string => x.slice(from, Math.max(from, x.length - Math.max(0, tail - around))).slice(0, max).join("");
  return { before: cut(a), after: cut(b) };
}
/** 能不能進詞庫：錯字至少兩個字（太短會亂改別的句子）、不能和正確寫法一樣。 */
export function cleanTerm(v: unknown): SpeechTerm | null {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const [wrong, right] = [tidy(r["wrong"], 200), tidy(r["right"], 200)];
  if (long(wrong) < 2 || long(wrong) > SPEECH_WORD.term || !right || long(right) > SPEECH_WORD.term || wrong === right) return null;
  return { wrong, right, kind: wordKind(r["kind"]) };
}
/**
 * AI 說的詞要對得上真的改動才收：錯字真的在改之前、正確寫法真的在改之後，而且改完已經沒有那個錯字
 * （還留著＝它在別的地方是正常的字，收了會亂改；「紐崔→紐崔萊」這種包含的除外）。
 */
export function termsFrom(list: unknown, before: string, after: string): SpeechTerm[] {
  const out = new Map<string, SpeechTerm>();
  for (const x of Array.isArray(list) ? list : []) {
    const t = cleanTerm(x);
    if (!t || !before.includes(t.wrong) || !after.includes(t.right) || after.split(t.right).join("").includes(t.wrong)) continue;
    if (!out.has(t.wrong.toLowerCase())) out.set(t.wrong.toLowerCase(), t);
  }
  return [...out.values()].slice(0, 12);
}
