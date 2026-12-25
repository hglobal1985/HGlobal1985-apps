/** 示範資料專用（正式站沒有）：全站統計要看的四個月（誰來過、幾點、用什麼、從哪裡、打開了什麼、看了多久）。 */
import { rows, st, write } from "../src/kernel/db.ts";
import type { Env } from "../src/kernel/env.ts";
import type { Base, Deps } from "../src/kernel/base.ts";
import { Job } from "../src/kernel/jobs.ts";
import { rollStats } from "../src/domains/stats/numbers.ts";
import { addDays, twDay } from "../src/shared.ts";
import { FAKE_CARDS } from "../../../packages/member-kit/src/fake.ts";

const DAYS = 120;
/** 每次都一樣的假亂數。 */
function dice(seed: number): () => number {
  let x = seed;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}
const HOURS = [1, 0, 0, 0, 0, 1, 4, 9, 7, 5, 5, 6, 10, 7, 5, 5, 6, 8, 11, 16, 22, 24, 15, 6];
const DEVICES: [string, number, string][] = [["iphone", 0.55, "390x844@3:ios:mobile"], ["android", 0.27, "412x915@2.63:android:mobile"], ["ipad", 0.08, "820x1180@2:ios:tablet"], ["computer", 0.1, "900x1440@2:other:desktop"]];
const SOURCES: [string, number][] = [["line", 0.5], ["icon", 0.22], ["", 0.15], ["google", 0.08], ["facebook", 0.03], ["web", 0.02]];
export async function seedStats(env: Env, exec: Base["exec"], deps: Deps): Promise<void> {
  if ((await rows(env.EVENTS, "SELECT 1 FROM visits LIMIT 1")).length) return;
  const roll = dice(20261225);
  const of = <T>(list: readonly (readonly [T, number, ...unknown[]])[]): T => {
    let x = roll();
    for (const [v, p] of list) if ((x -= p) <= 0) return v;
    return list[0]![0];
  };
  const today = twDay();
  const people = FAKE_CARDS.filter((c) => c.id !== "super").map((c) => c.id);
  const courses = (await rows<{ id: string; series_id: string | null }>(env.DB, "SELECT id, series_id FROM courses WHERE status = 'published' AND trashed_at IS NULL")).slice(0, 40);
  const lessons = (await rows<{ id: string }>(env.DB, "SELECT l.id FROM lessons l JOIN media m ON m.id = l.media_id WHERE m.type IN ('youtube', 'mux') LIMIT 60")).map((r) => r.id);
  const units = (await rows<{ id: string }>(env.DB, "SELECT DISTINCT target_id AS id FROM follows WHERE kind = 'center'")).map((r) => r.id);
  const views: unknown[][] = [];
  const visits: unknown[][] = [];
  const watch: unknown[][] = [];
  const first = new Map<string, string>();
  for (let back = DAYS; back >= 0; back--) {
    const day = addDays(today, -back);
    const week = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()) ? 1.35 : 1;
    const grow = (0.5 + (DAYS - back) / DAYS) * week;
    const who = [...people.filter(() => roll() < 0.32 * grow), ...Array.from({ length: Math.round(6 * grow * (0.6 + roll())) }, () => `g:demo${Math.floor(roll() * 400)}`)];
    for (const w of new Set(who)) {
      const device = of(DEVICES);
      const at = `${day}T${String(4 + Math.floor(roll() * 10)).padStart(2, "0")}:10:00.000Z`;
      if (!w.startsWith("g:") && !first.has(w)) first.set(w, day);
      const put = (page: string, id: string, n: number) => views.push([day, w, page, id, n, at, at, device, 0]);
      const n = 1 + Math.floor(roll() * 3);
      put("open", "", n);
      put(roll() < 0.6 ? "reels" : "home", "", n);
      for (let i = 0; i < 1 + roll() * 3 && courses.length; i++) {
        const c = courses[Math.floor(roll() ** 2 * courses.length)]!;
        put("course", c.id, 1);
        if (c.series_id && roll() < 0.4) put("series", c.series_id, 1);
        if (lessons.length && roll() < 0.6) put("lesson", lessons[Math.floor(roll() ** 2 * lessons.length)]!, 1);
      }
      if (units.length && roll() < 0.25) put("center", units[Math.floor(roll() * units.length)]!, 1);
      for (const [page, p] of [["find", 0.4], ["me", 0.3], ["me/progress", 0.12], ["chat", 0.2], ["album", 0.1], ["files", 0.07]] as const) if (roll() < p) put(page, "", 1);
      for (let i = 0; i < n; i++) visits.push([day, HOURS.map((h, i) => [i, h / 173] as const).reduce<[number, number]>(([got, left], [h, p]) => (left <= 0 ? [got, left] : [h, left - p]), [0, roll()])[0], device, of(SOURCES), roll() < 0.95 ? "TW" : "MY", 0, 1]);
      if (!w.startsWith("g:") && roll() < 0.6) watch.push([day, w, Math.round(300 + roll() * 3600), roll() < 0.5 ? 1 : 2]);
    }
  }
  const put = (db: Env["DB"], sql: string, list: readonly unknown[][], cols: number) => {
    const out = [];
    for (let i = 0; i < list.length; i += 500) out.push(st(db, `${sql} SELECT ${Array.from({ length: cols }, (_, n) => `json_extract(value, '$[${n}]')`).join(", ")} FROM json_each(?)`, JSON.stringify(list.slice(i, i + 500))));
    return out;
  };
  await write(env.EVENTS, [
    ...put(env.EVENTS, "INSERT OR IGNORE INTO views (day, who, page, target_id, n, first_at, last_at, device, self)", views, 9),
    ...put(env.EVENTS, "INSERT OR IGNORE INTO visits (day, hour, device, src, country, self, n)", visits, 7),
    ...put(env.EVENTS, "INSERT OR IGNORE INTO first_days (member_id, day)", [...first], 2),
    st(env.EVENTS, "INSERT OR IGNORE INTO own_devices (fp, net, label, fixed, at) VALUES ('820x1180@2:ios:tablet', 'demo', '家裡的 iPad', 1, ?1), ('390x844@3:ios:mobile', 'demo', '', 0, ?1)", new Date().toISOString()),
  ]);
  // 短影音：每一支愛看的程度不同。
  const [reels, hours, starts]: unknown[][][] = [[], [], []];
  for (let back = 13; back >= 0; back--) {
    const day = addDays(today, -back);
    for (const [i, id] of lessons.entries()) {
      const love = ((i * 37) % 100) / 100;
      for (const [who, much] of [["partner", 5], ["consumer", 3], ["guest", 8], ["super", 2]] as const) {
        const shows = Math.round(much * (0.4 + roll()));
        if (!shows || (i % 9 === 8 && who !== "super")) continue;
        const skips = Math.min(shows, Math.round(shows * (0.65 - 0.55 * love) * (0.7 + roll() * 0.6)));
        const fulls = Math.min(shows - skips, Math.round(shows * 0.45 * love * (0.6 + roll())));
        const s10 = Math.round((shows - skips - fulls) * 0.6);
        reels!.push([day, id, who, shows, skips, s10, Math.round(s10 / 3), fulls, Math.round(fulls * 0.3), shows * (4 + 26 * love), Math.round(fulls * 0.5), Math.round(fulls * 0.25), shows - skips]);
      }
      for (const [plat, slow] of [["iphone", 1.25], ["android", 0.8], ["other", 0.5]] as const)
        for (const first of [0, 1]) {
          const n = first ? 1 : 3;
          const sec = slow * (first ? 1.9 : 1) * (0.5 + roll()) * (i === 3 ? 4 : 1);
          starts!.push([day, id, plat, first, n, n * sec, sec <= 1 ? n : 0, sec > 1 && sec <= 2 ? n : 0, sec > 2 && sec <= 4 ? n : 0, sec > 4 && sec <= 8 ? n : 0, i === 3 && roll() < 0.4 ? 1 : 0]);
        }
    }
    for (const [h, w] of HOURS.entries()) if (w) for (const who of ["partner", "consumer", "guest"]) hours!.push([day, h, who, Math.round(w * (0.5 + roll()))]);
  }
  await write(env.EVENTS, [
    ...put(env.EVENTS, "INSERT OR IGNORE INTO reel_days (day, reel, who, shows, skips, s10, s30, fulls, agains, secs, opens, likes, views)", reels!, 13),
    ...put(env.EVENTS, "INSERT OR IGNORE INTO reel_starts (day, reel, plat, first, n, secs, b1, b2, b4, b8, fails)", starts!, 11),
    ...put(env.EVENTS, "INSERT OR IGNORE INTO reel_hours (day, hour, who, shows)", hours!, 4),
  ]);
  await write(env.WATCH, put(env.WATCH, "INSERT OR IGNORE INTO watch_days (day, member_id, seconds, lessons)", watch, 4));
  await rollStats(new Job(env, exec, deps, "demo", 1, 5));
}
