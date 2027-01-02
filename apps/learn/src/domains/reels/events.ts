/**
 * 行為紀錄：滑到、幾秒開始播、看了幾秒、按看完整版、按讚。舞台每十秒或離開時送一次。
 * 會員另外記「這一支看過沒有、看多久」（推薦用，每人每支一列）；成效只加總，不記是誰。
 */
import { REEL_NUMS, START_NUMS, STAGE_EVENTS, type ReelNums, type StageEvent, type StartNums, type StatWho, addNums, addStart, isSuper, platOf, playedNums, shownNums, startNums, twDay, zeroNums, zeroStart } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, run, st, write } from "../../kernel/db.ts";
import type { Cron } from "../../kernel/cron.ts";
import { clipsOf } from "./clips.ts";
import { filmReel, filmsOf } from "./films.ts";
import { dayClip } from "./pass.ts";
import { isReel } from "./pool.ts";
import { saveSmooth, trimSmooth } from "./smooth.ts";

/** 一支在這一包裡的加總。 */
type One = { reel: string; count: { kind: "play" | "clip" | "file"; id: string }; course: string | null; len: number; n: ReelNums; best: number; first: StartNums; next: StartNums };

export async function takeEvents(c: Ctx): Promise<{ ok: true }> {
  const body = await c.body<{ events?: unknown; v?: unknown; pad?: unknown }>();
  const list = clean(body.events);
  // 剛好查不到是誰（會員中心沒回答）就不算，不要記成訪客。（用別人的身分看時，地基會擋下所有的寫入。）
  if (!list.length || c.unknown) return { ok: true };
  const all = await sum(c, list);
  if (all.length) c.after(Promise.all([save(c, all), saveSmooth(c, list, body.v, body.pad === true)]), "短影音的行為紀錄");
  return { ok: true };
}
function clean(v: unknown): StageEvent[] {
  return (Array.isArray(v) ? v : []).slice(0, 100).filter((e: Partial<StageEvent> | null): e is StageEvent => typeof e?.reel === "string" && e.reel.length <= 80 && STAGE_EVENTS.includes(e.kind!) && typeof e.sec === "number" && e.sec >= 0 && e.sec <= 7200);
}
async function sum(c: Ctx, list: StageEvent[]): Promise<One[]> {
  const [cat, clips, s, films] = await Promise.all([c.catalog(), clipsOf(c), c.settings("reels"), list.some((e) => e.reel.startsWith("file:")) ? filmsOf(c) : null]);
  const by = new Map<string, One | null>();
  /** 編號後面的 ~2 是「第二輪」；不是真的有的影片不收。 */
  const oneOf = (reel: string): One | null => {
    const id = reel.split("~")[0]!;
    if (by.has(id)) return by.get(id)!;
    const clip = id.startsWith("clip:") ? clips.find((x) => `clip:${x.id}` === id) : undefined;
    const film = films?.list.find((x) => filmReel(x.id) === id);
    const l = clip ? undefined : cat.lessons.get(id);
    const base = { reel: id, n: zeroNums(), best: 0, first: zeroStart(), next: zeroStart() };
    const part = l && isReel(l) && l.course.status === "published" ? dayClip(l, s.clipSec, c.ms) : null;
    const one = film ? { ...base, count: { kind: "file" as const, id: film.id }, course: null, len: Math.max(1, film.sec) } : clip ? { ...base, count: { kind: "clip" as const, id: clip.id }, course: null, len: Math.max(1, clip.seconds) } : part ? { ...base, count: { kind: "play" as const, id: l!.play }, course: l!.course.id, len: Math.max(1, part.end - part.start) } : null;
    by.set(id, one);
    return one;
  };
  for (const e of list) {
    const x = oneOf(e.reel);
    if (!x) continue;
    if (e.kind === "show") addNums(x.n, shownNums(e.sec));
    else if (e.kind === "leave") (addNums(x.n, playedNums(e.sec, x.len)), (x.best = Math.max(x.best, e.sec)));
    else if (e.kind === "open") x.n.opens++;
    else if (e.kind === "view") x.n.views++;
    else if (e.kind === "like") x.n.likes++;
    else if (e.kind === "unlike") x.n.likes--;
    else if (e.kind === "start" || e.kind === "fail") addStart(e.first ? x.first : x.next, startNums(e.kind === "start" ? Math.max(0, Number(e.ms) || 0) / 1000 : null));
  }
  return [...by.values()].filter((x): x is One => !!x);
}

