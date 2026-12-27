/**
 * 陪伴夥伴：帶人的人看得到夥伴學到哪裡，送花鼓勵。
 * 看得到要兩件事都成立：名冊上他現在是我帶的人、他自己同意了。所以每次都重新問名冊，不記「誰帶誰」。
 * 他說不要的時候，帶他的人看到的還是「等他同意」：不讓人為難。
 */
import { viewerOf } from "../../../../../packages/member-kit/src/session.ts";
import type { Team } from "../../../../../packages/member-kit/src/types.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { notified, notify, unnotify } from "../../kernel/notify.ts";
import { teamOf } from "../../kernel/org.ts";
import { type Card, type HistoryItem, type Lead, type Mate, type MateLearn, type MatePicks, type MateState, type MateView, type MateWho, type MeHistory, type MeTeam, type SearchMore, type Tile, addDays, twDay } from "../../shared.ts";
import { gateFor } from "../catalog/index.ts";
import { spotOf } from "./spot.ts";

type Pair = { member_id: string; mate_id: string; state: Exclude<MateState, "none"> };
type Flower = { to_id: string; from_id: string; n: number; day: string };
const whoOf = (x: Card): MateWho => ({ id: x.id, code: x.code, name: x.name, avatar: x.avatar, rankName: x.rankName, badge: x.badge, center: x.center });
/** 問他要不要讓我陪的那一則通知。 */
const askGroup = (member: string, mate: string): string => `team_ask:${member}:${mate}`;

/** 同意了的這幾位學得怎麼樣。 */
async function learnOf(c: Ctx, ids: readonly string[]): Promise<Map<string, MateLearn & { seconds: number }>> {
  if (!ids.length) return new Map();
  const list = JSON.stringify(ids);
  const today = twDay(c.ms);
  const [totals, week] = await many<[{ id: string; seconds: number; lessons: number; streak: number; last_day: string }, { id: string; s: number }]>(
    c.watch,
    st(c.watch, "SELECT member_id AS id, seconds, lessons, streak, last_day FROM learn_totals WHERE member_id IN (SELECT value FROM json_each(?))", list),
    st(c.watch, "SELECT member_id AS id, SUM(seconds) AS s FROM watch_days WHERE member_id IN (SELECT value FROM json_each(?)) AND day > ? GROUP BY member_id", list, addDays(today, -7)),
  );
  const s = new Map(week.map((x) => [x.id, x.s]));
  return new Map(
    ids.map((id) => {
      const t = totals.find((x) => x.id === id);
      // 昨天、今天都沒學，連續天數就斷了；資料表要等他下次學習才會改。
      const live = !!t && t.last_day >= addDays(today, -1);
      return [id, { last: t?.last_day ?? "", week: s.get(id) ?? 0, lessons: t?.lessons ?? 0, streak: live ? t.streak : 0, seconds: t?.seconds ?? 0 }];
    }),
  );
}
const ORDER: Record<MateState, number> = { ok: 0, none: 1, ask: 2, no: 2 };
/** 帶他的人看到的狀態。 */
const shown = (s: MateState): MateState => (s === "no" ? "ask" : s);
/** 「帶我的人」列幾位：上手白金、鑽石、皇冠最多三位（名冊把離自己最近的排前面），再加會後會的上線。 */
const LEADS = 3;

