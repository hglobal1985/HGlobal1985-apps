/** 自己的 Am-Card 行動條碼：看、存、拿掉。條碼裡的字只給本人；別人掃到時用它找是哪一位（pass.ts）。 */
import { type AmCard, amCardWhy } from "../../../../../packages/shared/src/am-card.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, type Stmt, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { del, get, put, type Routes } from "../../kernel/router.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";

const mine = async (c: Ctx): Promise<AmCard> => ({ text: (await row<{ text: string }>(c.db, "SELECT text FROM am_cards WHERE member_id = ?", c.me.id))?.text ?? null });
const set = (c: Ctx, text: string | null): Stmt =>
  text === null
    ? st(c.db, "DELETE FROM am_cards WHERE member_id = ?", c.me.id)
    : st(c.db, "INSERT INTO am_cards (member_id, text, at) VALUES (?, ?, ?) ON CONFLICT (member_id) DO UPDATE SET text = excluded.text, at = excluded.at", c.me.id, text, c.now);
async function save(c: Ctx, text: string | null, label: string): Promise<AmCard & { undo: UndoInfo }> {
  const { stmt, undo } = undoable(c, "members.am-card", label, await mine(c));
  await write(c.db, [set(c, text), stmt]);
  return { text, undo };
}
export const undoAmCard = async (c: Ctx, was: AmCard): Promise<void> => void (await write(c.db, [set(c, was.text)]));

/** 這個條碼是誰上傳的（夫妻共用同一張卡會有兩位）。 */
export const byAmCard = async (c: Ctx, text: string): Promise<string[]> =>
  text ? (await rows<{ member_id: string }>(c.db, "SELECT member_id FROM am_cards WHERE text = ? LIMIT 10", text)).map((r) => r.member_id) : [];

export const amCardRoutes: Routes = [
  get("/members/am-card", "member", mine),
  put("/members/am-card", "member", async (c: Ctx) => {
    const b = await c.body<{ text?: unknown }>();
    const text = typeof b.text === "string" ? b.text : "";
    const why = amCardWhy(text);
    return why ? fail(400, "bad_code", why) : save(c, text, "Am-Card 的 QR code 放好了");
  }),
  del("/members/am-card", "member", (c: Ctx) => save(c, null, "已拿掉 Am-Card 的 QR code")),
];
