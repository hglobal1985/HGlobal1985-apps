/**
 * 三款取 YouTube 聲音的服務，現在哪幾款能用。每一款都停在免費額度以內（後台設的次數），用完就休息到恢復那一刻，不空打。
 * RapidAPI 的兩款每次回應都會說「還剩幾次、幾秒後重新算」，剩 0 就馬上休息，不必等到被拒絕。
 */
import { type SettingValue, YT_WAYS, type YtWay, type YtWayState, iso, twDay, whenText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run } from "../../kernel/db.ts";

export const WAYS = Object.keys(YT_WAYS) as YtWay[];
type WayRow = { way: YtWay; rest_until: string; why: string; bad: number; since: string };
const DAY = 86_400_000;
/** 要人處理才會好，不是等一下就恢復。 */
export const NO_KEY = "金鑰無效，或還沒訂閱這款服務";
const FULL = "免費的次數用完了";
const DAY_FULL = "今天的次數用完了";
/** 台灣時間的今天零點、這個月一號、下個月一號。 */
const dayStart = (ms: number): number => Date.parse(`${twDay(ms)}T00:00:00+08:00`);
const monthStart = (ms: number): number => Date.parse(`${twDay(ms).slice(0, 7)}-01T00:00:00+08:00`);
const nextMonth = (ms: number): number => monthStart(monthStart(ms) + 32 * DAY);

/** 設定的上限：一天幾次、一個月幾次；0＝不限。 */
const caps = (r: SettingValue<"ytAudio">, way: YtWay): [day: number, month: number] => (way === "catcher" ? [r.catcherDay, 0] : way === "mp36" ? [0, r.mp36Month] : [r.gapiDay, r.gapiMonth]);
/** 這個月的次數從什麼時候開始算：對方說過「從什麼時候重新算」就照它的，沒有就照台灣的每月一號。 */
function monthFrom(since: string | undefined, ms: number): number {
  const at = Date.parse(since ?? "");
  return at <= ms && ms - at < 31 * DAY ? at : monthStart(ms);
}
/** 每一款的狀態；restUntil 空白而且沒有缺東西＝可以用。 */
export async function waysNow(b: Base): Promise<YtWayState[]> {
  const ms = Date.now();
  const [rules, states] = await Promise.all([b.settings("ytAudio"), rows<WayRow>(b.db, "SELECT way, rest_until, why, bad, since FROM yt_ways")]);
  const by = new Map(states.map((r) => [r.way, r]));
  const today = iso(dayStart(ms));
  return Promise.all(
    WAYS.map(async (way): Promise<YtWayState> => {
      const [n] = await rows<{ day: number; month: number }>(
        b.db, "SELECT COALESCE(SUM(CASE WHEN at >= ?3 THEN calls END), 0) AS day, COALESCE(SUM(CASE WHEN at >= ?2 THEN calls END), 0) AS month FROM yt_audio_log WHERE way = ?1 AND at >= MIN(?2, ?3)",
        way, iso(monthFrom(by.get(way)?.since, ms)), today);
      const [state, [dayCap, monthCap]] = [by.get(way), caps(rules, way)];
      const used = n ?? { day: 0, month: 0 };
      let [restUntil, why] = state && Date.parse(state.rest_until) > ms ? [state.rest_until, state.why] : ["", ""];
      if (!restUntil && monthCap && used.month >= monthCap) [restUntil, why] = [iso(nextMonth(ms)), FULL];
      else if (!restUntil && dayCap && used.day >= dayCap) [restUntil, why] = [iso(dayStart(ms) + DAY), DAY_FULL];
      const missing = (way === "catcher" ? b.env.CATCHER_API_KEY : b.env.RAPIDAPI_KEY) ? "" : "還沒設定金鑰";
      return { way, on: !rules.only || rules.only === way, today: used.day, dayCap, month: used.month, monthCap, restUntil, why, missing };
    }),
  );
}
/** 記了一筆卻沒有下文：拿到一半程式被關掉。 */
export const CUT = "拿到一半斷掉了";
/**
 * 去拿以前先記一筆「用掉一次」，做完再改成真正用掉的：兩邊同時在拿、拿到一半斷線，都不會多用。
 * 今天或這個月的次數到了就記不進去，回 null。
 */
export async function book(b: Base, way: YtWay, video: string): Promise<number | null> {
  const ms = Date.now();
  const [rules, state] = await Promise.all([b.settings("ytAudio"), row<{ since: string }>(b.db, "SELECT since FROM yt_ways WHERE way = ?", way)]);
  const [day, month] = caps(rules, way);
  const used = "(SELECT COALESCE(SUM(calls), 0) FROM yt_audio_log WHERE way = ?2 AND at >=";
  const got = await row<{ id: number }>(
    b.db, `INSERT INTO yt_audio_log (video, way, ok, note, calls, at) SELECT ?1, ?2, 0, '${CUT}', 1, ?3 WHERE (?4 = 0 OR ${used} ?5) < ?4) AND (?6 = 0 OR ${used} ?7) < ?6) RETURNING id`,
    video, way, iso(ms), day, iso(dayStart(ms)), month, iso(monthFrom(state?.since, ms)));
  return got?.id ?? null;
}
/** 一款一天大約可以用幾次（日、月上限取小的）；不限是 Infinity。 */
export const dayPace = (w: Pick<YtWayState, "dayCap" | "monthCap">): number => Math.min(w.dayCap || Infinity, w.monthCap ? w.monthCap / 30 : Infinity);
/** 一款今天還能用幾次；正在休息的是 0。 */
export const leftNow = (w: YtWayState): number => (w.restUntil ? 0 : Math.max(0, Math.min(w.dayCap ? w.dayCap - w.today : Infinity, w.monthCap ? w.monthCap - w.month : Infinity)));

