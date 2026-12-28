/**
 * 每月課表：一個中心一個月一張圖。中心頁上傳、LINE 傳照片上架（domains/line）都走 publishSchedule。
 * 新的月份才通知訂閱的人（換圖不通知）；等一分鐘才發，按了復原就不會發出去。
 */
import { type ScheduleBoard, addDays, isMonth, monthText, twDay } from "../../shared.ts";
import { auditBy } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Crons } from "../../kernel/cron.ts";
import { type Job, type Jobs, enqueue } from "../../kernel/jobs.ts";
import { notify, unnotify } from "../../kernel/notify.ts";
import { mustUnit, unitById } from "../../kernel/org.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { centerPath, pubUrl } from "../catalog/index.ts";
import { imageSize } from "../media/image.ts";
import { dropImages, keepImages, saveImage } from "../media/store.ts";
import { followersOf } from "../social/follow.ts";
import { bookOf, centersList, monthPic, nameOf } from "./data.ts";

/** 這個月有哪些中心已經上傳了課表（課表上傳提醒用）。 */
export const uploadedSchedules = async (b: Base, ym: string): Promise<Set<string>> => new Set((await rows<{ u: string }>(b.db, "SELECT unit_id AS u FROM center_schedules WHERE ym = ?", ym)).map((r) => r.u));

export type OldSchedule = { unit: string; ym: string; was: { pic_key: string; by_id: string; at: string } | null };
const groupOf = (unit: string, ym: string): string => `center-schedule:${unit}:${ym}`;

