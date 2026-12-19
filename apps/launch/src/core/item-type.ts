import { FILE_TYPE_LABEL, LINK_TYPES, linkStart, type FileType } from "../contract/files.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { fail } from "./base.ts";

/**
 * 項目的分類（課程檔案下載與 LINE 雲頻道共用同一套，杜杜龍 2026-12-19「不要設定二套」）。
 * 記在 locker_items.ftype／link_chk／ftype_lock；課程檔案下載的 file_meta.ftype 同一個指令一起改（清單篩選用）。
 * 讀的時候一律用 contract/files.ts 的 itemTypeOf。
 */

/** 把分類寫進去（兩邊共用）。chk：ok＝判斷完、fail＝這次失敗（下次再試）、reset＝重新交給背景判斷；lock：手動指定（1）或交還系統（0）。 */
export function typeStmts(db: D1Database, id: string, t: FileType | null, o: { chk?: "ok" | "fail" | "reset"; lock?: 0 | 1; onlyAuto?: boolean } = {}): D1PreparedStatement[] {
  const sets = ["ftype = COALESCE(?, ftype)"];
  if (o.chk === "ok") sets.push("link_chk = 1");
  if (o.chk === "fail") sets.push("link_chk = link_chk - 1");
  if (o.chk === "reset") sets.push("link_chk = 0");
  if (o.lock !== undefined) sets.push(`ftype_lock = ${o.lock}`);
  const auto = o.onlyAuto ? " AND ftype_lock = 0" : "";
  return [
    db.prepare(`UPDATE locker_items SET ${sets.join(", ")} WHERE id = ?${auto}`).bind(t, id),
    ...(t ? [db.prepare(`UPDATE file_meta SET ftype = ? WHERE item_id = ?${o.onlyAuto ? " AND (SELECT ftype_lock FROM locker_items WHERE id = ?) = 0" : ""}`).bind(t, id, ...(o.onlyAuto ? [id] : []))] : []),
  ];
}

/** 連結剛存進來（或換了網址）：先照網址分，社群媒體與 Canva 交給背景看內容。手動指定過的不動。 */
export function linkStartStmts(db: D1Database, id: string, url: string | null): D1PreparedStatement[] {
  const s = linkStart(url);
  return typeStmts(db, id, s.ftype, { chk: s.chk ? "ok" : "reset", onlyAuto: true });
}

/** 手動改連結的類型（"auto"＝交給系統自動判斷）。檔案的類型跟著副檔名，不能改。回傳操作紀錄文字。 */
export function manualTypeStmts(db: D1Database, it: { id: string; kind: string; url: string | null }, v: unknown): { stmts: D1PreparedStatement[]; text: string } {
  if (it.kind !== "link") fail(400, "invalid_request", "檔案的類型跟著副檔名，不能手動改");
  if (v === "auto") return { stmts: [...typeStmts(db, it.id, null, { lock: 0 }), ...linkStartStmts(db, it.id, it.url)], text: "交給系統自動判斷" };
  const t = (LINK_TYPES as unknown[]).includes(v) ? (v as FileType) : fail(400, "invalid_request", "沒有這個類型");
  return { stmts: typeStmts(db, it.id, t, { lock: 1, chk: "ok" }), text: `改成「${FILE_TYPE_LABEL[t]}」` };
}

/** 連結的分類怎麼來的（給能編輯的人看）。 */
export const typeByOf = (r: { kind: string; ftype_lock?: number; link_chk?: number }): "auto" | "pending" | "manual" | undefined =>
  r.kind !== "link" ? undefined : r.ftype_lock ? "manual" : (r.link_chk ?? 1) < 1 ? "pending" : "auto";
