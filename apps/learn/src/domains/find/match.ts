/**
 * 怎麼比對、怎麼排。純計算，前後都不碰資料庫：
 * 1 每個詞都照字面出現（關聯詞算同一個詞）→ 名稱完全一樣、名稱裡有、重要欄位有、其他地方有，依序排。
 * 2 字面太少時補上「命中片段」的；一筆都沒有時找同音、打錯字、每個字都出現過的；再沒有就給最相近的。
 */
import type { SearchSetting } from "../../shared.ts";
import { type Doc, soundsIn } from "./docs.ts";
import { dropLight, near, soundsOf } from "./sound.ts";

export type Hit = { d: Doc; score: number };
export type Found = { hits: Hit[]; how: "exact" | "near" | "none" };

/** 打的詞 → 這個詞和同組的關聯詞。單字（例：水）只有剛好打它才展開，不然每門課都算有。 */
export function withWords(words: readonly string[], groups: readonly string[][], s: SearchSetting): string[][] {
  return words.map((w) => {
    const more = groups.filter((g) => g.includes(w)).flat().filter((t) => t !== w && [...t].length >= s.synonymExpandMinChars);
    return [w, ...new Set(more)];
  });
}
/** 名稱完全一樣 6、名稱裡有 5、重要欄位有 4、別的地方有 3；沒有就 0。 */
function literal(d: Doc, alts: readonly string[][], whole: string): number {
  const all = (text: string) => alts.every((a) => a.some((t) => text.includes(t)));
  if (!all(d.hay)) return 0;
  if (d.parts[0]!.replace(/\s+/g, "") === whole) return 6;
  if (all(d.parts[0]!)) return 5;
  return d.parts.slice(1, d.strong).some(all) ? 4 : 3;
}
/** 打錯字：1～2 個字要完全一樣，3～4 個字可以差 1 個，5 個字以上可以差 2 個。 */
const typos = (w: string, s: SearchSetting): number => Math.min(s.fuzzyEnabled ? s.fuzzyMaxDiff : 0, w.length <= 2 ? 0 : w.length <= 4 ? 1 : 2);
const fuzzy = (d: Doc, words: readonly string[], s: SearchSetting): boolean =>
  words.every((w) => {
    if (d.hay.includes(w)) return true;
    const k = typos(w, s);
    return k > 0 && d.parts.some((p) => near(p, [...w], k));
  });

/** 讀音像不像：整串連在一起最高分；不然拆成幾段，蓋到的夠多才算。 */
function soundScore(d: Doc, q: readonly number[], s: SearchSetting): number {
  const parts = soundsIn(d);
  const weigh = (i: number) => (i === 0 ? 2.5 : 1.5);
  let best = 0;
  const k = q.length >= s.phoneticTypoFrom ? 1 : 0;
  parts.forEach((p, i) => {
    if (near(p, q, 0)) best = Math.max(best, weigh(i) + 0.5);
    else if (k && near(p, q, k)) best = Math.max(best, weigh(i) - 0.5);
  });
  const n = q.length;
  if (best > 0 || n < 4) return best;
  const hit = new Array<boolean>(n).fill(false);
  let [top, longest] = [0, 0];
  for (let len = Math.min(n - 1, 8); len >= 2; len--)
    for (let at = 0; at + len <= n; at++) {
      if (hit.slice(at, at + len).every(Boolean)) continue;
      const i = parts.findIndex((p) => near(p, q.slice(at, at + len), 0));
      if (i < 0) continue;
      hit.fill(true, at, at + len);
      [top, longest] = [Math.max(top, weigh(i)), Math.max(longest, len)];
    }
  const got = hit.filter(Boolean).length;
  if (n <= 5 ? got < (s.phoneticCoverPct / 100) * n : got < s.phoneticLongMinSyllables || (longest < 3 && got < 6)) return 0;
  return top * (got / n) + got * 0.05 + longest * 0.05;
}
/** 查詢裡連續 2～4 個字的片段，命中越多、越長的分數越高；到處都有的片段不算。 */
function pieces(docs: readonly Doc[], text: string, s: SearchSetting): Map<Doc, number> {
  const grams = new Set<string>();
  for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= text.length; i++) grams.add(text.slice(i, i + n));
  const out = new Map<Doc, number>();
  for (const g of grams) {
    const has = docs.filter((d) => d.hay.includes(g));
    if (has.length > docs.length * (s.gramCommonPct / 100)) continue;
    const w = g.length === 2 ? s.gramScore2 : g.length === 3 ? s.gramScore3 : s.gramScore4;
    for (const d of has) out.set(d, (out.get(d) ?? 0) + w);
  }
  return out;
}

