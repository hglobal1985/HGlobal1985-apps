/**
 * 短影音的一批：替這個人排順序、前面放開場短影音、中間插四格。
 * 速度是這裡最重要的事：第一批先同時問「他報名了什麼、喜歡什麼、看過什麼」，再問一次這幾支的數字，一共兩趟；下一批只要一趟。
 * 可以同時問的一定要寫在同一個 Promise.all 裡：機器剛開的時候每一份資料都要去拿，一個等一個就會超過一秒。
 */
import { REEL_TABS, SEEN_COOKIE, type ReelEntry, type ReelFeed, type ReelRules, type ReelTab, type Taste, interestOf, rankOf, readSeen, seenMark, seeded, spread, tabsOn, watchKindOf } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st } from "../../kernel/db.ts";
import { cookies } from "../../kernel/http.ts";
import { logError } from "../../kernel/log.ts";
import type { CourseGate } from "../catalog/access.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { apart, clipReel, clipsOf, pickClips, quickFirst, sameVideo } from "./clips.ts";
import { nasUp } from "../media/nas.ts";
import { type Line, readLine, writeLine } from "./cursor.ts";
import { type Film, type FilmChoice, type FilmNow, type Films, filmChoices, filmReel, filmsNow, filmsSafe } from "./films.ts";
import { type Edm, type Grid, edmGrid, pickGrid, posterGrid, saysAny } from "./grids.ts";
import { type Show, reelsOf } from "./items.ts";
import { openShared } from "./open.ts";
import { dayClip, hashOf, freshClip, quickClip } from "./pass.ts";
import { type Choice, type Pool, poolOf, sharesOf } from "./pool.ts";
import { aboutOf, isTopicTab } from "./topics.ts";
import { slotsOf } from "./weave.ts";

/** 一批幾支、一輪排幾支。 */
const SIZE = 8;
const ROUND = 120;

/** 短影音第一頁會用到的快照：畫網頁時一開始就先去拿（src/shell/index.ts）。 */
export const FEED_NEEDS = ["catalog", "clips", "centers", "reels-usual", "films"] as const;
export async function reelsFeed(c: Ctx): Promise<ReelFeed> {
  c.ahead(...FEED_NEEDS);
  const line = readLine(c.q("cursor"));
  const asked = line?.tab ?? REEL_TABS.find((t) => t === c.q("tab")) ?? "for";
  const open = line ? null : c.q("open");
  const [pool, films, s, g, taste, shared] = await Promise.all([poolOf(c), filmsSafe(c), c.settings("reels"), c.gate(), line?.rest.length ? null : tasteOf(c, asked), open ? openShared(c, open) : null, line ? null : clipsOf(c)]);
  // 後台關掉的分類（以前記在手機裡的）：給推薦。
  const tabs = tabsOn(s);
  const tab = line || tabs.includes(asked) ? asked : "for";
  const more = !!line?.rest.length && line.mark === markOf(pool, films);
  const mine = more ? null : (taste ?? (await tasteOf(c, tab)));
  const now: Line = more ? { ...line } : await draw(c, g, pool, films, s, mine!, line ?? { tab, round: 0, given: 0, seed: Math.floor(Math.random() * 2 ** 31), mark: "", rest: [] });

  const shows: Show[] = shared && "show" in shared ? [shared.show] : [];
  if (!line && isTopicTab(tab)) quickly(pool, s, now);
  else if (!line) await opening(c, g, pool, s, now, mine!, shows);
  const had = new Set(shows.flatMap((x) => ("l" in x ? [x.l.play] : [])));
  const film = await filmsSoon(c, pool, films, now, !!line, SIZE - shows.length);
  while (shows.length < SIZE && now.rest.length) {
    const i = now.rest.shift()!;
    const one = films.list[i - pool.list.length];
    const own = one && film.get(one.id);
    if (own?.open) shows.push({ id: now.round > 1 ? `${filmReel(one!.id)}~${now.round}` : filmReel(one!.id), film: own, file: one!.id });
    const x = pool.list[i];
    if (x && g.reel(x.l) && !had.has(x.l.play)) shows.push({ id: now.round > 1 ? `${x.id}~${now.round}` : x.id, l: x.l, ...cut(c, x.l, s.clipSec, !line && !shows.length && !c.q("keep")) });
  }
  const [reels, between] = await Promise.all([reelsOf(c, g, shows), weave(c, g, s, tab, now.given, shows.length)]);
  const items = reels.flatMap((r, i): ReelEntry[] => [r, ...(between[i] ? [between[i]] : [])]);
  now.given += reels.length;
  return {
    items, tab, tabs, loops: s.loops, wait: (await c.settings("nas")).waitSec, cursor: shows.length || now.rest.length ? writeLine(now) : null,
    ...(shared && "lost" in shared ? { lost: shared.lost } : {}),
  };
}

