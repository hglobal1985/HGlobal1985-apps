/** 「我的」：學習數字、每一格的小字、接著看；學習紀錄、按讚的內容、上台紀錄。 */
import { RosterDown } from "../../../../../packages/member-kit/src/types.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st } from "../../kernel/db.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import {
  type HistoryItem, type LikedItem, type MeHistory, type MeLikes, type MePage, type MeStage, type MeTileKey, type Tile, type TileRef, type Viewer,
  isSuper, kindOf, meWho, streakOf, tileKey, twDay,
} from "../../shared.ts";
import { type Catalog, type CourseGate, type Lesson, lessonRow, pubUrl } from "../catalog/index.ts";
import { ownerOf } from "../locker/quota.ts";
import { clipsOf } from "../reels/index.ts";
import { type OpenRow, type Total, cameStmt, daysStmt, openStmt, totalStmt } from "./data.ts";
import { resumeOf, spotOf } from "./spot.ts";

/** GET /me：格子訪客也看得到，只是沒有自己的數字。 */
export async function mePage(c: Ctx): Promise<MePage> {
  const me = c.viewer;
  const [order, learn] = await Promise.all([c.settings("me_tiles"), c.settings("learn")]);
  const tiles = order[meWho(me)];
  if (!me) return { tiles, off: {}, notes: {}, learn: null, resume: [], fans: 0 };
  const asks = c.app.domains.flatMap((d) => Object.entries(d.notes ?? {}) as [MeTileKey, NonNullable<NonNullable<typeof d.notes>[MeTileKey]>][]);
  const [cat, g, off, [days, open, totals], [came, fans, ...said]] = await Promise.all([
    c.catalog(), c.gate(), offOf(c, me),
    many<[{ day: string }, OpenRow, Total]>(c.watch, daysStmt(c, me.id), openStmt(c, me.id, learn.startPct), totalStmt(c, me.id)),
    many<[{ day: string }, { n: number }, ...{ n: number }[][]]>(c.db, cameStmt(c, me.id), st(c.db, "SELECT COUNT(*) AS n FROM follows WHERE kind = 'channel' AND target_id = ?", me.id), ...asks.map(([, x]) => x.ask(c))),
  ]);
  const stage = stageOf(cat, g, me.id).length;
  const notes = Object.fromEntries([
    ...asks.map(([k, x], i) => [k, x.say({ n: (said as unknown as { n: number }[][])[i]?.[0]?.n ?? 0 })] as const),
    ["stage", stage ? `${stage} 堂` : ""] as const,
  ].filter(([, text]) => text));
  return {
    tiles, off, notes, resume: resumeOf(cat, g, open), fans: fans[0]?.n ?? 0,
    learn: { seconds: totals[0]?.seconds ?? 0, lessons: totals[0]?.lessons ?? 0, streak: streakOf(new Set([...days, ...came].map((x) => x.day)), twDay(c.ms)) },
  };
}
/** 這個人不能用的那幾格，為什麼。 */
async function offOf(c: Ctx, me: Viewer): Promise<MePage["off"]> {
  const [audience, rank, owner] = await Promise.all([
    c.settings("audience"), c.settings("rank"),
    // 會員中心一時沒回答：先照平常顯示，打開那一頁會再看一次。
    ownerOf(c, me.id).catch((e: unknown) => (e instanceof RosterDown ? null : Promise.reject(e))),
  ]);
  return {
    ...(!isSuper(me) && !audience[kindOf(me)].heads.cloud ? { channel: "Line雲端頻道目前沒有開放給你的身分" } : {}),
    ...(rank.on ? {} : { rank: "排行榜目前沒有開放" }),
    ...(owner && !owner.can ? { space: `我的雲端要${owner.minRank}以上才能用` } : {}),
  };
}

