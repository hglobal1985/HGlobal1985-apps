/**
 * 把一張照片上架成中心課表或中心 EDM（杜杜龍 2026-12-16「LINE 傳課表／EDM 按一下上架」＋儲存櫃「上架成課表」）。
 * 中心頁上傳課表（PUT /admin/center-schedules）、儲存櫃「放到中心 EDM」、LINE 按鈕上架都走這裡，規則只有一份。
 * 上架後可以「收回」（line-actions.ts）：所以這裡回傳收回需要的資料；被換掉的舊課表圖先不刪，收回期限過了才由例行清理刪。
 */
import type { D1Database, Env } from "../d1.ts";
import { shrinkImage } from "../image-store.ts";
import { scheduleKey, scheduleOverride } from "../schedule-convert.ts";
import { loadConfig } from "../ui-config.ts";
import { sniffImage } from "../media.ts";
import { audit, logNoticeSend, type Session } from "./base.ts";
import { notifySubscribers } from "./course-admin.ts";
import { addCoverRow } from "./media.ts";
import { ocrEdmImage } from "../edm-vision.ts";
import { structureEdm } from "../edm-structure.ts";

export type Publisher = { sub: string; name: string };
export type ScheduleUndo = { kind: "schedule"; centerKey: string; centerLabel: string; ym: string; newKey: string; oldKey: string | null; oldVersion: number | null };
export type EdmUndo = { kind: "edm"; centerKey: string; centerLabel: string; coverId: string; r2Key: string };

