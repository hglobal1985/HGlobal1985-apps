/**
 * 教材的固定縮圖：抓影片的某一格存起來，課程頁、清單、播放器載入前都用這一張。
 * 哪一格：編課的人指定的 → AI 挑的 → 開始後 20 秒（這一段不到 20 秒就取正中間）。
 * lessons.still_due＝什麼時候該抓（空白＝不用）：存教材時寫、抓到清掉、失敗往後延；最多試五次就停，列在後台「抓不到畫面的影片」。
 * 人指定的那一格他正在等，失敗了 1、3、10 分鐘後就再試（杜杜龍 2026-12-29）；自動的慢慢試，省免費時數。
 */
import { iso, type LessonStill, sameStill, type StillFrom, stillSec, stillSrc } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows, run, st, write } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { enqueue, type Job, type JobOut } from "../../kernel/jobs.ts";
import { bump } from "../../kernel/versions.ts";
import { muxShot } from "./mux.ts";
import { candAt } from "./pick.ts";
import { NoBrowser, Shooter } from "./shots.ts";
import { dropFiles, saveImage } from "./store.ts";

export const MAX_TRIES = 5;
const WAIT_MIN = { picked: [1, 3, 10, 60], auto: [60, 6 * 60, 24 * 60, 7 * 24 * 60] } as const;

type Row = { id: string; type: string; ref: string; start_sec: number | null; end_sec: number | null; thumb_sec: number | null; ai_sec: number | null; still_key: string | null; still_src: string | null; still_tries: number };
const SQL = "SELECT l.id, m.type, m.ref, l.start_sec, l.end_sec, l.thumb_sec, l.ai_sec, l.still_key, l.still_src, l.still_tries FROM lessons l JOIN media m ON m.id = l.media_id";
const fromRow = (r: Row): StillFrom => ({ type: r.type, ref: r.ref, start: r.start_sec, end: r.end_sec, thumbSec: r.thumb_sec, aiSec: r.ai_sec });

/** 測試換成假的。 */
export const camera = { shoot: async (env: Env, x: StillFrom, sec: number, shooter: Shooter): Promise<Uint8Array | null> => (x.type === "mux" ? muxShot(env, x.ref, sec, 1280) : ((await shooter.youtube(x.ref, { at: sec, exact: x.thumbSec !== null }))[0]?.bytes ?? null)) };