async function save(c: Ctx, all: One[]): Promise<void> {
  const day = twDay(c.ms);
  const who: StatWho = !c.viewer ? "guest" : isSuper(c.viewer) ? "super" : c.viewer.kind;
  const plat = platOf(c.req.headers.get("user-agent") ?? "");
  const starts = all.flatMap((x) => ([[1, x.first], [0, x.next]] as const).filter(([, n]) => n.n + n.fails > 0).map(([first, n]) => ({ reel: x.reel, first, ...n })));
  const shows = all.reduce((n, x) => n + x.n.shows, 0);
  const seen = all.filter((x) => x.n.shows || x.n.views || x.n.opens || x.best);
  const views = all.filter((x) => x.n.views > 0);
  await Promise.all([
    write(c.events, [
      upsert(c, "reel_days", ["day", "reel", "who"], REEL_NUMS, all.filter((x) => REEL_NUMS.some((k) => x.n[k])).map((x) => ({ day, reel: x.reel, who, ...x.n }))),
      upsert(c, "reel_starts", ["day", "reel", "plat", "first"], START_NUMS, starts.map((x) => ({ day, plat, ...x }))),
      upsert(c, "reel_hours", ["day", "hour", "who"], ["shows"], shows ? [{ day, hour: new Date(c.ms + 8 * 3600_000).getUTCHours(), who, shows }] : []),
      c.viewer && seen.length > 0 && st(
        c.events,
        `INSERT INTO reel_me (member_id, reel, n, views, sec, opened, at)
         SELECT ?1, json_extract(j.value, '$.reel'), json_extract(j.value, '$.n'), json_extract(j.value, '$.views'), json_extract(j.value, '$.sec'), json_extract(j.value, '$.opened'), ?2 FROM json_each(?3) j WHERE true
         ON CONFLICT(member_id, reel) DO UPDATE SET n = n + excluded.n, views = views + excluded.views, sec = MAX(sec, excluded.sec), opened = opened + excluded.opened, at = excluded.at`,
        c.viewer.id, c.now, JSON.stringify(seen.map((x) => ({ reel: x.reel, n: x.n.shows, views: x.n.views, sec: Math.round(x.best * 10) / 10, opened: x.n.opens }))),
      ),
    ]),
    // 播滿 3 秒算一次觀看：這支影片和這門課的點閱一起加。
    views.length > 0 && run(
      c.db,
      `INSERT INTO counts (kind, target_id, views) SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), SUM(json_extract(j.value, '$[2]')) FROM json_each(?) j WHERE true GROUP BY 1, 2
       ON CONFLICT(kind, target_id) DO UPDATE SET views = views + excluded.views`,
      JSON.stringify(views.flatMap((x) => [[x.count.kind, x.count.id, x.n.views], ...(x.course ? [["course", x.course, x.n.views]] : [])])),
    ),
  ]);
}
/** 一次把好幾列加進總數：沒有這一列就新增，有就累加。 */
function upsert(c: Ctx, table: string, keys: readonly string[], nums: readonly string[], list: Record<string, unknown>[]): Stmt | null {
  if (!list.length) return null;
  const cols = [...keys, ...nums];
  return st(
    c.events,
    `INSERT INTO ${table} (${cols.join(", ")}) SELECT ${cols.map((k) => `json_extract(j.value, '$.${k}')`).join(", ")} FROM json_each(?) j WHERE true
     ON CONFLICT(${keys.join(", ")}) DO UPDATE SET ${nums.map((k) => `${k} = ${k} + excluded.${k}`).join(", ")}`,
    JSON.stringify(list),
  );
}

/** 每天清一次：半年沒再看到的紀錄、過期的猜錯次數。成效的加總永久留著。 */
export const cleanReels: Cron = {
  name: "reels-clean", label: "短影音：清掉半年前看過的紀錄", every: "daily@04:20",
  run: async (j) => {
    const old = new Date(j.ms - 180 * 86_400_000).toISOString();
    await trimSmooth(j);
    const n = await run(j.events, "DELETE FROM reel_me WHERE (member_id, reel) IN (SELECT member_id, reel FROM reel_me WHERE at < ? LIMIT 5000)", old);
    await run(j.events, "DELETE FROM reel_tries WHERE at < ? AND until < ?", j.ms - 86_400_000, j.ms);
    return { note: n ? `清掉 ${n} 筆` : "沒有要清的" };
  },
};
