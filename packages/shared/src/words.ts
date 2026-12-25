/** 影片的關鍵字：AI 從標題和逐字稿讀出「在講什麼」。新的詞不看也照樣用；不要的、意思一樣的在後台處理。 */

/** new 還沒看過（照樣算）、on 留用、off 不要。 */
export type WordState = "new" | "on" | "off";
export type WordRow = {
  word: string;
  state: WordState;
  /** 幾支影片有這個詞。 */
  n: number;
  /** 併進來的別種寫法。 */
  also: string[];
  /** 一個例子：哪一支影片、從哪一句看到的。 */
  eg: { lesson: string; title: string; quote: string } | null;
};
/** 讀到哪裡了：全部幾支、還沒讀、看過逐字稿再讀一次的、讀了三次都讀不出來的。 */
export type WordsRead = { all: number; left: number; tr: number; stuck: number };
/** GET /admin/words */
export type WordsPage = { rows: WordRow[]; read: WordsRead };
/** GET /admin/words/lessons?word= */
export type WordLesson = { id: string; title: string; course: string };
/** 看標題讀的、看逐字稿讀的；空白＝還沒讀。 */
export type WordBasis = "" | "title" | "tr";
/** GET /admin/words/lessons/:id */
export type LessonWords = {
  id: string;
  title: string;
  course: { title: string; path: string };
  /** 這一支放在幾門課（改一次全部一起變）。 */
  used: number;
  /** 跟著課程來的標籤：品牌、分類、系列。 */
  tags: { key: string; label: string }[];
  words: { word: string; src: "ai" | "me"; quote: string; sec: number | null }[];
  basis: WordBasis;
  /** 人改過，AI 不再動它。 */
  locked: boolean;
};

/** 整理一個詞：去掉標點、2～12 個字（英文最多 24）。不合格回空字串。 */
export function cleanWord(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.normalize("NFKC").replace(/[「」『』《》〈〉【】［］[\]()（）#＃"'“”‘’、，,。．.!！?？:：;；|｜/／\\]/g, " ").replace(/\s+/g, " ").trim();
  return s.length >= 2 && s.length <= (/[\u3400-\u9fff]/.test(s) ? 12 : 24) && !/^[\d\s]+$/.test(s) ? s : "";
}
/** 兩個詞像不像同一件事：一個包含另一個，或共用一大半的字（淨水、淨水器；肌膚保養、保養肌膚）。 */
export function alike(a: string, b: string): boolean {
  if (a === b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const has = new Set(a);
  const other = new Set(b);
  const same = [...other].filter((x) => has.has(x)).length;
  return same >= 2 && same / Math.min(has.size, other.size) >= 0.6;
}
/** 新的詞很像哪一個「更多影片在用」的詞，問要不要併在一起；看過留用的就不再問。 */
export function nearWord(rows: readonly WordRow[], r: WordRow): string | null {
  if (r.state !== "new") return null;
  let best: WordRow | null = null;
  for (const x of rows) if (x.state !== "off" && x.word !== r.word && (x.n > r.n || (x.n === r.n && x.state === "on")) && (!best || x.n > best.n) && alike(x.word, r.word)) best = x;
  return best?.word ?? null;
}
