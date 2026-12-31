/**
 * 「文件裡寫過這句話」：每一頁的字和插圖上的字放進全文索引（做法和逐字稿一樣，見 speech/find.ts）。
 * 索引只記哪一頁有哪些字，找到以後再打開那一頁確認真的有這句話。
 */
import type { DocHit } from "../../shared.ts";
import { speechPlain as plain } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st, write } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { gramsOf, matchOf } from "../speech/find.ts";

/** 同一份檔案裡每一頁都有的圖（Logo、頁尾）：不算那一頁的內容。 */
export const LOGO_PAGES = 5;
/** 這一頁全部的字：頁面上的，加上插圖上的。 */
const TEXT = `p.text || COALESCE((SELECT char(10) || group_concat(t.text, char(10)) FROM preview_pics x JOIN pic_texts t ON t.pic = x.pic
  WHERE x.hash = p.hash AND x.page = p.page AND t.text <> '' AND (SELECT COUNT(DISTINCT y.page) FROM preview_pics y WHERE y.pic = x.pic AND y.hash = x.hash) <= ${LOGO_PAGES}), '')`;

/** 找到的那一段：前面 16 個字、後面 60 個字。字中間有空白、換行也認得；沒有連在一起是 null。 */
export function cutOut(text: string, q: string): string | null {
  const say = plain(q);
  let all = "";
  const at: number[] = [];
  let i = 0;
  for (const ch of text) {
    for (const _ of plain(ch)) at.push(i);
    all += plain(ch);
    i += ch.length;
  }
  const hit = say ? all.indexOf(say) : -1;
  if (hit < 0) return null;
  const from = Math.max(0, at[hit]! - 16);
  return `${from ? "…" : ""}${text.slice(from, at[hit]! + 60).replace(/\s+/g, " ").trim()}`;
}
type Hit = { hash: string; page: number; text: string };
type Raw = Hit & { file: string; key: string };
const cut = <T extends Hit>(list: readonly T[], q: string): T[] =>
  list.flatMap((r) => {
    const text = cutOut(r.text, q);
    return text ? [{ ...r, text }] : [];
  });

/** 哪些雲端檔案裡寫過：檔案編號 → 最前面的那一段。看不看得到由叫的人再過濾。 */
export async function wroteFiles(b: Base, q: string): Promise<Map<string, { page: number; text: string }>> {
  const match = matchOf(q, []);
  const out = new Map<string, { page: number; text: string }>();
  if (!match) return out;
  const list = await rows<Raw>(
    b.db,
    `SELECT f.id AS file, p.hash, p.page, ${TEXT} AS text FROM (SELECT rowid AS id FROM preview_find WHERE preview_find MATCH ?1 ORDER BY rowid DESC LIMIT 2000) s
     JOIN preview_pages p ON p.find_id = s.id JOIN locker_files f ON f.hash = p.hash AND f.deleted_at IS NULL ORDER BY p.page LIMIT 400`,
    match,
  );
  for (const r of cut(list, q)) if (!out.has(r.file)) out.set(r.file, { page: r.page, text: r.text });
  return out;
}
/** 哪些檔案（R2 的鑰匙）裡寫過 → 最前面的那一段。課程檔案下載用；打不打得開由叫的人再過濾。 */
export async function wroteKeys(b: Base, q: string): Promise<Map<string, string>> {
  const match = matchOf(q, []);
  if (!match) return new Map();
  const list = await rows<Raw>(
    b.db,
    `SELECT '' AS file, b.key, p.hash, p.page, ${TEXT} AS text FROM (SELECT rowid AS id FROM preview_find WHERE preview_find MATCH ?1 ORDER BY rowid DESC LIMIT 2000) s
     JOIN preview_pages p ON p.find_id = s.id JOIN blobs b ON b.hash = p.hash ORDER BY p.page LIMIT 400`,
    match,
  );
  const out = new Map<string, string>();
  for (const r of cut(list, q)) if (!out.has(r.key)) out.set(r.key, r.text);
  return out;
}
/** 搜尋的「檔案裡寫到」：換成這個人打得開的教材附件，一份檔案最多兩頁。 */
export async function wroteLines(c: Ctx, q: string, n: number): Promise<DocHit[]> {
  const match = matchOf(q, []);
  if (!match) return [];
  const [list, cat, g] = await Promise.all([
    rows<Raw>(
      c.db,
      `SELECT '' AS file, b.key, p.hash, p.page, ${TEXT} AS text FROM (SELECT rowid AS id FROM preview_find WHERE preview_find MATCH ?1 ORDER BY rank LIMIT ?2) s
       JOIN preview_pages p ON p.find_id = s.id JOIN blobs b ON b.hash = p.hash`,
      match, n * 6,
    ),
    c.catalog(), c.gate(),
  ]);
  const hits = cut(list, q);
  if (!hits.length) return [];
  const keys = new Set(hits.map((h) => h.key));
  const at = new Map<string, { lesson: string; file: string }>();
  for (const l of cat.lessons.values()) for (const f of l.files) if (f.key && keys.has(f.key) && !at.has(f.key) && g.course(l.course).see && g.lesson(l).open && g.look(l.course, f).open) at.set(f.key, { lesson: l.id, file: f.id });
  const per = new Map<string, number>();
  return hits.flatMap((h): DocHit[] => {
    const to = at.get(h.key);
    const k = per.get(h.key) ?? 0;
    if (!to || k >= 2) return [];
    per.set(h.key, k + 1);
    return [{ ...to, page: h.page, text: h.text }];
  }).slice(0, n);
}