/** GET /me/team */
export async function teamPage(c: Ctx): Promise<MeTeam> {
  const me = c.me.id;
  const today = twDay(c.ms);
  const [team, [pairs, flowers]] = await Promise.all([
    teamOf(c, me),
    many<[Pair, Flower]>(
      c.db,
      st(c.db, "SELECT member_id, mate_id, state FROM companions WHERE member_id = ?1 UNION ALL SELECT member_id, mate_id, state FROM companions WHERE mate_id = ?1", me),
      st(c.db, "SELECT to_id, from_id, n, day FROM flowers WHERE to_id = ?1 UNION ALL SELECT to_id, from_id, n, day FROM flowers WHERE from_id = ?1", me),
    ),
  ]);
  const stateOf = (member: string, mate: string): MateState => pairs.find((p) => p.member_id === member && p.mate_id === mate)?.state ?? "none";
  const gave = (to: string): boolean => flowers.some((f) => f.from_id === me && f.to_id === to && f.day === today);
  // 問過我的、我同意過的都要列出來（換了上手、上手的配偶），才收得回來。
  const up = [...new Set([...team.up.slice(0, LEADS), ...(team.meeting ? [team.meeting] : []), ...pairs.filter((p) => p.member_id === me && p.state !== "no").map((p) => p.mate_id)])];
  // 直接填我的人都列；再下面一層的，只列已經有往來的，不然人太多。
  const all = new Set(team.all);
  const down = [...new Set([...team.down, ...pairs.filter((p) => p.mate_id === me && all.has(p.member_id)).map((p) => p.member_id)])];
  const okOnes = down.filter((id) => stateOf(id, me) === "ok");
  const [cards, learn] = await Promise.all([c.roster.cards([...up, ...down]), learnOf(c, okOnes)]);
  const live = (ids: readonly string[]): Card[] => ids.map((id) => cards.get(id)).filter((x): x is Card => !!x && x.state === "ok");
  const mates = live(down).map((x): Mate => {
    const l = learn.get(x.id);
    return { who: whoOf(x), state: shown(stateOf(x.id, me)), flower: gave(x.id), learn: l ? { last: l.last, week: l.week, lessons: l.lessons, streak: l.streak } : null };
  });
  mates.sort((a, b) => ORDER[a.state] - ORDER[b.state] || (b.learn?.last ?? "").localeCompare(a.learn?.last ?? "") || (b.learn?.week ?? 0) - (a.learn?.week ?? 0));
  const leads = live(up).map((x): Lead => ({ who: whoOf(x), state: stateOf(me, x.id), flower: gave(x.id), flowers: flowers.find((f) => f.to_id === me && f.from_id === x.id)?.n ?? 0 }));
  return { mates, leads: [...leads.filter((x) => x.state === "ask"), ...leads.filter((x) => x.state !== "ask")] };
}

/** 我帶的人、帶我的人（會後會的上線也算）。 */
const inTeam = (t: Team, id: string): boolean => t.down.includes(id) || t.all.includes(id) || t.up.includes(id) || t.meeting === id;
/** 他現在是我帶的人嗎。 */
async function mustMate(c: Ctx, id: string): Promise<Card> {
  const [team, card] = await Promise.all([teamOf(c, c.me.id), c.roster.card(id)]);
  return card && (team.down.includes(id) || team.all.includes(id)) ? card : fail(403, "not_mate", "他沒有填你當上手，所以看不到他的學習進度");
}
const pairOf = (c: Ctx, member: string, mate: string): Promise<Pair | null> => row<Pair>(c.db, "SELECT member_id, mate_id, state FROM companions WHERE member_id = ? AND mate_id = ?", member, mate);

/** GET /me/team/:id：我帶的這一位最近在學什麼。 */
export async function matePage(c: Ctx): Promise<MateView> {
  const id = c.params["id"]!;
  const [who, pair] = await Promise.all([mustMate(c, id), pairOf(c, id, c.me.id)]);
  if (pair?.state !== "ok") return fail(403, "not_yet", "他還沒有同意讓你看到學習進度");
  const today = twDay(c.ms);
  const [cat, g, learn, [days, seen], given] = await Promise.all([
    c.catalog(), c.gate(), learnOf(c, [id]),
    many<[{ day: string; seconds: number }, { play_id: string; course_id: string; pos_sec: number | null; pct: number }]>(
      c.watch,
      st(c.watch, "SELECT day, seconds FROM watch_days WHERE member_id = ? AND day > ? ORDER BY day", id, addDays(today, -7)),
      st(c.watch, "SELECT play_id, course_id, pos_sec, CASE WHEN done_at IS NULL THEN MIN(pct, 99) ELSE 100 END AS pct FROM watch WHERE member_id = ? ORDER BY last_at DESC LIMIT 60", id),
    ),
    row<{ day: string }>(c.db, "SELECT day FROM flowers WHERE to_id = ? AND from_id = ?", id, c.me.id),
  ]);
  const items: HistoryItem[] = [];
  for (const w of seen) {
    // 用我的身分看：我自己看不到的課不會因為他看過就列出來。
    const at = spotOf(cat, g, w.play_id, w.course_id);
    if (at?.l.media && at.tile.gate?.see && g.fits(at.l.course)) items.push({ tile: at.tile, pos: w.pos_sec ?? 0, pct: w.pct, course: at.on.id });
    if (items.length >= 15) break;
  }
  const got = new Map(days.map((d) => [d.day, d.seconds]));
  return { who: whoOf(who), flower: given?.day === today, learn: learn.get(id)!, days: Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((day) => ({ day, seconds: got.get(day) ?? 0 })), items };
}