/** 上架或更換課表。回上架前的樣子：要收回時交給 takeBackSchedule。 */
export async function publishSchedule(b: Base, by: string, unitId: string, ym: string, data: ArrayBuffer): Promise<OldSchedule & { url: string; path: string; name: string }> {
  if (!isMonth(ym)) return fail(400, "bad_month", "請選哪一個月的課表");
  const [u, book, cat] = await Promise.all([mustUnit(b, unitId), bookOf(b), b.catalog()]);
  if (u.kind !== "center") return fail(400, "no_schedule", "寰宇總部沒有課表");
  const image = await saveImage(b, data, { folder: "schedule", id: unitId, kind: "edm", by });
  const was = await row<{ pic_key: string; by_id: string; at: string; ver: number }>(b.db, "SELECT pic_key, by_id, at, ver FROM center_schedules WHERE unit_id = ? AND ym = ?", unitId, ym);
  const ver = was ? was.ver + 1 : 1;
  await write(b.db, [
    st(b.db, "INSERT INTO center_schedules (unit_id, ym, pic_key, ver, by_id, at, shape) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(unit_id, ym) DO UPDATE SET pic_key = ?3, ver = ?4, by_id = ?5, at = ?6, shape = ?7", unitId, ym, image.key, ver, by, b.now, image.height ? image.width / image.height : -1),
    auditBy(b, by, "center.schedule", "center", unitId, ym),
    bump(b.db, "centers"),
  ]);
  b.fresh = true;
  if (!was && ym >= twDay(b.ms).slice(0, 7)) await enqueue(b, { kind: "centers.announce", key: groupOf(unitId, ym), payload: { unit: unitId, ym, by }, delay: 60 });
  if (was && was.pic_key !== image.key) b.after(dropImages(b, [was.pic_key], "replaced", by), "收舊課表");
  return { unit: unitId, ym, was: was && { pic_key: was.pic_key, by_id: was.by_id, at: was.at }, url: pubUrl(image.key, ver), path: centerPath(cat, unitId), name: nameOf(book, u) };
}
/** 收回：回到上架前的樣子（原本沒有就拿掉），已經發出去的通知也收回。 */
export async function takeBackSchedule(b: Base, d: OldSchedule): Promise<void> {
  const now = await row<{ pic_key: string }>(b.db, "SELECT pic_key FROM center_schedules WHERE unit_id = ? AND ym = ?", d.unit, d.ym);
  await write(b.db, [
    d.was
      ? st(b.db, "INSERT INTO center_schedules (unit_id, ym, pic_key, ver, by_id, at) VALUES (?1, ?2, ?3, 1, ?4, ?5) ON CONFLICT(unit_id, ym) DO UPDATE SET pic_key = ?3, ver = ver + 1, by_id = ?4, at = ?5, shape = 0", d.unit, d.ym, d.was.pic_key, d.was.by_id, d.was.at)
      : st(b.db, "DELETE FROM center_schedules WHERE unit_id = ? AND ym = ?", d.unit, d.ym),
    keepImages(b, [d.was?.pic_key]),
    !d.was && unnotify(b, groupOf(d.unit, d.ym)),
    bump(b.db, "centers"),
  ]);
  b.fresh = true;
  if (now && now.pic_key !== d.was?.pic_key) b.after(dropImages(b, [now.pic_key], "replaced"), "收舊課表");
}
export async function removeSchedule(c: Ctx, unit: string, ym: string): Promise<UndoInfo> {
  const was = await row<{ pic_key: string; by_id: string; at: string }>(c.db, "SELECT pic_key, by_id, at FROM center_schedules WHERE unit_id = ? AND ym = ?", unit, ym);
  if (!was) return notFound("這個月的課表");
  const back = undoable(c, "centers.schedule", `已刪除 ${monthText(ym)}課表`, { unit, ym, was } satisfies OldSchedule);
  await write(c.db, [st(c.db, "DELETE FROM center_schedules WHERE unit_id = ? AND ym = ?", unit, ym), unnotify(c, groupOf(unit, ym)), auditBy(c, c.me.id, "center.schedule.remove", "center", unit, ym), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  c.after(dropImages(c, [was.pic_key], "deleted", c.me.id), "收舊課表");
  return back.undo;
}

export const scheduleJobs: Jobs = {
  "centers.announce": {
    label: "通知訂閱的人：新課表上架",
    lane: "fast",
    maxTries: 3,
    async run(j, p: { unit: string; ym: string; by: string }) {
      const [has, u, book, cat, to] = await Promise.all([row(j.db, "SELECT 1 FROM center_schedules WHERE unit_id = ? AND ym = ?", p.unit, p.ym), unitById(j, p.unit), bookOf(j), j.catalog(), followersOf(j, "center", p.unit)]);
      if (!has || !u) return;
      await notify(j, { type: "broadcast", to: to.filter((m) => m !== p.by), group: groupOf(p.unit, p.ym), once: true, title: `${nameOf(book, u)} ${monthText(p.ym)}課表上架`, body: "點進中心頁查看本月課程安排", link: centerPath(cat, p.unit) });
    },
  },
};

/** 圖的寬÷高：讀檔頭就知道；量不出來給 -1，不會一直重量。 */
async function shapeOf(j: Job, key: string): Promise<number> {
  const f = await j.env.MEDIA.get(key, { range: { offset: 0, length: 65_536 } });
  const size = f && imageSize(new Uint8Array(await f.arrayBuffer()));
  return size ? size.width / size.height : -1;
}
/** 還不知道寬高的課表（舊網站搬來的、復原回來的）、系列和課程的海報：量一次就好，一輪各最多 40 張。 */
async function measure(j: Job): Promise<void> {
  const [list, arts] = await Promise.all([
    rows<{ unit_id: string; ym: string; pic_key: string }>(j.db, "SELECT unit_id, ym, pic_key FROM center_schedules WHERE shape = 0 ORDER BY ym DESC LIMIT 40"),
    rows<{ image: string }>(j.db, "SELECT edm_key AS image FROM courses WHERE edm_key IS NOT NULL UNION SELECT edm_key FROM series WHERE edm_key IS NOT NULL EXCEPT SELECT image FROM art_shapes LIMIT 40"),
  ]);
  if (!list.length && !arts.length) return;
  const set = await Promise.all([
    ...list.map(async (x) => st(j.db, "UPDATE center_schedules SET shape = ? WHERE unit_id = ? AND ym = ? AND pic_key = ?", await shapeOf(j, x.pic_key), x.unit_id, x.ym, x.pic_key)),
    ...arts.map(async (x) => st(j.db, "INSERT OR REPLACE INTO art_shapes (image, shape) VALUES (?, ?)", x.image, await shapeOf(j, x.image))),
  ]);
  await write(j.db, [...set, bump(j.db, "centers")]);
}
export const scheduleCrons: Crons = [{ name: "centers.measure", label: "量課表和海報圖片的寬高（畫面才不會跳、四格才會先放直的）", every: "10m", run: measure }];

/** 後台「課表」：每個中心每個月有沒有上傳（month＝看到哪一個月為止，一次一年）。上傳過課表、但中心已經停用的也列出來。 */
export async function scheduleBoard(c: Ctx): Promise<ScheduleBoard> {
  const month = isMonth(c.q("month")) ? c.q("month")! : addDays(`${twDay(c.ms).slice(0, 7)}-28`, 7).slice(0, 7);
  const from = `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
  const [book, cat, units] = await Promise.all([bookOf(c), c.catalog(), centersList(c)]);
  const live = units.filter((u) => u.kind === "center");
  const gone = (await Promise.all(Object.keys(book.months).filter((id) => !live.some((u) => u.id === id)).map((id) => unitById(c, id)))).filter((u) => u !== null);
  const people = await c.roster.cards([...new Set(Object.values(book.months).flat().map((m) => m.by))]).catch(() => new Map<string, { name: string }>());
  return {
    month, from,
    centers: [...live, ...gone].map((u) => ({
      id: u.id, name: nameOf(book, u), path: centerPath(cat, u.id), gone: !u.active,
      months: Object.fromEntries((book.months[u.id] ?? []).filter((m) => m.ym > from && m.ym <= month).map((m) => [m.ym, { pic: monthPic(m).pic, at: m.at, by: people.get(m.by)?.name ?? "" }])),
    })),
  };
}