/** 排好的順序裡，一支微信影片記成「課程影片的支數＋它是第幾支」。 */
const markOf = (pool: Pool, films: Films): string => (films.list.length ? hashOf(pool.mark + films.mark).toString(36) : pool.mark);
/**
 * 這一批會輪到的微信影片。NAS 沒有回應就整批拿掉，讓人只看到播得出來的；
 * 剛打開的第一批不等它回答：先往後放，下一批再說。
 */
async function filmsSoon(c: Ctx, pool: Pool, films: Films, line: Line, wait: boolean, room: number): Promise<ReadonlyMap<string, FilmNow>> {
  const isFilm = (i: number) => i >= pool.list.length;
  if (room <= 0 || !line.rest.some(isFilm)) return new Map();
  const rest = line.rest.filter((i) => !isFilm(i));
  // 課程的影片不夠這一批，就還是等它回答。
  wait ||= rest.length < room;
  if (!(await nasUp(c, wait))) {
    line.rest = wait ? rest : [...rest.slice(0, room), ...line.rest.filter(isFilm), ...rest.slice(room)];
    return new Map();
  }
  // 看不到、重複的會跳過，所以多問幾支。
  return filmsNow(c, line.rest.slice(0, room * 2).filter(isFilm).flatMap((i) => films.list[i - pool.list.length]?.id ?? []));
}

/** 這一支播哪一段。first＝剛打開的第一支：YouTube 從開頭播，馬上就動。 */
function cut(c: Ctx, l: Lesson, len: number, first: boolean): { start: number; end: number; quick?: { start: number; end: number } | null } {
  if (l.media?.type === "mux") return dayClip(l, len, c.ms);
  const quick = l.media?.type === "youtube" ? quickClip(l, len, Math.random()) : null;
  return first && quick ? quick : { ...freshClip(l, len, Math.random()), quick };
}

// ───────────── 這個人喜歡什麼、看過什麼 ─────────────
type Mine = { tastes: Taste[]; /** 最近看過的（教材編號、clip:編號）。 */ seen: Set<string>; follows: { kind: string; id: string }[] };
async function tasteOf(c: Ctx, tab: ReelTab): Promise<Mine> {
  const me = c.viewer?.id;
  if (!me) return { tastes: [], seen: await guestSeen(c), follows: [] };
  const [[likes, follows], seen, pool, s] = await Promise.all([
    many<[{ id: string; at: string }, { kind: string; id: string }]>(
      c.db,
      st(c.db, "SELECT target_id AS id, at FROM likes WHERE member_id = ? AND kind = 'play' ORDER BY at DESC LIMIT 300", me),
      st(c.db, "SELECT kind, target_id AS id FROM follows WHERE member_id = ? AND ? = 'subs'", me, tab),
    ),
    rows<{ reel: string; sec: number; opened: number; at: string }>(c.events, "SELECT reel, sec, opened, at FROM reel_me WHERE member_id = ? ORDER BY at DESC LIMIT 500", me),
    poolOf(c),
    c.settings("reels"),
  ]);
  const byPlay = new Map(pool.list.map((x) => [x.l.play, x.id]));
  const after = c.ms - s.seenHours * 3600_000;
  return {
    tastes: [
      ...likes.flatMap((r) => (byPlay.has(r.id) ? [{ id: byPlay.get(r.id)!, at: Date.parse(r.at), liked: true }] : [])),
      ...seen.map((r) => ({ id: r.reel, at: Date.parse(r.at), sec: r.sec, opened: r.opened > 0 })),
    ],
    seen: new Set(seen.filter((r) => Date.parse(r.at) >= after).map((r) => r.reel)),
    follows,
  };
}

