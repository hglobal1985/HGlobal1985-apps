/**
 * 短影音分享出去時，LINE、Facebook 卡片上的圖：正在看的那一格畫面（杜杜龍 2026-12-22）。
 * ・按下分享的當下就先在背後抓；同一支、同一個開始秒數只抓一次，之後大家共用。影片換掉才重抓。
 * ・LINE 來拿圖時還在抓就等一下，最多九秒（實測它等十二秒就放棄）；等不到、抓不到就給教材本來的封面，不會沒有圖。
 * ・YouTube 要用伺服器端的瀏覽器抓，有時整頁卡住：六秒沒好就再開一個一起抓，最多三個，先好的算數。一天最多抓 300 張。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, run } from "../../kernel/db.ts";
import { redirect } from "../../kernel/http.ts";
import { spendStop } from "../../kernel/spend.ts";
import { isListed } from "../../shared.ts";
import type { Lesson } from "../catalog/types.ts";
import { muxShot } from "../media/mux.ts";
import { Shooter } from "../media/shots.ts";
import { lessonCard } from "../share/cards.ts";
import { checkAt, dayClip, readAt } from "./pass.ts";
import { isReel } from "./pool.ts";

const DAY_MAX = 300;
const FAIL_MS = 120_000;
const WORK_MS = 60_000;
export const patience = { line: 9_000, second: 6_000, look: 500 };

/** 先跑一個；太久沒結果或失敗就再跑一個，誰先成功用誰的。全部失敗才算失敗。 */
export async function hedge<T>(jobs: (() => Promise<T>)[], gapMs: number): Promise<T> {
  const going: Promise<T>[] = [];
  const failed = new Set<Promise<T>>();
  let last: unknown;
  for (const job of jobs) {
    const p = job();
    p.catch((e) => (failed.add(p), (last = e)));
    going.push(p);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((ok) => (timer = setTimeout(() => ok("late"), gapMs)));
    const live = going.filter((x) => !failed.has(x));
    const got = await Promise.race([Promise.any(live).then((v) => ({ v }), () => "bad" as const), late]);
    clearTimeout(timer);
    if (typeof got === "object") return got.v;
  }
  return Promise.any(going).catch(() => Promise.reject(last));
}
/** 測試換成假的。 */
export const lens = {
  shoot: async (b: Base, m: NonNullable<Lesson["media"]>, sec: number): Promise<Uint8Array | null> => {
    if (m.type === "mux") return muxShot(b.env, m.ref, sec, 1200);
    const open: Shooter[] = [];
    const one = async () => {
      const s = new Shooter(b);
      open.push(s);
      const bytes = (await s.youtube(m.ref, { at: sec }))[0]?.bytes;
      if (!bytes) throw new Error("沒有拿到畫面");
      return bytes;
    };
    try {
      return await hedge([one, one, one], patience.second);
    } finally {
      await Promise.all(open.map((s) => s.close()));
    }
  },
};

