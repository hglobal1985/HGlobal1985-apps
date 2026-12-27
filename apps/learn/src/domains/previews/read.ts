/** 讀文件每一頁的字：PDF 和 Office 請轉檔服務讀，純文字自己讀。要交給 AI 看的插圖先放在 docimg/，讀完就刪。 */
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows, st, write } from "../../kernel/db.ts";
import { reader } from "../locker/facts.ts";
import { Gone, Shut, TooBig, convert } from "./convert.ts";
import type { File } from "./cover.ts";
import { isSlides, plainText, readsAs } from "./kinds.ts";
import { slidesText } from "./slides.ts";

/** 一頁最多存幾個字；純文字檔照這個長度分頁。 */
const PAGE_CHARS = 5000;
const MAX_PAGES = 400;
type Page = { n: number; text: string; imgs?: { /** 圖的指紋。 */ h: string; /** 同一張圖第二次出現就不附了。 */ b64?: string }[] };
type Out = { pages: number; items: Page[] };
/** 圖在讀完以前放哪裡。 */
export const picKey = (pic: string): string => `docimg/${pic}.jpg`;
const isPic = (h: unknown): h is string => typeof h === "string" && /^[0-9a-f]{16,64}$/.test(h);

/** 舊的 Windows 記事本存的是 Big5。 */
export function decode(data: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("big5").decode(data);
  }
}
/** 照行切成一頁一頁：一頁滿了就換頁，不把一行切成兩半（一行就超過一頁的才切）。 */
export function splitText(text: string): string[] {
  const out: string[] = [];
  let now = "";
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (now && now.length + line.length > PAGE_CHARS) out.push(now), (now = "");
    now += (now ? "\n" : "") + line;
    while (now.length > PAGE_CHARS) out.push(now.slice(0, PAGE_CHARS)), (now = now.slice(PAGE_CHARS));
  }
  return (now.trim() ? [...out, now] : out).slice(0, MAX_PAGES);
}
async function pagesOf(b: Base, x: File): Promise<Out> {
  if (!plainText(x.ext))
    try {
      return (await (await convert(b, "text", readsAs(x.ext), x.key)).json()) as Out;
    } catch (e) {
      const list = (e instanceof TooBig || e instanceof Shut) && isSlides(x.ext) ? await slidesText(reader(b.env, x.key, x.bytes), x.bytes, MAX_PAGES).catch(() => null) : null;
      if (!list) throw e;
      return { pages: list.length, items: list.map((text, i) => ({ n: i + 1, text })) };
    }
  const o = await b.env.MEDIA.get(x.key, { range: { offset: 0, length: Math.min(x.bytes, 4 * 1024 * 1024) } });
  if (!o) throw new Gone("檔案不見了");
  const items = splitText(decode(await o.arrayBuffer()).replace(/^\ufeff/, "")).map((text, i) => ({ n: i + 1, text }));
  return { pages: items.length, items };
}
/** 一次寫進去的內容不能太大：照大小分成幾批。 */
function batches<T>(list: readonly T[], max = 400_000): string[] {
  const out: string[] = [];
  let [now, size] = [[] as string[], 0];
  for (const x of list) {
    const s = JSON.stringify(x);
    if (size + s.length > max && now.length) out.push(`[${now.join(",")}]`), ([now, size] = [[], 0]);
    now.push(s);
    size += s.length;
  }
  return now.length ? [...out, `[${now.join(",")}]`] : out;
}
const bytesOf = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** 讀一份、整份換新。回一共幾頁。 */
export async function readDoc(b: Base, x: File): Promise<number> {
  const got = await pagesOf(b, x);
  const items = (got.items ?? []).slice(0, MAX_PAGES).filter((p) => Number.isInteger(p.n) && p.n > 0);
  const pics = items.flatMap((p) => (p.imgs ?? []).filter((i) => isPic(i.h)).map((i, pos) => ({ page: p.n, pos, pic: i.h, b64: i.b64 })));
  const all = [...new Set(pics.map((p) => p.pic))];
  const known = new Set((all.length ? await rows<{ pic: string }>(b.db, "SELECT pic FROM pic_texts WHERE state <> 'failed' AND pic IN (SELECT value FROM json_each(?))", JSON.stringify(all)) : []).map((r) => r.pic));
  // 別的文件讀過的同一張圖不用再讀；沒讀過的先把圖放好，再排隊。
  const fresh = pics.filter((p) => p.b64 && !known.has(p.pic));
  for (const p of fresh) await b.env.MEDIA.put(picKey(p.pic), bytesOf(p.b64!).buffer as ArrayBuffer, { httpMetadata: { contentType: "image/jpeg" } });
  const total = Math.max(got.pages || 0, items.length);
  const list: Stmt[] = [
    st(b.db, "DELETE FROM preview_pages WHERE hash = ?", x.hash),
    st(b.db, "DELETE FROM preview_pics WHERE hash = ?", x.hash),
    ...batches(items.map((p) => [p.n, String(p.text ?? "").trim().slice(0, PAGE_CHARS)])).map((j) =>
      st(b.db, "INSERT OR REPLACE INTO preview_pages (hash, page, text) SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?2)", x.hash, j)),
    ...batches(pics.map((p) => [p.page, p.pos, p.pic])).map((j) =>
      st(b.db, "INSERT OR REPLACE INTO preview_pics (hash, page, pos, pic) SELECT ?1, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]') FROM json_each(?2)", x.hash, j)),
    ...(fresh.length ? [st(b.db, "INSERT INTO pic_texts (pic, at) SELECT value, ?2 FROM json_each(?1) WHERE true ON CONFLICT(pic) DO UPDATE SET state = 'queued', tries = 0, at = excluded.at WHERE state = 'failed'", JSON.stringify([...new Set(fresh.map((p) => p.pic))]), b.now)] : []),
    st(b.db, "UPDATE previews SET text = 1, text_why = '', pages = ? WHERE hash = ?", total, x.hash),
  ];
  await write(b.db, list);
  return total;
}
