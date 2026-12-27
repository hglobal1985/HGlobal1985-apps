/** 文件每一頁的字給人看：看得到檔案的人都看得到。教材的附件、雲端檔案長得一樣（packages/shared/src/docs.ts 的 DocText）。 */
import { type DocPage, type DocText, docFile } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { filesOf } from "../locker/rows.ts";
import { mustSee } from "../locker/see.ts";
import { openLesson } from "../play/page.ts";
import { mustRead } from "../speech/readers.ts";
import { LOGO_PAGES } from "./find.ts";
import { spendStop } from "../../kernel/spend.ts";
import { readsAs, waitsFor } from "./kinds.ts";

type Head = { ext: string; text: number; pages: number; text_why: string };
/** 一份檔案每一頁的字；問課程、問 AI 講師也用這一份。hash 是空的＝不是檔案。 */
export async function docText(b: Base, hash: string | null): Promise<DocText> {
  const none: DocText = { state: "none", total: 0, left: 0, note: "", pages: [] };
  if (!hash) return none;
  const [h, pages, pics] = await Promise.all([
    row<Head>(b.db, "SELECT ext, text, pages, text_why FROM previews WHERE hash = ?", hash),
    rows<{ page: number; text: string }>(b.db, "SELECT page, text FROM preview_pages WHERE hash = ? ORDER BY page", hash),
    rows<{ page: number; pic: string; state: string; text: string }>(b.db, "SELECT x.page, x.pic, t.state, t.text FROM preview_pics x JOIN pic_texts t ON t.pic = x.pic WHERE x.hash = ? ORDER BY x.page, x.pos", hash),
  ]);
  if (!h || !readsAs(h.ext)) return none;
  if (h.text === -2) return { ...none, state: "failed", note: h.text_why };
  if (h.text !== 1) return { ...none, state: waitsFor("text", true, false).includes(h.ext) && (await spendStop(b, "box")) ? "off" : "queued" };
  const on = new Map<string, Set<number>>();
  for (const p of pics) on.set(p.pic, (on.get(p.pic) ?? new Set()).add(p.page));
  const by = new Map<number, string[]>();
  for (const p of pics) {
    const text = p.text.trim();
    const had = by.get(p.page) ?? [];
    // 每一頁都有的 Logo、頁尾不列；同一頁重複的只列一次。
    if (text && on.get(p.pic)!.size <= LOGO_PAGES && !had.includes(text)) by.set(p.page, [...had, text]);
  }
  return {
    state: "done",
    total: h.pages,
    left: new Set(pics.filter((p) => p.state === "queued").map((p) => p.pic)).size,
    note: "",
    pages: pages.map((p) => ({ n: p.page, text: p.text, pics: by.get(p.page) ?? [] })).filter((p) => p.text.trim() || p.pics.length),
  };
}
/** 一筆教材上每一份文件的字（問 AI、重點卡用）；還沒讀好、沒有字的不列。最多看前面四份。 */
export async function docsOf(b: Base, files: readonly { id: string; key: string | null }[]): Promise<{ file: string; pages: DocPage[] }[]> {
  const some = files.filter((f) => f.key).slice(0, 4);
  if (!some.length) return [];
  const hashes = new Map((await rows<{ key: string; hash: string }>(b.db, "SELECT key, hash FROM blobs WHERE key IN (SELECT value FROM json_each(?))", JSON.stringify(some.map((f) => f.key)))).map((r) => [r.key, r.hash]));
  const list = await Promise.all(some.map(async (f) => ({ file: f.id, pages: (await docText(b, hashes.get(f.key!) ?? null)).pages })));
  return list.filter((x) => x.pages.length);
}
type Place = { hash: string | null; name: string };
const filePlace = async (c: Ctx): Promise<Place> => {
  const f = (await filesOf(c, [c.params["id"]!]))[0] ?? notFound("這個檔案");
  await mustSee(c, f, true);
  await mustRead(c, f.owner_id);
  return { hash: f.hash, name: f.name };
};
/** 教材可以有好幾份檔案：:file 是附件的編號。 */
const lessonPlace = async (c: Ctx): Promise<Place> => {
  const l = openLesson(await c.catalog(), await c.gate(), c.params["id"]!);
  await mustRead(c);
  const f = l.files.find((x) => x.id === c.params["file"] && x.key) ?? notFound("這個檔案");
  return { hash: (await row<{ hash: string }>(c.db, "SELECT hash FROM blobs WHERE key = ?", f.key))?.hash ?? null, name: f.name };
};
export const fileText = async (c: Ctx): Promise<DocText> => docText(c, (await filePlace(c)).hash);
export const lessonText = async (c: Ctx): Promise<DocText> => docText(c, (await lessonPlace(c)).hash);
/** 下載整份文字檔；開頭的記號讓 Windows 的記事本不會變亂碼。 */
async function download(c: Ctx, p: Place): Promise<Response> {
  const { pages } = await docText(c, p.hash);
  if (!pages.length) return notFound("這份檔案的文字");
  return new Response(`\ufeff${docFile(pages)}\n`, { headers: { "content-type": "text/plain; charset=utf-8", "content-disposition": "attachment; filename=\"text.txt\"", "cache-control": "private, no-store" } });
}
export const fileDoc = async (c: Ctx): Promise<Response> => download(c, await filePlace(c));
export const lessonDoc = async (c: Ctx): Promise<Response> => download(c, await lessonPlace(c));
