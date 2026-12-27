/**
 * 工作 preview.make：做封面 → 讀每一頁的字 → 請 AI 讀插圖 → 放進搜尋。
 * 每一輪、每一天都有上限；一份檔案最多試兩次（兩次用不同的方法）。服務沒有回應不算檔案失敗，下一輪再做。
 */
import { iso, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run } from "../../kernel/db.ts";
import { type Job, type JobOut, enqueue } from "../../kernel/jobs.ts";
import { setThumb } from "../files/blobs.ts";
import { spendStop } from "../../kernel/spend.ts";
import { NoBrowser, Shooter } from "../media/shots.ts";
import { Busy, Gone } from "./convert.ts";
import { type File, draw } from "./cover.ts";
import { fillPages } from "./find.ts";
import { OFFICE_EXTS, PAGE_EXTS, type Way, waitsFor, wayOf } from "./kinds.ts";
import { type Did, readPics } from "./pics.ts";
import { makeSoon, wantPreview } from "./queue.ts";
import { readDoc } from "./read.ts";

/** 一天最多幾份：雲端瀏覽器每個月有免費時數（一份約 10 秒，和 YouTube 截圖共用）；轉檔服務照開機時間算。 */
const DAY = { page: 100, office: 200 };
const BATCH = 12;
/** 失敗一次的隔多久再試。 */
const RETRY_MS = 10 * 60_000;

/** 有人在用的檔案才做：傳了沒放進任何地方的、已經丟掉的不做。 */
const USED = "(EXISTS (SELECT 1 FROM attachments a WHERE a.hash = p.hash) OR EXISTS (SELECT 1 FROM locker_files f WHERE f.hash = p.hash AND f.deleted_at IS NULL))";
type Row = File & { tried: number };
type What = "cover" | "text";
/** 停下來的原因（空白＝可以用）：page＝雲端瀏覽器、office＝轉檔服務。 */
export type Stops = { page: string; office: string };
export const stopsOf = async (b: Base): Promise<Stops> => {
  const [page, office] = await Promise.all([spendStop(b, "browser"), spendStop(b, "box")]);
  return { page: b.env.BROWSER ? page : "雲端瀏覽器現在沒有回應", office };
};
/** 現在做不了、要等的那幾種檔案。 */
const held = (what: What, s: Stops): string => JSON.stringify(waitsFor(what, !s.page, !s.office));
const waiting = (b: Base, what: What, s: Stops): Promise<Row[]> =>
  rows<Row>(
    b.db,
    `SELECT p.hash, p.ext, -p.${what} AS tried, b.key, b.bytes, b.type FROM previews p JOIN blobs b ON b.hash = p.hash
     WHERE p.${what} IN (0, -1) AND (p.${what} = 0 OR p.tried_at IS NULL OR p.tried_at < ?1) AND ${USED}
       AND p.ext NOT IN (SELECT value FROM json_each(?2)) ORDER BY p.at DESC LIMIT ${BATCH}`,
    iso(b.ms - RETRY_MS), held(what, s),
  );
/** 今天各做了幾份。 */
async function usedToday(b: Base): Promise<typeof DAY> {
  const r = await row<{ page: number | null; office: number | null }>(
    b.db,
    "SELECT SUM(ext IN (SELECT value FROM json_each(?2))) AS page, SUM(ext IN (SELECT value FROM json_each(?3))) AS office FROM previews WHERE tried_at >= ?1",
    iso(Date.parse(`${twDay(b.ms)}T00:00:00+08:00`)), JSON.stringify(PAGE_EXTS), JSON.stringify(OFFICE_EXTS),
  );
  return { page: DAY.page - (r?.page ?? 0), office: DAY.office - (r?.office ?? 0) };
}
/** 先記一次失敗，做好了再改：做到一半被中斷也算一次，壞掉的檔案才不會一直重來。 */
async function attempt(j: Job, what: What, r: Row, go: () => Promise<void>): Promise<"ok" | "bad" | "busy"> {
  await run(j.db, `UPDATE previews SET ${what} = ?, ${what}_why = '做到一半中斷了', tried_at = ? WHERE hash = ?`, -r.tried - 1, j.now, r.hash);
  try {
    await go();
    return "ok";
  } catch (e) {
    const why = (e instanceof Error ? e.message : String(e)).slice(0, 200);
    const busy = e instanceof Busy || e instanceof NoBrowser;
    if (e instanceof Gone) await run(j.db, "UPDATE previews SET cover = MIN(cover, -2), text = MIN(text, -2), cover_why = ?1, text_why = ?1 WHERE hash = ?2", why, r.hash);
    else await run(j.db, `UPDATE previews SET ${what} = ?, ${what}_why = ? WHERE hash = ?`, busy ? -r.tried : -r.tried - 1, why, r.hash);
    return busy ? "busy" : "bad";
  }
}