/** 訪客看過哪些只記在他自己的手機（Cookie）。 */
async function guestSeen(c: Ctx): Promise<Set<string>> {
  const marks = new Set(readSeen(cookies(c.req).get(SEEN_COOKIE)));
  if (!marks.size) return new Set();
  const [pool, films] = await Promise.all([poolOf(c), filmsSafe(c)]);
  return new Set([...pool.list.map((x) => x.id), ...films.list.map((x) => filmReel(x.id))].filter((id) => marks.has(seenMark(id))));
}

// ───────────── 排一輪 ─────────────
async function draw(c: Ctx, g: CourseGate, pool: Pool, films: Films, s: ReelRules, mine: Mine, was: Line): Promise<Line> {
  const cat = await c.catalog();
  const list = visible(cat, pool, g, s, was.tab, mine);
  const round = was.round + 1;
  const plays = new Set([...mine.seen].flatMap((id) => cat.lessons.get(id)?.play ?? []));
  const seen = new Set(list.filter((x) => plays.has(x.l.play)).map((x) => x.id));
  const wx = await filmChoices(c, films, filmFits(was.tab, mine), mine.seen, seeded((was.seed + round) ^ 0x2f6e2b1));
  for (const x of wx) if (mine.seen.has(x.id)) seen.add(x.id);
  const order = await sorted(c, pool, s, [...list, ...wx], mine, seen, was.seed + round, was.tab);
  const at = new Map([...pool.list.map((x): string => x.id), ...films.list.map((x) => filmReel(x.id))].map((id, i) => [id, i]));
  return { ...was, round, mark: markOf(pool, films), rest: order.map((id) => at.get(id)!) };
}
async function sorted(c: Ctx, pool: Pool, s: ReelRules, list: (Choice | FilmChoice)[], mine: Mine, seen: ReadonlySet<string>, seed: number, tab: ReelTab): Promise<string[]> {
  const limit = ROUND;
  const rand = seeded(seed ^ 0x5bd1e995);
  // 訂閱的：沒看過的新影片在前面，只稍微打散，同一個系列不連續太多支。
  if (tab === "subs") return spread([...list].sort((a, b) => b.on - a.on), { ...s, zoneRotate: false, randomPct: 15, seriesBalance: 0 }, { seen, rand, limit }).map((x) => x.id);
  const ranked = rankOf(s, list, { interest: interestOf(s, mine.tastes, pool.at, c.ms), pop: popOf(c, pool), seen, now: c.ms, rand: seeded(seed) }) as (Choice | FilmChoice)[];
  // 營養、美容…這八類：已經照內容挑過了，不再照身分的比例分。
  if (isTopicTab(tab)) return spread(ranked, { ...s, zoneRotate: false }, { seen, rand, limit }).map((x) => x.id);
  const shares = await sharesOf(c, ranked, await c.settings("topics"), watchKindOf(c.viewer));
  return (shares ? spread(shares.list, { ...s, zoneRotate: true }, { seen, rand, limit, zones: shares.zones, exact: true }) : spread(ranked, s, { seen, rand, limit, zones: pool.zones })).map((x) => x.id);
}
/** 微信影片在這個分頁要不要出現：推薦全部；營養、美容…看它放哪一類；訂閱看標籤和品牌。 */
function filmFits(tab: ReelTab, mine: Mine): (x: Film) => boolean {
  if (tab === "for") return () => true;
  if (isTopicTab(tab)) return (x) => x.topics.includes(tab);
  const on = new Set(mine.follows.map((f) => `${f.kind}:${f.id}`));
  return (x) => x.tags.some((t) => on.has(`tag:${t.no}`) || (t.kind === "brand" && on.has(`brand:${t.ref}`)));
}
/** 這個分頁、這個人看得到的影片；同一支影片放在好幾門課裡只留一支。 */
function visible(cat: Catalog, pool: Pool, g: CourseGate, s: ReelRules, tab: ReelTab, mine: Mine): Choice[] {
  const ok = tab === "for" ? () => true : isTopicTab(tab) ? aboutOf(pool, s.topics[tab]) : followed(cat, mine.follows);
  const had = new Set<string>();
  return pool.list.filter((x) => ok(x) && !had.has(x.l.play) && g.reel(x.l) && !!had.add(x.l.play));
}
function followed(cat: Catalog, follows: Mine["follows"]): (x: Choice) => boolean {
  const on = new Set(follows.map((f) => `${f.kind}:${f.id}`));
  // 訂閱會員的頻道＝他上台分享的影片。
  const talks = new Set(follows.filter((f) => f.kind === "channel").flatMap((f) => (cat.speakers.get(f.id) ?? []).flatMap((p) => p.lessons.map((l) => l.id))));
  return (x) => on.has(`series:${x.series}`) || on.has(`course:${x.c.id}`) || x.brands.some((b) => on.has(`brand:${b}`)) || x.c.hosts.some((h) => on.has(`center:${h.unit}`)) || talks.has(x.id);
}
/** 每支有幾個讚（排序時稍微加分用）：每台機器十分鐘讀一次；還沒讀到就先不看，不讓人等。 */
function popOf(c: Ctx, pool: Pool): ReadonlyMap<string, number> {
  const had = c.mem.note<Map<string, number>>("reel-pop");
  if (had) return new Map(pool.list.flatMap((x) => (had.has(x.l.play) ? [[x.id, had.get(x.l.play)!]] : [])));
  c.mem.keep("reel-pop", new Map(), 30_000);
  c.after(async () => {
    const list = await rows<{ id: string; n: number }>(c.db, "SELECT target_id AS id, likes + guest_likes AS n FROM counts WHERE kind = 'play' AND likes + guest_likes > 0");
    c.mem.keep("reel-pop", new Map(list.map((r) => [r.id, r.n])), 600_000);
  }, "短影音的讚數");
  return new Map();
}