type Row = { sec: number; src: string; state: string; image_key: string | null; at: number };
const rowOf = (c: Ctx, id: string, start: number) => row<Row>(c.db, "SELECT sec, src, state, image_key, at FROM reel_frames WHERE lesson_id = ? AND start = ?", id, start);
/** 這一段有圖就回圖的位置；沒有就抓（同時好幾個人要同一張，只有搶到的那一個去抓）。 */
export async function takeFrame(c: Ctx, l: Lesson, start: number, sec: number | null, len: number): Promise<string | null> {
  const m = l.media!;
  if (m.type === "gj") return null; // 乾淨世界的影片用它自己的封面
  const src = `${m.type}:${m.ref}`;
  const now = Date.now();
  const old = await rowOf(c, l.id, start);
  if (old?.src === src) {
    if (old.state === "ok" && old.image_key) return old.image_key;
    if (now - old.at < (old.state === "fail" ? FAIL_MS : WORK_MS)) return null;
  }
  if (m.type === "youtube" && ((await row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM reel_frames WHERE at > ? AND src LIKE 'youtube:%'", now - 86_400_000))?.n ?? 0) >= DAY_MAX) return null;
  if (m.type === "youtube" && (await spendStop(c, "browser"))) return null;
  const at = sec !== null && sec >= start && sec <= start + len + 1 ? sec : start + len / 2;
  const mine = old
    ? await run(c.db, "UPDATE reel_frames SET sec = ?, src = ?, state = 'work', at = ? WHERE lesson_id = ? AND start = ? AND at = ? AND state = ?", at, src, now, l.id, start, old.at, old.state)
    : await run(c.db, "INSERT OR IGNORE INTO reel_frames (lesson_id, start, sec, src, state, at) VALUES (?, ?, ?, ?, 'work', ?)", l.id, start, at, src, now);
  if (!mine) return null;
  try {
    const bytes = await lens.shoot(c, m, at);
    if (!bytes) throw new Error("沒有拿到畫面");
    const key = `reel/frame/${l.id}-${start}-${now.toString(36)}.jpg`;
    await c.env.MEDIA.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
    await run(c.db, "UPDATE reel_frames SET state = 'ok', image_key = ? WHERE lesson_id = ? AND start = ?", key, l.id, start);
    return key;
  } catch (e) {
    console.error("短影音的分享圖抓不到：", l.id, start, e instanceof Error ? e.message : e);
    await run(c.db, "UPDATE reel_frames SET state = 'fail', at = ? WHERE lesson_id = ? AND start = ?", Date.now(), l.id, start);
    return null;
  }
}

async function wanted(c: Ctx, id: string, at: string | null): Promise<{ l: Lesson; start: number; len: number } | null> {
  const l = (await c.catalog()).lessons.get(id);
  if (!l || !isReel(l) || !isListed(l.course)) return null;
  const len = (await c.settings("reels")).clipSec;
  const ok = await checkAt(c, l, at, len);
  return { l, len, start: ok.ok ? ok.start : dayClip(l, len, c.ms).start };
}
/** 按下分享時先抓起來，等 LINE 來拿的時候就已經好了。sec＝正在看的那一秒。 */
export async function prepareFrame(c: Ctx): Promise<{ ok: true }> {
  const { id, at, sec } = await c.body<{ id?: string; at?: string; sec?: number }>();
  const x = readAt(at) ? await wanted(c, id ?? "", at!) : null;
  if (x) c.after(takeFrame(c, x.l, x.start, typeof sec === "number" && sec >= 0 ? sec : null, x.len), "短影音的分享圖");
  return { ok: true };
}
/** 預覽卡上的圖（JPG）。 */
export async function frameImage(c: Ctx): Promise<Response> {
  const x = await wanted(c, c.q("id") ?? "", c.q("at"));
  if (!x) return new Response(null, { status: 404 });
  const key = await waitFrame(c, x.l, x.start, x.len);
  const file = key ? await c.env.MEDIA.get(key) : null;
  if (file) return new Response(file.body as unknown as ReadableStream, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=604800" } });
  const cover = (await lessonCard(c, x.l)).image;
  return cover ? redirect(new URL(cover, c.url.origin).href, 302) : new Response(null, { status: 404 });
}
async function waitFrame(c: Ctx, l: Lesson, start: number, len: number): Promise<string | null> {
  const end = Date.now() + patience.line;
  const job = takeFrame(c, l, start, null, len);
  c.after(job, "短影音的分享圖"); // 等不到也讓它抓完，下一個人就有
  const late = new Promise<null>((ok) => setTimeout(() => ok(null), patience.line));
  let key = await Promise.race([job, late]);
  while (!key && Date.now() < end) {
    const r = await rowOf(c, l.id, start);
    if (r?.state === "ok") key = r.image_key;
    if (key || r?.state !== "work") break;
    await new Promise((ok) => setTimeout(ok, patience.look));
  }
  return key;
}