async function covers(j: Job, left: typeof DAY, stops: Stops): Promise<Did> {
  const out: Did = { done: 0, bad: 0, more: false, why: "" };
  // 已經有縮圖的不用做：雲端檔案的照片、影片自己會做，舊網站搬過來的也有。
  await run(j.db, "UPDATE previews SET cover = 1, cover_why = '' WHERE cover IN (0, -1) AND EXISTS (SELECT 1 FROM blobs b WHERE b.hash = previews.hash AND b.thumb_key IS NOT NULL)");
  const list = await waiting(j, "cover", stops);
  if (!list.length) return out;
  const shooter = new Shooter(j);
  /** 這一輪沒有回應的服務。 */
  const off = new Set<Way>((["page", "office"] as const).filter((x) => stops[x]));
  try {
    for (const r of list) {
      if (j.left() < 180_000) return { ...out, more: true };
      const way = wayOf(r.ext, r.bytes, r.tried, left.page > 0 && !off.has("page"), !off.has("office"));
      if (!way || off.has(way) || (way === "office" && left.office <= 0)) {
        out.why ||= off.size ? stops.page || stops.office || "雲端瀏覽器或轉檔服務現在沒有回應" : "今天的份數做完了，明天接著做";
        continue;
      }
      await j.guard();
      if (way === "page" || way === "office") left[way]--;
      const did = await attempt(j, "cover", r, async () => {
        const { pic, pages } = await draw(j, r, way, shooter);
        await setThumb(j, r.hash, pic);
        await run(j.db, "UPDATE previews SET cover = 1, cover_why = '', pages = MAX(pages, ?) WHERE hash = ?", pages, r.hash);
      });
      if (did === "busy") off.add(way);
      else out[did === "ok" ? "done" : "bad"]++;
    }
  } finally {
    await shooter.close();
  }
  return { ...out, more: list.length === BATCH && out.done > 0 };
}
async function texts(j: Job, left: typeof DAY, stops: Stops): Promise<Did> {
  const out: Did = { done: 0, bad: 0, more: false, why: "" };
  const list = await waiting(j, "text", stops);
  for (const r of list) {
    if (j.left() < 180_000) return { ...out, more: true };
    if (left.office <= 0) return { ...out, why: "今天的份數做完了，明天接著做" };
    await j.guard();
    left.office--;
    const did = await attempt(j, "text", r, async () => void (await readDoc(j, r)));
    if (did === "busy") return { ...out, why: stops.office || "轉檔服務現在沒有回應" };
    out[did === "ok" ? "done" : "bad"]++;
  }
  return { ...out, more: list.length === BATCH && out.done > 0 };
}

const say = (what: string, d: Did, unit: string): string => (d.done || d.bad ? `${what} ${d.done} ${unit}${d.bad ? `（沒成功 ${d.bad}）` : ""}` : "");
export async function make(j: Job): Promise<JobOut> {
  const [left, stops] = await Promise.all([usedToday(j), stopsOf(j)]);
  const [a, b, c] = [await covers(j, left, stops), await texts(j, left, stops), await readPics(j)];
  const f = await fillPages(j);
  const note = [say("封面", a, "份"), say("文字", b, "份"), say("插圖", c, "張"), a.why || b.why || c.why].filter(Boolean).join("、");
  return a.more || b.more || c.more || f.more ? { again: 2, note } : { note: note || "都做好了" };
}

/** 每十分鐘：還有做得了的就叫醒它；沒事做的時候只看一眼。 */
export async function tick(b: Base): Promise<{ note: string }> {
  const s = await stopsOf(b);
  const some = (what: What, n: number): string => `EXISTS (SELECT 1 FROM previews WHERE ${what} IN (0, -1) AND ext NOT IN (SELECT value FROM json_each(?${n})))`;
  const r = await row<{ n: number }>(
    b.db,
    `SELECT ${some("cover", 1)} OR ${some("text", 2)} OR EXISTS (SELECT 1 FROM pic_texts WHERE state = 'queued') OR EXISTS (SELECT 1 FROM preview_pages WHERE find_id = 0) AS n`,
    held("cover", s), held("text", s),
  );
  if (r?.n) await makeSoon(b, 0);
  return { note: "" };
}
/** 每天：漏掉的補進來，檔案已經永久刪掉的跟著清掉。 */
export async function sweep(j: Job): Promise<{ note: string }> {
  const lost = await rows<{ hash: string; key: string; type: string }>(j.db, "SELECT hash, key, type FROM blobs b WHERE NOT EXISTS (SELECT 1 FROM previews p WHERE p.hash = b.hash) LIMIT 500");
  for (let i = 0; i < lost.length; i += 50) await j.db.batch(lost.slice(i, i + 50).map((x) => wantPreview(j, x)));
  const gone = await run(j.db, "DELETE FROM previews WHERE NOT EXISTS (SELECT 1 FROM blobs b WHERE b.hash = previews.hash)");
  for (const t of ["preview_pages", "preview_pics"]) await run(j.db, `DELETE FROM ${t} WHERE NOT EXISTS (SELECT 1 FROM previews p WHERE p.hash = ${t}.hash)`);
  const pics = await rows<{ pic: string }>(j.db, "SELECT pic FROM pic_texts t WHERE NOT EXISTS (SELECT 1 FROM preview_pics x WHERE x.pic = t.pic) LIMIT 1000");
  if (pics.length) {
    await j.env.MEDIA.delete(pics.map((p) => `docimg/${p.pic}.jpg`));
    await run(j.db, "DELETE FROM pic_texts WHERE pic IN (SELECT value FROM json_each(?))", JSON.stringify(pics.map((p) => p.pic)));
  }
  if (lost.length) await enqueue(j, { kind: "preview.make", key: "preview.make" });
  return { note: `補 ${lost.length} 份、清 ${gone} 份` };
}