type Seen = OpenRow & { done: number; last_at: string };
const PAGE = 30;
/** 從上一頁最後一筆的下一筆開始；key 一樣時間的照編號排，不會漏也不會重複。 */
function pageOf<T>(list: readonly T[], after: string, keyOf: (x: T) => string): { items: T[]; next: string | null } {
  const rest = after ? list.filter((x) => keyOf(x) < after) : list;
  return { items: rest.slice(0, PAGE), next: rest.length > PAGE ? keyOf(rest[PAGE - 1]!) : null };
}
/** GET /me/history：一支教材一列，最近看的在前面。只打開沒有看的、從「學習中」拿掉的不列；數字只算列得出來的。 */
export async function historyPage(c: Ctx): Promise<MeHistory> {
  const { startPct } = await c.settings("learn");
  const [cat, g, all] = await Promise.all([
    c.catalog(), c.gate(),
    rows<Seen>(
      c.watch,
      `SELECT play_id, course_id, pos_sec, pct, done_at IS NOT NULL AS done, last_at FROM watch w WHERE member_id = ?1
         AND (done_at IS NOT NULL OR (pct >= ?2 AND NOT EXISTS (SELECT 1 FROM course_state s WHERE s.member_id = ?1 AND s.course_id = w.course_id AND s.hidden = 1)))
       ORDER BY last_at DESC, play_id DESC LIMIT 3000`,
      c.me.id, startPct,
    ),
  ]);
  const seen = all.flatMap((w) => {
    const at = spotOf(cat, g, w.play_id, w.course_id);
    return at?.l.media ? [{ w, at }] : [];
  });
  const done = c.q("tab") === "done";
  const mine = seen.filter((x) => !!x.w.done === done);
  const { items, next } = pageOf(mine, c.q("after") ?? "", (x) => `${x.w.last_at}|${x.w.play_id}`);
  return {
    items: items.map(({ w, at }): HistoryItem => ({ tile: at.tile, pos: w.pos_sec ?? 0, pct: w.pct, course: at.on.id })),
    next, open: done ? seen.length - mine.length : mine.length, done: done ? mine.length : seen.length - mine.length,
  };
}

/** GET /me/likes：按過讚的影片、照片、檔案、短影音，最近按的在前面。 */
export async function likesPage(c: Ctx): Promise<MeLikes> {
  type Like = LikedItem["like"] & { at: string };
  const [cat, g, clips, list] = await Promise.all([
    c.catalog(), c.gate(), clipsOf(c),
    rows<Like>(c.db, "SELECT kind, target_id AS id, at FROM likes WHERE member_id = ? AND kind IN ('play', 'clip', 'photo', 'file') ORDER BY at DESC, target_id DESC LIMIT 2000", c.me.id),
  ]);
  const refs = list.filter((x): x is Like & { kind: "photo" | "file" } => x.kind === "photo" || x.kind === "file").map((x): TileRef => ({ kind: x.kind, id: x.id }));
  const { items, next } = pageOf(list, c.q("after") ?? "", (x) => `${x.at}|${x.id}`);
  const want = new Set(items.map((x) => x.id));
  const tiles = await tilesOf(c, refs.filter((r) => want.has(r.id)));
  const tileOf = (x: Like): Tile | null => {
    if (x.kind === "play") return spotOf(cat, g, x.id)?.tile ?? null;
    if (x.kind !== "clip") return tiles.get(tileKey(x)) ?? null;
    const clip = clips.find((v) => v.id === x.id);
    return clip ? { kind: "lesson", id: clip.id, path: `/reel/${clip.id}`, title: clip.title, sub: "開場短影音", pic: clip.cover ? { src: pubUrl(clip.cover, 0) } : null, tint: "", on: null, seconds: clip.seconds, gate: null } : null;
  };
  return { items: items.flatMap((x) => {
    const tile = tileOf(x);
    return tile ? [{ tile, like: { kind: x.kind, id: x.id } }] : [];
  }), next };
}

/** 我上台分享過、現在看得到的教材，最近的在前面。 */
function stageOf(cat: Catalog, g: CourseGate, me: string): Lesson[] {
  const mine = new Set((cat.speakers.get(me) ?? []).flatMap((p) => p.lessons));
  const day = (l: Lesson): string => l.on ?? l.course.starts ?? l.course.createdAt.slice(0, 10);
  return [...mine].filter((l) => l.course.status === "published" && g.lesson(l, true).see).sort((a, b) => day(b).localeCompare(day(a)));
}
/** GET /me/stage */
export async function stagePage(c: Ctx): Promise<MeStage> {
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  return { person: cat.speakers.get(c.me.id)?.[0]?.name ?? null, items: stageOf(cat, g, c.me.id).map((l) => lessonRow(g, l, l.course, g.lesson(l, true))) };
}