/** 這次會去試的，照順序。 */
export const usable = (all: readonly YtWayState[]): YtWayState[] => all.filter((x) => x.on && !x.missing);
/** 能用的全部都在休息：最早什麼時候恢復；還有一款能用回 null。 */
export function resting(all: readonly YtWayState[]): { until: number; why: string } | null {
  const list = usable(all);
  if (!list.length) return { until: Date.now() + 6 * 3600_000, why: "取得 YouTube 聲音的服務還沒設定金鑰" };
  if (list.some((x) => !x.restUntil)) return null;
  const first = [...list].sort((a, b) => a.restUntil.localeCompare(b.restUntil))[0]!;
  const why = first.why || FULL;
  const said = list.length > 1 ? `每一款取得聲音的服務都在休息（${why}）` : why === FULL || why === DAY_FULL ? why : `取得聲音的服務在休息（${why}）`;
  return { until: Date.parse(first.restUntil), why: `${said}，${whenText(first.restUntil)} 以後自動接著拿` };
}

/** 休息到什麼時候；renew＝到那時候額度重新算。 */
export const rest = (b: Base, way: YtWay, sec: number, why: string, renew = false): Promise<number> => {
  const until = iso(Date.now() + Math.min(sec, 32 * 86_400) * 1000);
  return run(
    b.db, "INSERT INTO yt_ways (way, rest_until, why, since) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(way) DO UPDATE SET rest_until = ?2, why = ?3, since = CASE WHEN ?4 <> '' THEN ?4 ELSE since END",
    way, until, why, renew ? until : "");
};
/** 又成功了：連續失敗的次數歸零，休息也不用了。 */
export const wayOk = (b: Base, way: YtWay): Promise<number> => run(b.db, "INSERT INTO yt_ways (way) VALUES (?1) ON CONFLICT(way) DO UPDATE SET bad = 0, rest_until = '', why = ''", way);
/** 對方的服務有問題：連續三次就休息一小時，不要每支影片都去撞。 */
export async function wayBad(b: Base, way: YtWay): Promise<void> {
  const [r] = await rows<{ bad: number }>(b.db, "INSERT INTO yt_ways (way, bad) VALUES (?1, 1) ON CONFLICT(way) DO UPDATE SET bad = bad + 1 RETURNING bad", way);
  if ((r?.bad ?? 0) < 3) return;
  await run(b.db, "UPDATE yt_ways SET bad = 0 WHERE way = ?", way);
  await rest(b, way, 3600, "對方的服務連續三次有問題");
}
/** YouTube 擋住捕手的連線：第一次休 10 分鐘，連著被擋每次加倍、最多一小時（一直敲只會更慢解除）。兩支同時被擋只算一次。 */
export async function wayBlocked(b: Base, way: YtWay): Promise<void> {
  const [r] = await rows<{ bad: number }>(
    b.db, "INSERT INTO yt_ways (way, bad) VALUES (?1, 1) ON CONFLICT(way) DO UPDATE SET bad = CASE WHEN rest_until > ?2 THEN MAX(1, bad) ELSE bad + 1 END RETURNING bad", way, iso(Date.now()));
  await rest(b, way, Math.min(60, 10 * 2 ** ((r?.bad ?? 1) - 1)) * 60, "YouTube 暫時擋住了它的連線");
}
/** 看回應的標頭：剩 0 次就休息到重新算的那一刻；被拒絕又沒說什麼時候恢復，先休息一小時。 */
export async function noteLimits(b: Base, way: YtWay, res: Response): Promise<void> {
  let wait = 0;
  res.headers.forEach((v, k) => {
    const m = /^x-ratelimit-(.+)-remaining$/i.exec(k);
    if (!m || !/^-?\d+$/.test(v.trim()) || Number(v) > 0) return;
    wait = Math.max(wait, Number(res.headers.get(`x-ratelimit-${m[1]}-reset`) ?? 0) || 0);
  });
  if (!wait && res.status === 429) wait = 3600;
  if (wait) await rest(b, way, wait, FULL, wait > 3600);
}
/** 要告訴杜杜龍的：哪一款金鑰失效，或能用的全部休息、而且不是等一下就好。次數用完是正常的（到時間自己接著做），不列。 */
export function trouble(all: readonly YtWayState[]): { k: string; label: string }[] {
  const list = all.filter((x) => x.on);
  const keys = list.filter((x) => x.restUntil && x.why === NO_KEY).map((x) => ({ k: `key:${x.way}`, label: `${YT_WAYS[x.way]}：${x.why}` }));
  if (keys.length) return keys;
  const r = resting(all);
  const broken = usable(all).filter((x) => x.why !== FULL && x.why !== DAY_FULL);
  return r && broken.length && r.until - Date.now() > 45 * 60_000 ? [{ k: "rest", label: r.why }] : [];
}
