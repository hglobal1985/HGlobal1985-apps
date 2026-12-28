/** 聊天室裡的附加功能：這個回答有沒有幫助、講師本人補充、收藏 AI 的回答。 */
import { ASK_ADD_MAX, type AskKind, type KeptAsk, askRoom } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { lessonPath } from "../social/talk.ts";
import { allOf, nameFor, rosterId } from "../people/who.ts";
import type { BankRow } from "./bank.ts";
import { type Row, rowsOf } from "./board.ts";
import { targetOf } from "./target.ts";

const bankOf = async (c: Ctx): Promise<BankRow> => (await row<BankRow>(c.db, "SELECT * FROM ask_bank WHERE id = ?", c.params["id"]!)) ?? notFound("這一題");
/** PUT /ask/vote/:id {good}：true 有、false 沒有、null 收回。 */
export async function voteBank(c: Ctx): Promise<{ vote: boolean | null }> {
  const x = await bankOf(c);
  const { good } = await c.body<{ good?: unknown }>();
  const vote = typeof good === "boolean" ? good : null;
  await write(c.db, [
    vote === null
      ? st(c.db, "DELETE FROM ask_votes WHERE bank_id = ? AND member_id = ?", x.id, c.me.id)
      : st(c.db, "INSERT INTO ask_votes (bank_id, member_id, good, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(bank_id, member_id) DO UPDATE SET good = ?3, at = ?4", x.id, c.me.id, Number(vote), c.now),
    // 直接照每個人說的重新數，連按、收回都不會算錯。
    st(c.db, "UPDATE ask_bank SET good = (SELECT COUNT(*) FROM ask_votes WHERE bank_id = ?1 AND good = 1), bad = (SELECT COUNT(*) FROM ask_votes WHERE bank_id = ?1 AND good = 0) WHERE id = ?1", x.id),
  ]);
  return { vote };
}
type Add = { id: string; text: string; by: string | null };
const putAdd = (c: Ctx, x: Add) => st(c.db, "UPDATE ask_bank SET add_text = ?, add_by = ? WHERE id = ?", x.text, x.by, x.id);
/** PUT /ask/add/:id {text}：講師本人（或超級管理員）補一句，接在 AI 的回答下面；空白＝拿掉。 */
export async function addBank(c: Ctx): Promise<{ add: string; undo: UndoInfo }> {
  const x = await bankOf(c);
  if (x.kind !== "person" || !(await targetOf(c, "person", x.target_id)).own) return fail(403, "forbidden", "只有講師本人可以補充");
  const text = String((await c.body<{ text?: unknown }>()).text ?? "").trim();
  if (text.length > ASK_ADD_MAX) return fail(400, "long", `最多 ${ASK_ADD_MAX} 個字`);
  const back = undoable(c, "ask.add", text ? "補充好了" : "補充拿掉了", { id: x.id, text: x.add_text, by: x.add_by } satisfies Add);
  await write(c.db, [putAdd(c, { id: x.id, text, by: text ? c.me.id : null }), audit(c, "ask.add", "ai", x.id, x.question.slice(0, 60)), back.stmt]);
  return { add: text, undo: back.undo };
}
export const undoAdd = async (c: Ctx, x: Add): Promise<void> => void (await write(c.db, [putAdd(c, x)]));

const MOST = 300;
/** PUT /ask/keep/:id {on, kind, at}：收藏那一題（收的時候的樣子）。kind、at＝在哪裡看到的，看不到的不可以收。 */
export async function keepAsk(c: Ctx): Promise<{ kept: boolean }> {
  const id = c.params["id"]!;
  const b = await c.body<{ on?: unknown; kind?: unknown; at?: unknown }>();
  if (b.on !== true) {
    await run(c.db, "DELETE FROM ask_keeps WHERE member_id = ? AND ask_id = ?", c.me.id, id);
    return { kept: false };
  }
  const t = await targetOf(c, String(b.kind ?? ""), String(b.at ?? ""));
  const r = await row<Row>(c.db, "SELECT * FROM asks WHERE id = ? AND state = 'done'", id);
  if (!r || r.kind !== t.kind || !t.ids.includes(r.target_id) || (t.off && !t.own && r.member_id !== c.me.id)) return notFound("這一題");
  const [x] = await rowsOf(c, t, [r]);
  const had = await row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM ask_keeps WHERE member_id = ?", c.me.id);
  if ((had?.n ?? 0) >= MOST) return fail(409, "full", `最多收藏 ${MOST} 個回答，請先拿掉幾個`);
  await run(c.db, "INSERT OR IGNORE INTO ask_keeps (member_id, ask_id, kind, target_id, question, answer, at) VALUES (?, ?, ?, ?, ?, ?, ?)", c.me.id, id, r.kind, t.kind === "lesson" ? String(b.at) : r.target_id, x!.question, x!.answer, c.now);
  return { kept: true };
}
/** GET /ask/kept：我收藏的 AI 回答，新的在前。 */
export async function keptAsks(c: Ctx): Promise<{ items: KeptAsk[] }> {
  const [list, cat] = await Promise.all([
    rows<{ ask_id: string; kind: AskKind; target_id: string; question: string; answer: string; at: string }>(c.db, "SELECT * FROM ask_keeps WHERE member_id = ? ORDER BY at DESC LIMIT 300", c.me.id),
    c.catalog(),
  ]);
  const people = [...new Set(list.filter((x) => x.kind === "person").map((x) => x.target_id))].flatMap((id) => allOf(cat, id).slice(0, 1).map((p) => ({ id, p })));
  const cards = people.length ? await c.roster.cards(people.map((x) => rosterId(x.p))).catch(() => new Map<string, never>()) : new Map<string, never>();
  const names = new Map(people.map((x) => [x.id, { name: `AI ${nameFor(cards.get(rosterId(x.p)) ?? null, x.p)}`, path: askRoom(x.p.id) }]));
  const where = (kind: AskKind, id: string): { name: string; path: string } => {
    const l = kind === "lesson" ? cat.lessons.get(id) : null;
    const x = kind === "course" ? cat.courses.get(id) : null;
    return names.get(id) ?? (l ? { name: l.title, path: lessonPath(l) } : x ? { name: x.title, path: x.path } : { name: "已經拿掉的內容", path: "" });
  };
  return { items: list.map((x) => ({ id: x.ask_id, kind: x.kind, ...where(x.kind, x.target_id), question: x.question, answer: x.answer, at: x.at })) };
}
