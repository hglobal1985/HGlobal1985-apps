/**
 * 人指定的那一格畫面：編輯的人一選好就先抓，不用等發布（以前發布後四十秒才換，會以為沒有同步；杜杜龍 2027-01-01）。
 * 同一支影片的同一秒只抓一次、只存一張；發布時已經抓好的直接用（applyFrames），還在抓的抓好就自己換上去。
 * 自動挑的那一格（AI、開始後 20 秒）不走這裡，在 stills.ts。
 */
import { type FrameAnswer, iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { enqueue, type Job, type JobOut } from "../../kernel/jobs.ts";
import { bump } from "../../kernel/versions.ts";
import { pubUrl } from "./keys.ts";
import { muxShot } from "./mux.ts";
import { candAt } from "./pick.ts";
import { NoBrowser, Shooter } from "./shots.ts";
import { dropFiles, saveImage } from "./store.ts";

/** 他正在等：失敗了半分鐘、2、10、60 分鐘後再試；第五次還不行就停，告訴他原因。 */
const WAIT_SEC = [30, 120, 600, 3600] as const;
export const FRAME_TRIES = WAIT_SEC.length + 1;
/** 抓不到的那一格，又發布一次時隔這麼久才重抓；排隊中的這麼久沒有動靜（做到一半被關掉），當作沒排過。 */
const [AGAIN_MS, LOST_MS] = [10 * 60_000, 2 * 3_600_000];

export type FrameRow = { media_id: string; sec: number; state: "wait" | "done" | "fail"; file_key: string | null; tries: number; note: string; at: string };
const SQL = "SELECT media_id, sec, state, file_key, tries, note, at FROM frames";
const frameOf = (b: Base, media: string, sec: number): Promise<FrameRow | null> => row<FrameRow>(b.db, `${SQL} WHERE media_id = ? AND sec = ?`, media, sec);

/** 測試換成假的。exact＝影片沒有那麼長就算失敗，不可以拿別的畫面充數。 */
export const camera = {
  shoot: async (env: Env, x: { type: string; ref: string }, sec: number, exact: boolean, shooter: Shooter): Promise<Uint8Array | null> => (x.type === "mux" ? muxShot(env, x.ref, sec, 1280) : ((await shooter.youtube(x.ref, { at: sec, exact }))[0]?.bytes ?? null)),
};

/** 這一格有圖了：存起來、記著。 */
async function keep(b: Base, media: string, sec: number, bytes: Uint8Array): Promise<FrameRow> {
  const { key } = await saveImage(b, bytes.slice().buffer as ArrayBuffer, { folder: "lesson", id: media, kind: "cover" });
  const at = iso(Date.now());
  await run(b.db, "INSERT INTO frames (media_id, sec, state, file_key, at) VALUES (?1, ?2, 'done', ?3, ?4) ON CONFLICT(media_id, sec) DO UPDATE SET state = 'done', file_key = excluded.file_key, note = '', at = excluded.at", media, sec, key, at);
  return { media_id: media, sec, state: "done", file_key: key, tries: 0, note: "", at };
}
/** 要這一格：抓好的直接給，正在抓的說正在抓，沒抓過的排進去。after＝抓不到的過了多久可以重來（他自己重新選的是 0，只是看到的不重來）。 */
export async function askFrame(b: Base, media: string, sec: number, after = Infinity): Promise<FrameRow> {
  const had = await frameOf(b, media, sec);
  if (had && (had.state === "done" || b.ms - Date.parse(had.at) < (had.state === "wait" ? LOST_MS : after))) return had;
  const ready = await candAt(b, media, sec);
  if (ready) return keep(b, media, sec, ready);
  const now: FrameRow = { media_id: media, sec, state: "wait", file_key: null, tries: 0, note: "", at: b.now };
  await run(b.db, "INSERT INTO frames (media_id, sec, at) VALUES (?1, ?2, ?3) ON CONFLICT(media_id, sec) DO UPDATE SET state = 'wait', tries = 0, note = '', at = excluded.at", media, sec, b.now);
  await enqueue(b, { kind: "media.frame", key: `frame:${media}@${sec}`, payload: { media, sec } });
  return now;
}
export const answerOf = (f: FrameRow): FrameAnswer => ({ state: f.state, tries: f.tries, ...(f.file_key ? { pic: pubUrl(f.file_key) } : {}), ...(f.state === "fail" && f.note ? { why: f.note } : {}) });

type Want = { id: string; media_id: string; sec: number; type: string; ref: string; old: string | null };
const WANT = "SELECT l.id, l.media_id, l.thumb_sec sec, m.type, m.ref, l.still_key old FROM lessons l JOIN media m ON m.id = l.media_id WHERE l.thumb_sec IS NOT NULL AND l.still_due IS NOT NULL";
/** 把抓好的那一格換到教材上（還在等這一格的才換，中間又改過的不動）；換完要自己 bump("catalog")。 */
async function putFrame(b: Base, list: readonly Want[], key: string): Promise<number> {
  if (!list.length) return 0;
  const done = await write(b.db, list.map((l) => st(b.db, "UPDATE lessons SET still_key = ?1, still_src = ?2, still_due = NULL, still_tries = 0, art_ver = art_ver + 1 WHERE id = ?3 AND media_id = ?4 AND thumb_sec = ?5", key, `${l.type}:${l.ref}@${l.sec}`, l.id, l.media_id, l.sec)));
  const old = list.map((l) => l.old).filter((k) => k && k !== key);
  if (old.length) b.after(dropFiles(b, old), "收舊縮圖");
  return done.reduce((a, n) => a + n, 0);
}
/** 剛發布的這幾筆（不給＝全部在等的）：那一格抓好了就馬上換上去，還沒有的排進去，抓不到的記下來。回換好幾張。 */
export async function applyFrames(b: Base, ids?: readonly string[], max = 60): Promise<number> {
  const want = await rows<Want>(b.db, `${WANT}${ids ? " AND l.id IN (SELECT value FROM json_each(?1))" : ""} ORDER BY l.still_due LIMIT ${max}`, ...(ids ? [JSON.stringify(ids)] : []));
  let ok = 0;
  for (const l of want) {
    const f = await askFrame(b, l.media_id, l.sec, AGAIN_MS);
    if (f.state === "done" && f.file_key) ok += await putFrame(b, [l], f.file_key);
    else if (f.state === "fail") await giveUp(b, [l]);
  }
  return ok;
}
/** 試完五次還是抓不到：列在後台「抓不到畫面的影片」，不再等。 */
const giveUp = (b: Base, list: readonly Want[]): Promise<unknown> => run(b.db, "UPDATE lessons SET still_due = NULL, still_tries = ? WHERE id IN (SELECT value FROM json_each(?))", FRAME_TRIES, JSON.stringify(list.map((l) => l.id)));

/** 抓一格。抓好、抓不到都會告訴正在等它的教材，然後換一次目錄，開著的課程頁下一次更新就看得到。 */
export async function shootFrame(j: Job, p: { media: string; sec: number }): Promise<JobOut> {
  const [f, m] = await Promise.all([frameOf(j, p.media, p.sec), row<{ type: string; ref: string }>(j.db, "SELECT type, ref FROM media WHERE id = ?", p.media)]);
  if (!f || f.state !== "wait" || !m) return { note: "不用抓了" };
  const waiting = () => rows<Want>(j.db, `${WANT} AND l.media_id = ? AND l.thumb_sec = ?`, p.media, p.sec);
  const shooter = new Shooter(j);
  try {
    const bytes = await camera.shoot(j.env, m, p.sec, true, shooter);
    if (!bytes) throw new Error("沒有拿到畫面");
    const { file_key } = await keep(j, p.media, p.sec, bytes);
    const n = await putFrame(j, await waiting(), file_key!);
    if (n) await write(j.db, [bump(j.db, "catalog")]);
    return { note: `抓好了，換上 ${n} 筆` };
  } catch (e) {
    if (e instanceof NoBrowser) return { note: `先等一下：${e.message}`, again: 1800 }; // 免費時數快用完了：不算失敗
    const note = (e instanceof Error ? e.message : String(e)).slice(0, 80);
    const tries = f.tries + 1;
    const wait = WAIT_SEC[tries - 1];
    await run(j.db, "UPDATE frames SET state = ?, tries = ?, note = ?, at = ? WHERE media_id = ? AND sec = ?", wait ? "wait" : "fail", tries, note, iso(Date.now()), p.media, p.sec);
    if (wait) return { note: `第 ${tries} 次沒抓到：${note}`, again: wait };
    const list = await waiting();
    if (list.length) await Promise.all([giveUp(j, list), write(j.db, [bump(j.db, "catalog")])]);
    return { note: `抓不到：${note}` };
  } finally {
    await shooter.close();
  }
}
/** 每天：兩週前的紀錄清掉。圖還有教材在用的不會動，沒人用的進回收桶。 */
export async function sweepFrames(j: Job): Promise<{ note: string }> {
  const old = await rows<{ file_key: string | null }>(j.db, "DELETE FROM frames WHERE at < ? AND state <> 'wait' RETURNING file_key", iso(j.ms - 14 * 86_400_000));
  await dropFiles(j, old.map((x) => x.file_key), "unused");
  return { note: `清掉 ${old.length} 筆` };
}