/** GET /me/team/:id/picks?q=：可以傳給他的影片，只列他也打得開的。沒打字＝我看完的。 */
export async function picksFor(c: Ctx): Promise<MatePicks> {
  const id = c.params["id"]!;
  const q = (c.q("q") ?? "").trim();
  const [team, a] = await Promise.all([teamOf(c, c.me.id), c.roster.viewer(id)]);
  if (!a || !inTeam(team, id)) return fail(403, "not_team", "只能傳給帶你的人、你帶的人");
  const [cat, his, mine] = await Promise.all([
    c.catalog(),
    gateFor(c, viewerOf("team", a)),
    q ? c.app.inside(c, `/search/more?kind=lesson&q=${encodeURIComponent(q)}`).then((r) => (r as SearchMore).items) : c.app.inside(c, "/me/history?tab=done").then((r) => (r as MeHistory).items.map((x) => x.tile)),
  ]);
  const both = (t: Tile): boolean => {
    const l = cat.lessons.get(t.id);
    return !!l && !!t.gate?.open && his.lesson(l).open;
  };
  return { items: mine.filter(both) };
}

/** POST /me/team/:id/ask：請他同意。一個人只問一次，他說不要就不再問。 */
export async function askMate(c: Ctx): Promise<{ state: MateState }> {
  const id = c.params["id"]!;
  await mustMate(c, id);
  const now = await pairOf(c, id, c.me.id);
  if (now) return { state: shown(now.state) };
  const n = notified(c, { type: "team_ask", to: id, title: `${c.me.name}想陪你一起學`, body: "同意以後，他看得到你看了哪些課、學了多久。隨時可以收回。", link: "/me/team", group: askGroup(id, c.me.id), once: true });
  await write(c.db, [st(c.db, "INSERT INTO companions (member_id, mate_id, state, at) VALUES (?, ?, 'ask', ?) ON CONFLICT(member_id, mate_id) DO NOTHING", id, c.me.id, c.now), ...n.list]);
  await n.wake();
  return { state: "ask" };
}
/** POST /me/team/:id/let {on}：我讓不讓這一位看到我學到哪裡。沒問過也可以自己先打開。 */
export async function letLead(c: Ctx): Promise<{ state: MateState }> {
  const id = c.params["id"]!;
  const { on } = await c.body<{ on?: unknown }>();
  const [team, now] = await Promise.all([teamOf(c, c.me.id), pairOf(c, c.me.id, id)]);
  if (!now && !team.up.includes(id) && team.meeting !== id) return fail(403, "not_lead", "只能讓帶你的人看到");
  const state = on === true ? "ok" : "no";
  await write(c.db, [
    st(c.db, "INSERT INTO companions (member_id, mate_id, state, at) VALUES (?, ?, ?, ?) ON CONFLICT(member_id, mate_id) DO UPDATE SET state = excluded.state, at = excluded.at", c.me.id, id, state, c.now),
    unnotify(c, askGroup(c.me.id, id)),
  ]);
  if (now?.state === "ask" && state === "ok") await notify(c, { type: "team_ok", to: id, title: `${c.me.name}同意讓你陪他一起學`, body: "現在看得到他學到哪裡了。", link: `/me/team/${c.me.id}`, group: `team_ok:${c.me.id}`, once: true });
  return { state };
}
/** POST /me/team/:id/flower：送一朵花。帶我的人、我帶的人都可以送，同一位一天一朵。 */
export async function sendFlower(c: Ctx): Promise<{ n: number }> {
  const id = c.params["id"]!;
  const [team, pair] = await Promise.all([teamOf(c, c.me.id), pairOf(c, c.me.id, id)]);
  if (!inTeam(team, id) && !pair) return fail(403, "not_team", "只能送給帶你的人、你帶的人");
  const did = await run(c.db, "INSERT INTO flowers (to_id, from_id, n, day) VALUES (?, ?, 1, ?) ON CONFLICT(to_id, from_id) DO UPDATE SET n = n + 1, day = excluded.day WHERE day <> excluded.day", id, c.me.id, twDay(c.ms));
  if (!did) return fail(409, "today", "今天送過了，明天再送");
  await notify(c, { type: "flower", to: id, title: "有人送花鼓勵你", body: c.me.name, link: "/me/team", group: "flower", add: true });
  return { n: (await rows<{ n: number }>(c.db, "SELECT n FROM flowers WHERE to_id = ? AND from_id = ?", id, c.me.id))[0]?.n ?? 1 };
}
