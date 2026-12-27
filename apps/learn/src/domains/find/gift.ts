/** 幫我挑一個：從現在就能播的影音裡面隨便挑一個，沒看過的優先。能不能播只問 gate（docs/new/06-誰看得到.md），這裡不另外判斷。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { type FindGift, twDay } from "../../shared.ts";
import type { Course, Lesson } from "../catalog/index.ts";
import { shown } from "./heads.ts";
import { lessonTile } from "./tiles.ts";

const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
type Pile = (readonly [Course, Lesson[]])[];
const only = (list: Pile, ok: (l: Lesson) => boolean): Pile => list.map(([x, l]) => [x, l.filter(ok)] as const).filter(([, l]) => l.length);

/** GET /find/gift?not=教材,教材（剛剛挑過的，盡量不要再出現） */
export async function gift(c: Ctx): Promise<FindGift> {
  const me = c.viewer?.id;
  const [cat, g, { startPct }] = await Promise.all([c.catalog(), c.gate(), c.settings("learn")]);
  const open = only(shown(g, cat.list, twDay(c.ms)).map((x) => [x, x.learn] as const), (l) => !!l.media && !l.media.dead && g.lesson(l).open);
  if (!open.length) return { tile: null, head: null, why: "none" };
  // 打開就關掉的不算看過，和首頁「接著看」同一個標準。
  const had = new Set(me ? (await rows<{ play_id: string }>(c.watch, "SELECT play_id FROM watch WHERE member_id = ? AND (done_at IS NOT NULL OR pct >= ?)", me, startPct)).map((r) => r.play_id) : []);
  const left = only(open, (l) => !had.has(l.play));
  // 沒看過的優先；全部看過了就從看過的裡面挑，畫面會說「都看過了」。
  const from = left.length ? left : open;
  const not = new Set((c.q("not") ?? "").split(",").slice(0, 60));
  const other = only(from, (l) => !not.has(l.id));
  // 先挑課再挑教材：教材很多的那幾門才不會一直出現。
  const [x, list] = any(other.length ? other : from);
  return { tile: lessonTile(g, any(list), x), head: x.head, why: left.length ? "" : "seen" };
}