/** 存一張固定縮圖；抓的期間影片或時間又被改過就作廢。存完一批以後要自己 bump("catalog")。 */
export async function putStill(b: Base, r: { id: string; src: string; old: string | null }, bytes: Uint8Array): Promise<boolean> {
  const img = await saveImage(b, bytes.slice().buffer as ArrayBuffer, { folder: "lesson", id: r.id, kind: "cover" });
  const now = (await rows<Row>(b.db, `${SQL} WHERE l.id = ?`, r.id))[0];
  if (!now || !sameStill(stillSrc(fromRow(now)), r.src)) return false;
  await run(b.db, "UPDATE lessons SET still_key = ?, still_src = ?, still_due = NULL, still_tries = 0, art_ver = art_ver + 1 WHERE id = ?", img.key, r.src, r.id);
  if (r.old && r.old !== img.key) b.after(dropFiles(b, [r.old]), "收舊縮圖");
  return true;
}
/** 抓一批。YouTube 失敗一次，這一輪就不再抓 YouTube（被擋的時候整批都會失敗，繼續抓只是浪費時數）。 */
export async function takeStills(j: Job, list: Row[], max: number): Promise<string> {
  const shooter = new Shooter(j);
  let [ok, bad, ytDown] = [0, 0, false];
  try {
    for (const r of list) {
      if (ok + bad >= max || j.left() < 60_000) break;
      const from = fromRow(r);
      const src = stillSrc(from);
      if (!src || sameStill(src, r.still_src)) {
        await run(j.db, "UPDATE lessons SET still_due = NULL WHERE id = ?", r.id);
        continue;
      }
      if (ytDown && r.type === "youtube") continue;
      await j.guard();
      try {
        const picked = r.thumb_sec === null ? null : await candAt(j, r.id, r.thumb_sec); // AI 挑過的五張之一：現成的，不用再抓
        const bytes = picked ?? (await camera.shoot(j.env, from, stillSec(from)!, shooter));
        if (!bytes) throw new Error("沒有拿到畫面");
        if (await putStill(j, { id: r.id, src, old: r.still_key }, bytes)) ok++;
      } catch (e) {
        if (e instanceof NoBrowser) {
          ytDown = true; // 免費時數快用完了：不算失敗，留著下次再抓
          continue;
        }
        bad++;
        if (r.type === "youtube") ytDown = true;
        const tries = r.still_tries + 1;
        const wait = tries >= MAX_TRIES ? null : WAIT_MIN[r.thumb_sec === null ? "auto" : "picked"][tries - 1]!;
        const due = wait === null ? null : iso(Date.now() + wait * 60_000);
        await run(j.db, "UPDATE lessons SET still_due = ?, still_tries = ? WHERE id = ?", due, tries, r.id);
        // 每 10 分鐘才輪一次，等不到 1、3 分鐘：自己排下一次。
        if (r.thumb_sec !== null && wait) await enqueue(j, { kind: "media.still", key: `still:${r.id}:${tries}`, payload: { id: r.id }, delay: wait * 60 });
        console.error("抓固定縮圖失敗：", r.id, e instanceof Error ? e.message : e);
      }
    }
  } finally {
    await shooter.close();
    if (ok) await write(j.db, [bump(j.db, "catalog")]); // 一批只換一次目錄，不要每張都讓全站重讀
  }
  return `抓到 ${ok} 張、失敗 ${bad} 張`;
}
/** 每 10 分鐘：到時間該抓的，一輪最多 20 張。人指定的那一格先抓。 */
export async function dueStills(j: Job): Promise<{ note: string }> {
  const list = await rows<Row>(j.db, `${SQL} WHERE l.still_due <= ? ORDER BY l.still_due LIMIT 60`, j.now);
  if (!list.length) return { note: "沒有要抓的" };
  list.sort((a, b) => Number(b.thumb_sec !== null) - Number(a.thumb_sec !== null));
  return { note: await takeStills(j, list, 20) };
}
/** 剛存好的那一筆馬上抓。 */
export async function oneStill(j: Job, p: { id: string }): Promise<JobOut> {
  return { note: await takeStills(j, await rows<Row>(j.db, `${SQL} WHERE l.id = ? AND l.still_due IS NOT NULL`, p.id), 1) };
}
/** 編輯畫面：指定的那一格抓好了沒（GET /studio/lessons/:id/still）。 */
export async function stillNow(c: Base, id: string): Promise<LessonStill> {
  const r = (await rows<Row & { still_due: string | null }>(c.db, SQL.replace("l.still_tries", "l.still_tries, l.still_due") + " WHERE l.id = ?", id))[0];
  const src = r ? stillSrc(fromRow(r)) : null;
  if (!r || !src || r.thumb_sec === null) return { state: "none", tries: 0 };
  if (sameStill(src, r.still_src)) return { state: "done", tries: 0 };
  return { state: r.still_due ? "wait" : "fail", tries: r.still_tries };
}
/** 存教材時用：影片、起訖、秒數有改就排一次；沒改不動。放進同一個 batch。 */
export function stillStmt(b: Base, id: string, before: StillFrom | null, after: StillFrom | null, hasStill: string | null): Stmt | null {
  const want = after && stillSrc(after);
  if (!want) return before && stillSrc(before) ? st(b.db, "UPDATE lessons SET still_key = NULL, still_src = NULL, still_due = NULL, still_tries = 0 WHERE id = ?", id) : null;
  return sameStill(want, hasStill) ? null : st(b.db, "UPDATE lessons SET still_due = ?, still_tries = 0 WHERE id = ?", b.now, id);
}
