/** 直接放進來的檔案換過內容：留最近三版，隨時換得回去（課程裡的檔案跟著課程自己的版本走）。 */
import type { FileKind, SqlValue } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, row, rows, st } from "../../kernel/db.ts";

const KEEP = 3;
export type Version = { file_id: string; v: number; name: string; kind: FileKind; file_key: string | null; hash: string | null; url: string | null; mime: string; bytes: number; by_id: string; created_at: string };
export const versionsOf = (b: Base, id: string): Promise<Version[]> => rows<Version>(b.db, "SELECT * FROM depot_versions WHERE file_id = ? ORDER BY v DESC", id);
export const versionOf = (b: Base, id: string, v: number): Promise<Version | null> => row<Version>(b.db, "SELECT * FROM depot_versions WHERE file_id = ? AND v = ?", id, v);

/** 把現在的內容（was）收成一版；太舊的拿掉，gone＝那幾版的檔案，寫好以後交給 dropFiles。 */
export async function keepVersion(b: Base & { me: { id: string } }, id: string, was: Record<string, SqlValue>): Promise<{ list: Stmt[]; gone: string[] }> {
  const all = await versionsOf(b, id);
  const old = all.slice(KEEP - 1);
  const by = (await row<{ by_id: string }>(b.db, "SELECT by_id FROM locker_files WHERE id = ?", id))?.by_id ?? "";
  return {
    list: [
      st(b.db, "INSERT INTO depot_versions (file_id, v, name, kind, file_key, hash, url, mime, bytes, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        id, (all[0]?.v ?? 0) + 1, was["name"]!, was["kind"]!, was["file_key"]!, was["hash"]!, was["url"]!, was["mime"]!, was["bytes"]!, by, b.now),
      st(b.db, "DELETE FROM depot_versions WHERE file_id = ? AND v IN (SELECT value FROM json_each(?))", id, JSON.stringify(old.map((x) => x.v))),
      st(b.db, "UPDATE locker_files SET by_id = ? WHERE id = ?", b.me.id, id),
    ],
    gone: old.flatMap((x) => x.file_key ?? []),
  };
}
/** 復原「換內容」：剛剛收起來的那一版又變回現在的，不用再列一次。 */
export const unkeep = (b: Base, id: string, was: Record<string, SqlValue>): Stmt =>
  st(b.db, "DELETE FROM depot_versions WHERE file_id = ?1 AND v = (SELECT MAX(v) FROM depot_versions WHERE file_id = ?1) AND file_key IS ?2 AND url IS ?3", id, was["file_key"] ?? null, was["url"] ?? null);
/** 檔案真的刪掉時一起清：標籤、備註、以前的版本。 */
export async function forgetFiles(b: Base, ids: readonly string[]): Promise<{ list: Stmt[]; keys: string[] }> {
  const at = JSON.stringify(ids);
  const old = await rows<{ file_key: string }>(b.db, "SELECT file_key FROM depot_versions WHERE file_id IN (SELECT value FROM json_each(?)) AND file_key IS NOT NULL", at);
  return { list: ["depot_versions", "depot_file_tags", "depot_files", "nas_edits"].map((t) => st(b.db, `DELETE FROM ${t} WHERE file_id IN (SELECT value FROM json_each(?))`, at)), keys: old.map((x) => x.file_key) };
}
