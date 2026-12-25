/** 每月學習報告裡由短影音算的兩段：替他挑幾支、這個月的熱門（格式在 kernel/sources.ts）。 */
import { KINDS, type MemberKind, type StatWho, type Taste, interestOf, rankOf, seeded, spread, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";
import type { ReportParts } from "../../kernel/sources.ts";
import { hashOf } from "./pass.ts";
import { type Choice, kindChoices, poolOf, sharesOf } from "./pool.ts";

const IN = "(SELECT value FROM json_each(?1))";
function group<T extends { m: string }>(list: readonly T[]): (m: string) => T[] {
  const by = new Map<string, T[]>();
  for (const x of list) {
    const l = by.get(x.m);
    if (l) l.push(x);
    else by.set(x.m, [x]);
  }
  return (m) => by.get(m) ?? [];
}

/** 和短影音同一套順序（身分的比例、播放頻率、個人喜好），拿掉看過的；一門課最多一支。 */
async function picks(b: Base, o: { members: string[]; from: string; to: string; n: number }): Promise<Map<string, { seen: number; picks: { lesson: string; why: string }[] }>> {
  const ids = JSON.stringify(o.members);
  const [s, topics, pool, cards, seenRows, likeRows, watchRows] = await Promise.all([
    b.settings("reels"), b.settings("topics"), poolOf(b), b.roster.cards(o.members),
    rows<{ m: string; reel: string; views: number; sec: number; opened: number; at: string }>(b.events, `SELECT member_id AS m, reel, views, sec, opened, at FROM reel_me WHERE member_id IN ${IN}`, ids),
    rows<{ m: string; id: string; at: string }>(b.db, `SELECT member_id AS m, target_id AS id, at FROM likes WHERE member_id IN ${IN} AND kind = 'play'`, ids),
    rows<{ m: string; play: string; pct: number; at: string }>(b.watch, `SELECT member_id AS m, play_id AS play, pct, last_at AS at FROM watch WHERE member_id IN ${IN}`, ids),
  ]);
  const [seenOf, likesOf, watchOf] = [group(seenRows), group(likeRows), group(watchRows)];
  const byPlay = new Map(pool.list.map((x) => [x.l.play, x.id]));
  const now = Date.parse(o.to);
  const lists = new Map<MemberKind, Choice[]>();
  const out = new Map<string, { seen: number; picks: { lesson: string; why: string }[] }>();
  for (const m of o.members) {
    const kind = cards.get(m)?.kind ?? "outsider";
    if (!lists.has(kind)) lists.set(kind, await kindChoices(b, kind));
    const all = lists.get(kind)!;
    const reels = seenOf(m);
    const watched = watchOf(m).flatMap((w) => (byPlay.has(w.play) ? [{ ...w, id: byPlay.get(w.play)! }] : []));
    // 在課程頁看過的教材＝很有興趣（和按了看完整版一樣算）。
    const tastes: Taste[] = [
      ...likesOf(m).flatMap((r) => (byPlay.has(r.id) ? [{ id: byPlay.get(r.id)!, at: Date.parse(r.at), liked: true }] : [])),
      ...reels.map((r) => ({ id: r.reel, at: Date.parse(r.at), sec: r.sec, opened: r.opened > 0 })),
      ...watched.filter((w) => w.pct >= 10).map((w) => ({ id: w.id, at: Date.parse(w.at), opened: true })),
    ];
    const done = new Set([...watched.filter((w) => w.pct >= 30).map((w) => w.id), ...reels.filter((r) => r.opened || r.sec >= s.clipSec * 0.9).map((r) => r.reel)]);
    const fresh = all.filter((x) => !done.has(x.id));
    const rand = seeded(hashOf(`${o.from}|${m}`));
    const interest = interestOf(s, tastes, pool.at, now);
    const ranked = rankOf(s, fresh.length >= o.n ? fresh : all, { interest, pop: new Map(), seen: new Set(), now, rand }) as Choice[];
    // 信裡只放三支：隨機少一點，喜好排前面。
    const rules = { ...s, randomPct: Math.min(s.randomPct, 25), maxSameSeries: 1, maxSameCourse: 1 };
    const shares = await sharesOf(b, ranked, topics, kind);
    const order = shares ? spread(shares.list, { ...rules, zoneRotate: true }, { rand, limit: 12, zones: shares.zones, exact: true }) : spread(ranked, rules, { rand, limit: 12, zones: pool.zones });
    const likes = (x: { series: string; course: string }) => (interest.get(x.series ? `s:${x.series}` : `c:${x.course}`) ?? 0) > 0.5;
    const courses = new Set<string>();
    out.set(m, {
      seen: reels.filter((r) => r.at >= o.from && r.at < o.to && (r.opened || r.views || r.sec >= 3)).length,
      picks: [...order.filter(likes), ...order.filter((x) => !likes(x))].filter((x) => !courses.has(x.course) && !!courses.add(x.course)).slice(0, o.n).map((x) => ({ lesson: x.id, why: likes(x) ? "你最近常看這個系列" : "" })),
    });
  }
  return out;
}

/** 這個月大家看得久、看完、按看完整版、按讚的；同一種身分的人算兩倍。這種身分看不到的不列，超級管理員自己滑的不算。 */
async function hot(b: Base, o: { from: string; to: string; n: number }): Promise<Record<MemberKind, string[]>> {
  const [first, next] = [twDay(Date.parse(o.from)), twDay(Date.parse(o.to))];
  const [pool, list] = await Promise.all([
    poolOf(b),
    rows<{ id: string; who: StatWho; n: number }>(b.events, "SELECT reel AS id, who, SUM(s10 + 2 * s30 + 3 * fulls + 3 * agains + 4 * opens + 5 * likes) AS n FROM reel_days WHERE day >= ? AND day < ? AND who <> 'super' GROUP BY reel, who", first, next),
  ]);
  const out = {} as Record<MemberKind, string[]>;
  for (const kind of KINDS) {
    const score = new Map<string, number>();
    for (const r of list) {
      const play = pool.at.get(r.id)?.l.play;
      if (play) score.set(play, (score.get(play) ?? 0) + r.n * (r.who === kind || (kind === "outsider" && r.who === "guest") ? 2 : 1));
    }
    out[kind] = (await kindChoices(b, kind)).filter((x) => (score.get(x.l.play) ?? 0) > 0).sort((x, y) => score.get(y.l.play)! - score.get(x.l.play)!).slice(0, o.n).map((x) => x.id);
  }
  return out;
}
export const reelReport: ReportParts = { reels: picks, hot };
