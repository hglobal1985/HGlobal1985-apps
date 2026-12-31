/**
 * 圖上的字（海報的日期、主題、講師…）和「是什麼場面」：搜尋、排活動日期都靠它。
 * 一張圖只讀一次，記在圖上，不管它放在哪個中心、哪門課；AI 怎麼讀在 ai 那一區。
 */
import { realDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows, st, write } from "../../kernel/db.ts";
import { bump } from "../../kernel/versions.ts";

export type ImageKind = "poster" | "photo";
/** 有新的圖要讀：放在存照片的同一個 batch。讀過的、排過隊的不會再排一次。 */
export const readLater = (b: Base, image: string, kind: ImageKind): Stmt => st(b.db, "INSERT OR IGNORE INTO image_texts (image, kind, at) VALUES (?, ?, ?)", image, kind, b.now);

export type ImageToRead = { image: string; kind: ImageKind; tries: number; /** 1＝以前已經照欄位整理好了，補讀場景和日期時不用再整理一次。 */ sorted: number };
/** 還沒讀的圖，先來的先讀（AI 那一區的背景工作用）。 */
export const imagesToRead = (b: Base, n: number): Promise<ImageToRead[]> => rows(b.db, "SELECT image, kind, tries, fields_json IS NOT NULL AS sorted FROM image_texts WHERE state = 'wait' ORDER BY at LIMIT ?", n);

export type ImageRead = { text: string; fields?: [name: string, value: string][] | null; more?: string; scene?: string; on?: string | null; note?: string };
/** AI 讀好了：人自己填過的日期和文字不蓋掉；這次沒有整理欄位的，留著以前整理好的。 */
export async function saveImageRead(b: Base, image: string, r: ImageRead): Promise<void> {
  await write(b.db, [
    st(
      b.db,
      `UPDATE image_texts SET state = 'done', text = CASE WHEN text = '' THEN ?2 ELSE text END, fields_json = COALESCE(?3, fields_json), more = CASE WHEN ?3 IS NULL AND ?4 = '' THEN more ELSE ?4 END, scene = CASE WHEN ?5 = '' THEN scene ELSE ?5 END,
        happened_on = COALESCE(happened_on, ?6), note = ?7, at = ?8 WHERE image = ?1`,
      image, r.text.slice(0, 4000), r.fields?.length ? JSON.stringify(r.fields) : null, (r.more ?? "").slice(0, 2000), (r.scene ?? "").slice(0, 500), realDay(r.on), (r.note ?? "").slice(0, 200), b.now,
    ),
    bump(b.db, "centers"),
  ]);
}
/** 這次沒讀成：再排隊，第三次還是不行就不再試。 */
export const imageReadFailed = (b: Base, image: string, why: string): Promise<number[]> =>
  write(b.db, [st(b.db, "UPDATE image_texts SET tries = tries + 1, state = CASE WHEN tries >= 2 THEN 'fail' ELSE 'wait' END, note = ?, at = ? WHERE image = ?", why.slice(0, 200), b.now, image)]);

/** 人自己填的（活動日期、圖上的字）：只改有給的。 */
export function fixImage(b: Base, image: string, kind: ImageKind, change: { on?: string | null; text?: unknown }): Stmt[] {
  const text = typeof change.text === "string" ? change.text.trim().slice(0, 4000) : undefined;
  return [
    readLater(b, image, kind),
    ...(change.on !== undefined ? [st(b.db, "UPDATE image_texts SET happened_on = ? WHERE image = ?", realDay(change.on), image)] : []),
    ...(text !== undefined ? [st(b.db, "UPDATE image_texts SET text = ?, state = 'done', fields_json = NULL, more = '', at = ? WHERE image = ?", text, b.now, image)] : []),
  ];
}
/** 同一張圖換了檔案（雲端檔案裡的海報放到中心頁）：讀過的字帶過去，不用再讀一次。 */
export const copyRead = (b: Base, from: string, to: string): Stmt =>
  st(
    b.db,
    `UPDATE image_texts SET (state, text, fields_json, more, scene, happened_on, note) = (SELECT state, text, fields_json, more, scene, happened_on, note FROM image_texts WHERE image = ?1)
     WHERE image = ?2 AND EXISTS (SELECT 1 FROM image_texts WHERE image = ?1 AND state = 'done')`,
    from, to,
  );
/** 每天：圖已經真的刪掉的，字也不用留。 */
export const dropOldTexts = (b: Base): Promise<number[]> =>
  write(b.db, [st(b.db, "DELETE FROM image_texts WHERE at < ? AND NOT EXISTS (SELECT 1 FROM photos p WHERE p.file_key = image_texts.image) AND NOT EXISTS (SELECT 1 FROM courses c WHERE c.edm_key = image_texts.image) AND NOT EXISTS (SELECT 1 FROM locker_files f WHERE f.file_key = image_texts.image) AND NOT EXISTS (SELECT 1 FROM file_trash t WHERE t.key = image_texts.image)", b.now.slice(0, 8))]);
