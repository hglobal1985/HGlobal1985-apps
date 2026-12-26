/** 在這門課裡找一句話：哪一筆教材的第幾秒講過（GET /courses/:id/said?q=）。只找他打得開的。 */
import type { SaidLine } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { notFound } from "../../kernel/http.ts";
import { spotsOf } from "../speech/find.ts";
import { srcOf } from "../speech/src.ts";
import { hasText, readySet } from "../speech/store.ts";

const MOST = 40;
/** 同一筆教材最多幾句，才不會整頁都是同一支。 */
const EACH = 5;
export async function saidHere(c: Ctx): Promise<{ lines: SaidLine[] }> {
  const q = (c.q("q") ?? "").trim().slice(0, 40);
  const x = (await c.catalog()).courses.get(c.params["id"]!) ?? notFound("這門課");
  if (!q) return { lines: [] };
  const [g, ready] = await Promise.all([c.gate(), readySet(c)]);
  if (!g.course(x, true).open) return { lines: [] };
  const mine = [...x.items, ...x.full].filter((l) => l.media && hasText(ready, l) && g.lesson(l, true).open);
  if (!mine.length) return { lines: [] };
  const spots = await spotsOf(c, q, MOST * 4, [...new Set(mine.map(srcOf))]);
  const lines = mine.flatMap((l) => spots.filter((s) => s.src === srcOf(l) && s.sec >= Math.floor(l.start ?? 0) && (l.end === null || s.sec < l.end)).slice(0, EACH).map((s): SaidLine => ({ lesson: l.id, sec: s.sec, text: s.text })));
  return { lines: lines.slice(0, MOST) };
}