// ---------- 索引 ----------
const MANY = 100;
/** 把還沒放進去的放進索引。回放了幾頁；全部放好了 more 是 false。 */
export async function fillPages(j: Job): Promise<{ n: number; more: boolean }> {
  for (let n = 0; ; ) {
    const list = await rows<Hit>(j.db, `SELECT p.hash, p.page, ${TEXT} AS text FROM preview_pages p WHERE p.find_id = 0 LIMIT ?`, MANY);
    if (!list.length) return { n, more: false };
    let id = (await row<{ id: number | null }>(j.db, "SELECT MAX(id) AS id FROM preview_find_docsize"))?.id ?? 0;
    const todo: Stmt[] = [];
    for (const r of list) {
      const words = gramsOf(r.text).join(" ");
      if (words) todo.push(st(j.db, "INSERT INTO preview_find (rowid, words) VALUES (?, ?)", ++id, words));
      todo.push(st(j.db, "UPDATE preview_pages SET find_id = ? WHERE hash = ? AND page = ? AND find_id = 0", words ? id : -1, r.hash, r.page));
    }
    await write(j.db, todo);
    n += list.length;
    if (j.left() < 30_000) return { n, more: true };
  }
}
/** 每週檢查：索引不見了（從備份還原以後）、或留了太多改掉的舊字，就整份重新整理。 */
export async function tidyPages(j: Job): Promise<{ note: string }> {
  const r = (await row<{ top: number | null; live: number }>(j.db, "SELECT MAX(find_id) AS top, COUNT(*) AS live FROM preview_pages WHERE find_id > 0"))!;
  const f = (await row<{ top: number | null; n: number }>(j.db, "SELECT MAX(id) AS top, COUNT(*) AS n FROM preview_find_docsize"))!;
  if ((r.top ?? 0) <= (f.top ?? 0) && f.n <= r.live * 1.5 + 1000) return { note: "索引是好的" };
  await write(j.db, [st(j.db, "INSERT INTO preview_find (preview_find) VALUES ('delete-all')"), st(j.db, "UPDATE preview_pages SET find_id = 0 WHERE find_id <> 0")]);
  return { note: "整份重新整理" };
}