// ───────────── 開場 ─────────────
/** 營養、美容…這八類不放大卡的代表短片（不一定是這一類的）：把可以馬上動的那一支換到最前面。 */
function quickly(pool: Pool, s: ReelRules, line: Line): void {
  const first = quickFirst(line.rest.flatMap((i) => pool.list[i] ?? []), (x) => x.l.media?.type === "youtube" && !!quickClip(x.l, s.clipSec, 0));
  const i = first ? pool.list.indexOf(first) : -1;
  if (i >= 0) line.rest = [i, ...line.rest.filter((x) => x !== i)];
}
/** 最前面放幾支自己主機的短片：一秒多就開始播，後面的 YouTube 趁這段時間在背後準備。keep＝正在看的那一支會留著，少放一支。 */
async function opening(c: Ctx, g: CourseGate, pool: Pool, s: ReelRules, line: Line, mine: Mine, shows: Show[]): Promise<void> {
  const order = line.rest.flatMap((i) => pool.list[i] ?? []);
  const [all, cat] = await Promise.all([clipsOf(c), c.catalog()]);
  const last = (cookies(c.req).get("hg_clip") ?? "").split(".").filter(Boolean);
  // 這一輪只排了一百多支，有短片的大卡不一定排到：不夠的時候，再從他看得到的全部影片裡找。
  function* near(): Iterable<Choice> {
    yield* order;
    yield* visible(cat, pool, g, s, line.tab, mine);
  }
  // 打開的就是別人分享的短片：它已經在第一支了，不要再出現一次；同一支影片的另一段也留到下次。
  const rest = all.filter((k) => !shows.some((x) => "clip" in x && (x.clip.id === k.id || sameVideo(x.clip, k))));
  const clips = pickClips(rest, near(), Math.max(0, s.openers - (c.q("keep") ? 1 : 0)), { rand: Math.random, seen: mine.seen, last });
  shows.push(...clips.map((clip) => ({ id: clipReel(clip.id), clip })));
  const first = !all.length && s.openers && !c.q("keep") ? quickFirst(order, (x) => x.l.media?.type === "youtube" && !!quickClip(x.l, s.clipSec, 0)) : undefined;
  const at = new Map(pool.list.map((x, i) => [x.id, i]));
  const next = (first ? [first, ...order.filter((x) => x !== first)] : apart(order, clips)).map((x) => at.get(x.id)!);
  // 微信影片留在原本的位置；第一支要馬上動，所以放到後面。
  line.rest = line.rest.map((i) => (i >= pool.list.length ? i : next.shift()!));
  if (first) line.rest = [at.get(first.id)!, ...line.rest.filter((i) => i !== at.get(first.id))];
}