/** 上架課表：壓縮（相簿存檔格式）→ 存 R2 → 寫 center_schedules；新月份通知訂閱者。keepOld＝舊圖先不刪（之後可以收回）。 */
export async function publishSchedule(env: Env, db: D1Database, o: { center: { key: string; label: string }; ym: string; data: Uint8Array; by: Publisher; keepOld?: boolean }): Promise<ScheduleUndo> {
  const bucket = env.MEDIA;
  if (!bucket) throw Object.assign(new Error("圖片儲存空間尚未啟用"), { code: "storage_not_ready" });
  const img = sniffImage(o.data);
  if (!img) throw Object.assign(new Error("請上傳 JPG、PNG 或 WebP 圖片"), { code: "invalid_image" });
  const old = await db.prepare("SELECT image_key AS k, version AS v FROM center_schedules WHERE center_key = ? AND ym = ?").bind(o.center.key, o.ym).first<{ k: string; v: number }>();
  // 課表有小字，長邊用 EDM 的上限；格式與畫質套用「相簿存檔格式」（預設 AVIF 60，杜杜龍 2026-12-09，見 schedule-convert.ts）
  const shrunk = await shrinkImage(env, o.data.buffer.slice(o.data.byteOffset, o.data.byteOffset + o.data.byteLength) as ArrayBuffer, img.type, "edm", false, scheduleOverride((await loadConfig(db)).app));
  const key = scheduleKey(shrunk.type);
  await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
  await db.batch([
    db
      .prepare("INSERT INTO center_schedules (center_key, ym, center_label, image_key, edited_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT(center_key, ym) DO UPDATE SET image_key = excluded.image_key, center_label = excluded.center_label, edited_by = excluded.edited_by, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
      .bind(o.center.key, o.ym, o.center.label, key, o.by.sub),
    audit(db, o.by.sub, "center.schedule_upload", "center", o.center.key, o.ym),
  ]);
  if (old?.k && !o.keepOld) await bucket.delete(old.k).catch(() => undefined);
  // 新月份才通知訂閱者（更換同月的圖不重複通知）；上傳的人自己不再收到確認通知，改寫進發送紀錄（杜杜龍 2026-12-06）。
  if (!old) {
    const link = `/courses?center=${encodeURIComponent(o.center.label)}`;
    const title = `${o.center.label}${o.ym.replace("-", "年")}月課表上架`;
    const sent = await notifySubscribers(db, o.center.key, "broadcast", title, "點進中心頁查看本月課程安排", link, o.by.sub);
    await logNoticeSend(db, o.by, title, link, sent);
  }
  return { kind: "schedule", centerKey: o.center.key, centerLabel: o.center.label, ym: o.ym, newKey: key, oldKey: old?.k ?? null, oldVersion: old?.v ?? null };
}

/** 收回課表：原本有舊圖就換回舊圖，原本沒有就刪掉這個月；這次上架的圖檔刪除。課表已經又被別人換過就不動（回 false）。 */
export async function undoSchedule(env: Env, db: D1Database, u: ScheduleUndo, by: string): Promise<boolean> {
  const cur = await db.prepare("SELECT image_key AS k FROM center_schedules WHERE center_key = ? AND ym = ?").bind(u.centerKey, u.ym).first<{ k: string }>();
  if (!cur || cur.k !== u.newKey) return false;
  const oldOk = u.oldKey && env.MEDIA ? !!(await env.MEDIA.head(u.oldKey).catch(() => null)) : false;
  await db.batch([
    oldOk ? db.prepare("UPDATE center_schedules SET image_key = ?, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE center_key = ? AND ym = ?").bind(u.oldKey, u.centerKey, u.ym) : db.prepare("DELETE FROM center_schedules WHERE center_key = ? AND ym = ?").bind(u.centerKey, u.ym),
    audit(db, by, "center.schedule_undo", "center", u.centerKey, u.ym),
  ]);
  await env.MEDIA?.delete(u.newKey).catch(() => undefined);
  return true;
}

/** 上架 EDM：複製一份照片到中心 EDM（儲存櫃原檔不動）；已辨識的文字與活動日期直接帶過去。 */
export async function publishEdm(env: Env, db: D1Database, o: { center: { key: string; label: string }; r2: string; mime: string; width: number; height: number; ocrText?: string | null; eventDate?: string | null; by: Publisher; avatarUrl?: string | null; defer?: (p: Promise<unknown>) => void }): Promise<EdmUndo> {
  const bucket = env.MEDIA;
  if (!bucket) throw Object.assign(new Error("圖片儲存空間尚未啟用"), { code: "storage_not_ready" });
  const obj = await bucket.get(o.r2);
  if (!obj) throw Object.assign(new Error("找不到這張照片的檔案"), { code: "not_found" });
  const data = await new Response(obj.body).arrayBuffer();
  const type = obj.httpMetadata?.contentType || o.mime || "image/jpeg";
  const key = `album/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${(o.r2.split(".").pop() ?? "jpg").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "jpg"}`;
  await bucket.put(key, data, { httpMetadata: { contentType: type } });
  const s = { kind: o.avatarUrl ? "central" : "demo", sub: o.by.sub, name: o.by.name, avatarUrl: o.avatarUrl ?? null } as unknown as Session;
  const cid = await addCoverRow(db, { s, kind: "center", centerKey: o.center.key, ownerKey: "", scope: "edm" }, { kind: "image", r2Key: key, posterKey: null, width: o.width, height: o.height, durationSec: 0, bytes: data.byteLength, by: o.by.sub });
  const run = (p: Promise<unknown>) => (o.defer ? o.defer(p.catch(() => undefined)) : void p.catch(() => undefined));
  if (o.ocrText) {
    await db.prepare("UPDATE cover_media SET ocr_text = ?, event_date = ?, ocr_status = 'done', ocr_model = 'locker', ocr_fields = '', ocr_fmt = '' WHERE id = ?").bind(o.ocrText, o.eventDate ?? null, cid).run();
    run(structureEdm(env, db, cid));
  } else run(ocrEdmImage(env, db, cid));
  return { kind: "edm", centerKey: o.center.key, centerLabel: o.center.label, coverId: cid, r2Key: key };
}

/** 收回 EDM：刪掉這次放上去的那一張（已經綁定課程的不能刪，回 false）。 */
export async function undoEdm(env: Env, db: D1Database, u: EdmUndo, by: string): Promise<boolean> {
  const row = await db.prepare("SELECT r2_key, course_id FROM cover_media WHERE id = ?").bind(u.coverId).first<{ r2_key: string; course_id: string | null }>();
  if (!row) return true; // 已經被刪掉了
  if (row.course_id) return false;
  await db.batch([db.prepare("DELETE FROM cover_media WHERE id = ?").bind(u.coverId), audit(db, by, "cover_media.undo", "center", u.centerKey, u.coverId)]);
  const shared = await db.prepare("SELECT 1 AS ok FROM center_art WHERE edm_key = ? OR cover_key = ?").bind(row.r2_key, row.r2_key).first();
  if (!shared) await env.MEDIA?.delete(row.r2_key).catch(() => undefined);
  return true;
}
