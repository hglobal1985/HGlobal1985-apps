/** 讀 Excel（xlsx）的格子內容，不靠外部套件。只讀值，不算公式、不畫圖表。 */
import { type Entry, inflate, rangeOf, readEntries, zipDir } from "./zip.ts";

export type Sheet = { rows: string[][]; cols: number; /** 太大，只拿了前面一部分。 */ cut: boolean };
export type Book = { names: string[]; load: (i: number) => Promise<Sheet> };
export const ROW_MAX = 2000;
export const COL_MAX = 60;
const XML_MAX = 80 * 1024 * 1024;

const xml = (s: string): Document => new DOMParser().parseFromString(s, "application/xml");
const tags = (d: Document | Element, name: string): Element[] => Array.from(d.getElementsByTagName(name));
/** 「BC12」→ 第幾欄（從 0 算）。 */
export function colIndex(ref: string): number {
  let n = 0;
  for (const ch of /^[A-Z]+/.exec(ref)?.[0] ?? "") n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
const two = (n: number): string => String(n).padStart(2, "0");
/** Excel 的日期是「從 1899-12-30 起算的天數」。 */
export function dateText(v: number): string {
  const d = new Date(Math.round((v - 25569) * 86_400_000));
  if (Number.isNaN(d.getTime())) return String(v);
  const day = `${d.getUTCFullYear()}/${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())}`;
  const time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  return v < 1 ? time : v % 1 === 0 ? day : `${day} ${time}`;
}
/** 0.1+0.2 這種算出來的長尾巴收短。 */
const numText = (s: string): string => (Number.isFinite(Number(s)) && /[.eE]/.test(s) ? String(Number(Number(s).toPrecision(12))) : s);
const isDate = (id: number, code: string | undefined): boolean =>
  (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58) || (!!code && /[ymdh]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"/g, "")));

export async function openBook(url: string): Promise<Book> {
  const read = rangeOf(url);
  const dir = await zipDir(read);
  const find = (name: string): Entry | undefined => dir.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const text = async (en: Entry): Promise<string> => {
    if (en.usize > XML_MAX) throw new Error("這個試算表太大，請按「下載」");
    return new TextDecoder().decode(await inflate(en, (await readEntries(read, [en])).get(en)!));
  };
  const [book, rels] = [find("xl/workbook.xml"), find("xl/_rels/workbook.xml.rels")];
  if (!book || !rels) throw new Error("這不是新版的 Excel 檔，請按「下載」");
  const [b, r] = await Promise.all([text(book), text(rels)]);
  const paths = new Map(tags(xml(r), "Relationship").map((x) => [x.getAttribute("Id"), (x.getAttribute("Target") ?? "").replace(/^\/?(xl\/)?/, "xl/")]));
  const sheets = tags(xml(b), "sheet").map((s) => ({ name: s.getAttribute("name") ?? "工作表", path: paths.get(s.getAttribute("r:id")) ?? "" }));

  const words = once(async () => {
    const en = find("xl/sharedStrings.xml");
    return en ? tags(xml(await text(en)), "si").map((si) => tags(si, "t").filter((t) => t.parentElement?.localName !== "rPh").map((t) => t.textContent ?? "").join("")) : [];
  });
  /** 哪些格子的樣式是「日期」。 */
  const dates = once(async () => {
    const en = find("xl/styles.xml");
    if (!en || en.usize > XML_MAX) return new Set<number>();
    const d = xml(await text(en));
    const codes = new Map(tags(d, "numFmt").map((f) => [Number(f.getAttribute("numFmtId")), f.getAttribute("formatCode") ?? ""]));
    const all = d.getElementsByTagName("cellXfs")[0];
    return new Set((all ? tags(all, "xf") : []).flatMap((x, i) => (isDate(Number(x.getAttribute("numFmtId")), codes.get(Number(x.getAttribute("numFmtId")))) ? [i] : [])));
  });
  const load = async (i: number): Promise<Sheet> => {
    const en = find(sheets[i]?.path ?? "");
    if (!en) throw new Error("讀不到這張工作表");
    const [ss, ds, src] = await Promise.all([words(), dates(), text(en)]);
    return sheetOf(xml(src), ss, ds);
  };
  return { names: sheets.map((s) => s.name), load };
}
function once<T>(job: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => (p ??= job());
}
function sheetOf(d: Document, words: readonly string[], dates: ReadonlySet<number>): Sheet {
  const rows: string[][] = [];
  let [cols, cut] = [0, false];
  for (const row of tags(d, "row")) {
    const r = Number(row.getAttribute("r")) - 1;
    const y = r >= 0 ? r : rows.length;
    if (y >= ROW_MAX) {
      cut = true;
      break;
    }
    const line = (rows[y] ??= []);
    let next = 0;
    for (const c of tags(row, "c")) {
      const ref = c.getAttribute("r");
      const x = ref ? colIndex(ref) : next;
      next = x + 1;
      const v = cellText(c, words, dates);
      if (x >= COL_MAX) cut = true;
      else if (v) {
        line[x] = v;
        cols = Math.max(cols, x + 1);
      }
    }
  }
  return { rows: Array.from(rows, (x) => x ?? []), cols, cut };
}
function cellText(c: Element, words: readonly string[], dates: ReadonlySet<number>): string {
  const t = c.getAttribute("t");
  const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
  if (t === "s") return words[Number(v)] ?? "";
  if (t === "inlineStr") return tags(c, "t").map((n) => n.textContent ?? "").join("");
  if (t === "b") return v === "1" ? "TRUE" : "FALSE";
  if (t && t !== "n") return v;
  return v === "" ? "" : dates.has(Number(c.getAttribute("s") ?? -1)) ? dateText(Number(v)) : numText(v);
}
