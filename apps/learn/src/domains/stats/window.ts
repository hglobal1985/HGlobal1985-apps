/**
 * 給自己的其他 App 讀的窗口：學習紀錄、成功榜（格式見 packages/shared/src/learn-window.ts）。
 * 現在先預留，之後的「成功殿堂」會用（docs/pending-decisions.md 第 36 項）。
 */
import { type Card, isHq, type LearnPeople, type LearnRecord, RANK_SPANS, type RankSpan, ranked, type SuccessBoard, twDay } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { addUp, peopleBook, spanFrom, sums } from "../achieve/rank.ts";

const MANY = 200;
/** 誰可以看誰的學習紀錄：規則還沒討論，先只有本人和總部。以後要改只改這裡。 */
const maySee = (viewer: Card, id: string): boolean => viewer.id === id || isHq(viewer);
async function viewerOf(c: Ctx, id: unknown): Promise<Card> {
  const v = typeof id === "string" && id ? await c.roster.card(id) : null;
  return v?.registered && v.state === "ok" ? v : fail(403, "no_viewer", "要先登入才看得到");
}

/** POST /learning/people */
export async function learnPeople(c: Ctx): Promise<LearnPeople> {
  const b = await c.body<{ viewer?: string; ids?: unknown }>();
  const viewer = await viewerOf(c, b.viewer);
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).filter((x): x is string => typeof x === "string"))].slice(0, MANY).filter((id) => maySee(viewer, id));
  if (!ids.length) return { people: [] };
  const list = JSON.stringify(ids);
  const [[totals, done], badges, cat] = await Promise.all([
    many<[{ member_id: string; seconds: number; lessons: number; days: number; streak: number; best_streak: number; last_day: string }, { m: string; p: string }]>(
      c.watch,
      st(c.watch, "SELECT t.* FROM json_each(?) j JOIN learn_totals t ON t.member_id = j.value", list),
      st(c.watch, "SELECT w.member_id AS m, w.play_id AS p FROM json_each(?) j CROSS JOIN watch w ON w.member_id = j.value WHERE w.done_at IS NOT NULL", list),
    ),
    rows<{ m: string; n: number }>(c.db, "SELECT b.member_id AS m, COUNT(*) AS n FROM json_each(?) j CROSS JOIN member_badges b ON b.member_id = j.value GROUP BY b.member_id", list),
    c.catalog(),
  ]);
  // 只看有人看完過的影片在哪幾門課，不用每一門課都比。
  const plays = new Map<string, Set<string>>();
  for (const r of done) plays.set(r.m, (plays.get(r.m) ?? new Set()).add(r.p));
  const courses = (mine: Set<string>): number => {
    const near = new Set([...mine].flatMap((p) => (cat.plays.get(p) ?? []).map((l) => l.course)));
    return [...near].filter((x) => x.status === "published" && x.learn.length > 0 && x.learn.every((l) => mine.has(l.play))).length;
  };
  const got = new Map(badges.map((x) => [x.m, x.n]));
  const by = new Map(totals.map((t) => [t.member_id, t]));
  const yesterday = twDay(c.ms - 86_400_000);
  return {
    people: ids.map((id): LearnRecord => {
      const t = by.get(id);
      return { id, seconds: t?.seconds ?? 0, lessons: t?.lessons ?? 0, courses: courses(plays.get(id) ?? new Set()), days: t?.days ?? 0, streak: t && t.last_day >= yesterday ? t.streak : 0, best: t?.best_streak ?? 0, lastDay: t?.last_day ?? "", badges: got.get(id) ?? 0 };
    }),
  };
}

const BOARDS: Record<string, string> = { member: "個人學習時數", center: "中心學習時數" };
/** GET /learning/boards/:board */
export async function learnBoard(c: Ctx): Promise<SuccessBoard> {
  const board = c.params["board"]!;
  const name = Object.hasOwn(BOARDS, board) ? BOARDS[board]! : notFound("這個榜");
  await viewerOf(c, c.q("viewer"));
  const span: RankSpan = (c.q("span") ?? "") in RANK_SPANS ? (c.q("span") as RankSpan) : "week";
  const to = twDay(c.ms);
  const from = spanFrom(span, to);
  const head = { board, name, unit: "seconds" as const, span, from, to };
  // 後台把排行榜關掉時，其他 App 也看不到。
  if (!(await c.settings("rank")).on) return { ...head, rows: [] };
  const [list, people] = await Promise.all([sums(c, span, from), peopleBook(c)]);
  const key = board === "member" ? (x: { id: string }) => (people.has(x.id) ? x.id : "") : (x: { id: string; unit: string }) => x.unit || (people.get(x.id)?.center?.id ?? "");
  const all = ranked(addUp(list.map((x) => ({ key: key(x), seconds: x.seconds }))));
  return { ...head, rows: all.slice(0, c.qn("top", 100, 1, 500)).map((x) => ({ place: x.place, id: x.id, score: x.seconds })) };
}
