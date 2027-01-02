/**
 * 標題換行不要把一個詞切成兩半：「免費說／明會」變成「免費／說明會」（2027-01-02）。
 * 手機自己就會斷詞（Intl.Segmenter），在詞和詞中間放一個看不見的換行點，再叫瀏覽器只在那裡換行。
 */
const MARK = "\u200B";
const known = new Map<string, string[]>();
type Cutter = { segment(text: string): Iterable<{ segment: string }> };
let cutter: Cutter | null | undefined;
const cut = (text: string): string[] => {
  if (cutter === undefined) {
    const S = (Intl as unknown as { Segmenter?: new (lang: string, o: object) => Cutter }).Segmenter;
    cutter = S ? new S("zh-Hant", { granularity: "word" }) : null;
  }
  return cutter ? [...cutter.segment(text)].map((x) => x.segment) : [text];
};
const STOP = /[，。、；：！？,;!?]$/;
const LEFT = /^[（(《「【]$/;
/** 只有一個字的（之、的、會）、標點都跟著前一個詞；標點後面重新算起，左括號跟著後面。 */
const join = (parts: string[]): string[] => {
  const out: string[] = [];
  let open = "";
  for (const x of parts) {
    const last = out[out.length - 1];
    if (LEFT.test(x)) open += x;
    else if (!open && last !== undefined && (STOP.test(x) || !STOP.test(last)) && ([...x].length < 2 || [...last].length < 2 || /^[a-z\d.,:%]+$/i.test(x) && /[a-z\d.,:%]$/i.test(last))) out[out.length - 1] = last + x;
    else out.push(open + x), (open = "");
  }
  if (open) out.push(open);
  return out;
};
/** 一段字切成不可以再拆的一塊一塊（空白不算）。 */
export function wordsOf(text: string): string[] {
  const had = known.get(text);
  if (had) return had;
  const got = text.split(/\s+/).filter(Boolean).flatMap((x) => join(cut(x)));
  if (known.size > 800) known.clear();
  known.set(text, got);
  return got;
}
const marked = new Map<string, string>();
/** 放好看不見的換行點的字；樣式要配 BY_WORD。算過的記著，長清單捲動不會重算。 */
export function byWord(text: string): string {
  let got = marked.get(text);
  if (got === undefined) {
    got = text.split(/(\s+)/).map((x) => (x.trim() ? join(cut(x)).join(MARK) : x)).join("");
    if (marked.size > 800) marked.clear();
    marked.set(text, got);
  }
  return got;
}
/** 只在換行點、空白換行；真的太長的那一塊才從中間斷。 */
export const BY_WORD = { wordBreak: "keep-all", overflowWrap: "anywhere" } as object;
