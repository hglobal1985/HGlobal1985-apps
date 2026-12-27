/** 幫我挑一門：從現在就能播、還沒看過的影音裡面隨便挑一個。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { type FindGift, twDay } from "../../shared.ts";
import type { Course, Lesson } from "../catalog/index.ts";
import { shown } from "./heads.ts";
import { lessonTile } from "./tiles.ts";

const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** GET /find/gift?not=教材,教材（剛剛挑過的，盡量不要再出現） */
export async function gift(c: Ctx): Promise<FindGift> {
  const me = c.viewer?.id;
  const [cat, g, { startPct }] = await Promise.all([c.catalog(), c.gate(), c.settings("learn")]);
  // 打開就關掉的不算看過，和首頁「接著看」同一個標準。
  const had = new Set(me ? (await rows<{ play_id: string }>(c.watch, "SELECT play_id FROM watch WHERE member_id = ? AND (done_at IS NOT NULL OR pct >= ?)", me, startPct)).map((r) => r.play_id) : []);
  const open = shown(g, cat.list, twDay(c.ms)).map((x) => [x, x.learn.filter((l) => l.media && !l.media.dead && g.lesson(l).open)] as const).filter(([, l]) => l.length);
  if (!open.length) return { tile: null, course: "", why: "none" };
  const left = open.map(([x, l]) => [x, l.filter((y) => !had.has(y.play))] as [Course, Lesson[]]).filter(([, l]) => l.length);
  if (!left.length) return { tile: null, course: "", why: "seen" };
  const not = new Set((c.q("not") ?? "").split(",").slice(0, 60));
  const other = left.map(([x, l]) => [x, l.filter((y) => !not.has(y.id))] as [Course, Lesson[]]).filter(([, l]) => l.length);
  // 先挑課再挑教材：教材很多的那幾門才不會一直出現。
  const [x, list] = any(other.length ? other : left);
  return { tile: lessonTile(g, any(list), x), course: x.title, why: "" };
}
