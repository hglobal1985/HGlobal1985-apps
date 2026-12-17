/**
 * 逐字稿詞庫（杜杜龍 2026-12-17）：專有名詞的「標準寫法＋常見錯字」。規則見 docs/rules/media-transcribe.md「逐字稿詞庫」。
 * - 辨識前：勾了「提示 AI」的詞放進 Whisper 的提示（有字數上限）。
 * - 辨識後：逐字稿與字幕「顯示時」把錯字換成標準寫法（純程式比對，不花 AI 額度）；資料庫裡的原始辨識文字不動，
 *   所以詞庫新增詞條後，所有已經轉好的逐字稿自動套用，不必重新辨識。
 */
export const GLOSSARY_KINDS = ["person", "brand", "product", "health", "course", "team", "other"] as const;
export type GlossaryKind = (typeof GLOSSARY_KINDS)[number];
export const GLOSSARY_KIND_LABEL: Record<GlossaryKind, string> = { person: "人名", brand: "公司品牌", product: "產品", health: "健康名詞", course: "課程活動", team: "團隊組織", other: "其他" };
export type GlossaryEntry = { id: string; term: string; kind: GlossaryKind; aliases: string[]; hint: boolean; note: string; updatedAt: string };
/** 一條替換規則：[錯字, 標準寫法]。 */
export type GlossaryRule = [string, string];

export const GLOSSARY_TERM_MAX = 40;
export const GLOSSARY_ALIAS_MAX = 30;
/** Whisper 的提示有長度上限，詞庫提示最多放這麼多字。 */
export const GLOSSARY_HINT_CHARS = 180;

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** 把「錯字1、錯字2,錯字3」這種輸入拆成清單（頓號、逗號、換行都可以）。 */
export function splitAliases(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[、,，;；\n]+/) : [];
  return [...new Set(list.map((x) => clean(x, GLOSSARY_TERM_MAX)).filter(Boolean))].slice(0, GLOSSARY_ALIAS_MAX);
}
export function normalizeGlossaryInput(raw: unknown): { term: string; kind: GlossaryKind; aliases: string[]; hint: boolean; note: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const term = clean(r.term, GLOSSARY_TERM_MAX);
  const kind = GLOSSARY_KINDS.includes(r.kind as GlossaryKind) ? (r.kind as GlossaryKind) : "other";
  return { term, kind, aliases: splitAliases(r.aliases).filter((a) => a !== term), hint: r.hint !== false, note: clean(r.note, 200) };
}
/** 整批貼上：一行一個詞，「標準寫法=錯字1、錯字2」；沒有等號＝只有標準寫法（只當提示）。 */
export function parseGlossaryLines(text: string): { term: string; aliases: string[] }[] {
  const out = new Map<string, string[]>();
  for (const line of text.split(/\n+/)) {
    const [a, ...rest] = line.split(/[=＝]/);
    const term = clean(a, GLOSSARY_TERM_MAX);
    if (!term) continue;
    out.set(term, [...new Set([...(out.get(term) ?? []), ...splitAliases(rest.join("="))])].filter((x) => x !== term));
  }
  return [...out].map(([term, aliases]) => ({ term, aliases }));
}

const isAscii = (s: string) => /^[\x20-\x7e]+$/.test(s);
const isWordChar = (ch: string | undefined) => !!ch && /[A-Za-z0-9]/.test(ch);
/** 詞庫 → 替換規則：錯字太短（中文不到 2 個字）不收，避免亂換；長的先比。 */
export function glossaryRules(entries: Pick<GlossaryEntry, "term" | "aliases">[]): GlossaryRule[] {
  const seen = new Set<string>();
  const rules: GlossaryRule[] = [];
  for (const e of entries) {
    for (const a of e.aliases) {
      const key = a.toLowerCase();
      if (!a || a === e.term || [...a].length < 2 || seen.has(key)) continue;
      seen.add(key);
      rules.push([a, e.term]);
    }
  }
  return rules.sort((x, y) => y[0].length - x[0].length);
}
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * 把文字裡的錯字換成標準寫法。一次掃過（換好的字不會再被別條規則換一次）；
 * 英文數字的錯字要整個字才換（abc 不會換掉 abcd 裡的 abc）；那個位置本來就是標準寫法就不動（「紐崔」→「紐崔萊」不會把「紐崔萊」變成「紐崔萊萊」）。
 */
export function glossaryFix(text: string, rules: GlossaryRule[]): string {
  if (!text || !rules.length) return text;
  const map = new Map(rules.map(([a, t]) => [a.toLowerCase(), t]));
  const re = new RegExp(rules.map(([a]) => escapeRe(a)).join("|"), "gi");
  return text.replace(re, (hit: string, offset: number) => {
    const term = map.get(hit.toLowerCase());
    if (!term) return hit;
    if (isAscii(hit) && (isWordChar(text[offset - 1]) && isWordChar(hit[0]) || (isWordChar(text[offset + hit.length]) && isWordChar(hit[hit.length - 1])))) return hit;
    const lowTerm = term.toLowerCase();
    const lowHit = hit.toLowerCase();
    for (let k = lowTerm.indexOf(lowHit); k >= 0; k = lowTerm.indexOf(lowHit, k + 1)) {
      if (offset - k >= 0 && text.slice(offset - k, offset - k + term.length).toLowerCase() === lowTerm) return hit;
    }
    return term;
  });
}
/** 給 Whisper 的提示：勾了「提示 AI」的標準寫法，用頓號串起來，超過長度就停。 */
export function glossaryHint(entries: Pick<GlossaryEntry, "term" | "hint">[], max = GLOSSARY_HINT_CHARS): string {
  const out: string[] = [];
  let n = 0;
  for (const e of entries) {
    if (!e.hint || !e.term) continue;
    if (n + e.term.length + 1 > max) break;
    out.push(e.term);
    n += e.term.length + 1;
  }
  return out.join("、");
}