/** seed：同一次打開頁面順序固定，不同人、不同次看到的先後不一樣（字面一樣符合的才洗牌）。 */
export function search(docs: readonly Doc[], words: readonly string[], groups: readonly string[][], s: SearchSetting, seed = 0): Found {
  const whole = words.join("");
  if (!whole) return { hits: [], how: "none" };
  const alts = withWords(words, groups, s);
  const mix = (d: Doc): number => {
    if (!s.chaptersShuffle || d.kind !== "lesson" || !seed) return 0;
    let h = seed;
    for (let i = 0; i < d.id.length; i++) h = Math.imul(h ^ d.id.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  const order = (list: Hit[]): Hit[] => {
    const keyed = list.map((h) => ({ h, late: Number(s.listCardsLast && h.d.late && h.score < 3), m: mix(h.d) }));
    return keyed.sort((a, b) => a.late - b.late || b.h.score - a.h.score || a.m - b.m || b.h.d.day.localeCompare(a.h.d.day)).map((x) => x.h);
  };
  const exact: Hit[] = [];
  for (const d of docs) {
    const score = literal(d, alts, whole);
    if (score) exact.push({ d, score });
  }
  const had = new Set(exact.map((h) => h.d));
  if (exact.length) {
    if (!s.relatedEnabled || exact.length >= s.relatedBelow || whole.length < 3) return { hits: order(exact), how: "exact" };
    const more = [...pieces(docs, whole, s)].filter(([d, n]) => !had.has(d) && n >= s.relatedMinScore).map(([d, n]) => ({ d, score: Math.min(2, n / 50) }));
    return { hits: [...order(exact), ...order(more).slice(0, s.relatedMax)], how: "exact" };
  }
  const near_ = new Map<Doc, number>();
  const put = (d: Doc, n: number) => n > 0 && near_.set(d, Math.max(near_.get(d) ?? 0, n));
  const tail: Hit[] = [];
  if (s.phoneticEnabled) {
    const q = soundsOf(s.phoneticFiller ? dropLight(words.join(" ")) : words.join(" ")).filter(Boolean).slice(0, s.phoneticMaxSyllables);
    if (q.length >= s.phoneticMinSyllables) {
      for (const d of docs) put(d, soundScore(d, q, s) && 2 + soundScore(d, q, s) / 4);
      // 打的字和某個關聯詞同音（和本翠＝漢本萃）：同一組的每個詞都拿去找。
      for (const g of s.synonymPhonetic ? groups : []) {
        const same = g.some((t) => {
          const x = soundsOf(t).filter(Boolean);
          return x.length >= 2 && q.length >= 2 && Math.abs(x.length - q.length) <= 1 && near(q.length > x.length ? q : x, q.length > x.length ? x : q, x.length >= s.synonymTypoFrom && q.length >= 3 ? 1 : 0);
        });
        if (!same) continue;
        for (const t of g.filter((x) => [...x].length >= Math.max(2, s.synonymExpandMinChars))) {
          const hits = docs.filter((d) => d.hay.includes(t));
          if ([...t].length >= s.synonymShortBelow) for (const d of hits) put(d, 2.4);
          else tail.push(...hits.map((d) => ({ d, score: 0.5 })));
        }
      }
    }
  }
  const letters = [...new Set([...whole])];
  for (const d of docs) {
    if (fuzzy(d, words, s)) put(d, 2);
    else if (s.charsEnabled && letters.length >= s.charsMinLen && letters.every((ch) => d.hay.includes(ch))) put(d, 1.5);
  }
  const hits = order([...near_].map(([d, score]) => ({ d, score })));
  const short = tail.filter((h, i) => !near_.has(h.d) && tail.findIndex((x) => x.d === h.d) === i).slice(0, s.synonymShortMax);
  if (hits.length || short.length) return { hits: [...hits, ...short], how: "near" };
  if (!s.looseEnabled) return { hits: [], how: "none" };
  const loose = [...pieces(docs, whole, { ...s, gramCommonPct: 100 })].map(([d, n]) => ({ d, score: n }));
  return loose.length ? { hits: loose.sort((a, b) => b.score - a.score).slice(0, s.relatedMax), how: "near" } : { hits: [], how: "none" };
}