// ───────────── 穿插 ─────────────
/** 這個分類可以放哪些海報：營養、美容…看海報上的字；訂閱看是不是他訂閱的。推薦什麼都可以（null）。 */
async function edmFit(c: Ctx, s: ReelRules, tab: ReelTab): Promise<((x: Edm) => boolean) | null> {
  if (isTopicTab(tab)) return saysAny(s.topics[tab]);
  if (tab !== "subs") return null;
  const mine = c.viewer ? await rows<{ kind: string; id: string }>(c.db, "SELECT kind, target_id AS id FROM follows WHERE member_id = ?", c.viewer.id) : [];
  const on = new Set(mine.map((f) => `${f.kind}:${f.id}`));
  return ({ course: x, unit }) => (x ? [`course:${x.id}`, `series:${x.series?.id}`, ...x.hosts.map((h) => `center:${h.unit}`), ...x.brands.map((b) => `brand:${b.id}`)] : [`center:${unit}`]).some((k) => on.has(k));
}
/** 這一批的第幾支後面插什麼（前面已經給過 given 支、這一批 size 支）。 */
async function weave(c: Ctx, g: CourseGate, s: ReelRules, tab: ReelTab, given: number, size: number): Promise<(ReelEntry | null)[]> {
  const slots = slotsOf(s, !c.viewer && !c.unknown, given + size);
  const fit = [...slots].some(([n, x]) => n > given && x !== "promo") ? await edmFit(c, s, tab) : null;
  return Promise.all(
    Array.from({ length: size }, async (_, i): Promise<ReelEntry | null> => {
      const n = given + i + 1;
      const slot = slots.get(n);
      const id = `${slot}-${n}-${Math.floor(Math.random() * 1e6)}`;
      if (!slot) return null;
      if (slot === "promo") return { insert: true, kind: "promo", id };
      // 四格湊不出來就少放一頁，不可以連短影音都打不開。
      // 分類只有一種四格；兩種都開著的時候，不要連著放兩頁一樣的海報。
      if (fit && slot === "picks" && s.edmEvery) return null;
      const grid: Grid | null = await (fit ? edmGrid(c, g, s, id, Math.random, fit) : slot === "posters" ? posterGrid(c, g, s, id, Math.random) : pickGrid(c, g, id, Math.random)).catch((e) => (c.after(logError(c, "短影音中間的四格", e)), null));
      return grid && { insert: true, ...grid };
    }),
  );
}
