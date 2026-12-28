/** 自己的 Am-Card 行動條碼：看、存、拿掉。存的是從截圖裁下來的原圖，只給本人。 */
import { type AmCard, isAmCardImg } from "../../../../../packages/shared/src/am-card.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, st, type Stmt, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { del, get, put, type Routes } from "../../kernel/router.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";

const mine = async (c: Ctx): Promise<AmCard> => ({ img: (await row<{ img: string | null }>(c.db, "SELECT img FROM am_cards WHERE member_id = ?", c.me.id))?.img ?? null });
const set = (c: Ctx, img: string | null): Stmt =>
  img === null
    ? st(c.db, "DELETE FROM am_cards WHERE member_id = ?", c.me.id)
    : st(c.db, "INSERT INTO am_cards (member_id, text, img, at) VALUES (?, '', ?, ?) ON CONFLICT (member_id) DO UPDATE SET text = '', img = excluded.img, at = excluded.at", c.me.id, img, c.now);
async function save(c: Ctx, img: string | null, label: string): Promise<AmCard & { undo: UndoInfo }> {
  const { stmt, undo } = undoable(c, "members.am-card", label, await mine(c));
  await write(c.db, [set(c, img), stmt]);
  return { img, undo };
}
export const undoAmCard = async (c: Ctx, was: AmCard): Promise<void> => void (await write(c.db, [set(c, was.img ?? null)]));

export const amCardRoutes: Routes = [
  get("/members/am-card", "member", mine),
  put("/members/am-card", "member", async (c: Ctx) => {
    const { img } = await c.body<{ img?: unknown }>();
    return isAmCardImg(img) ? save(c, img, "Am-Card 的 QR code 放好了") : fail(400, "bad_image", "這張圖不能用，請換一張截圖");
  }),
  del("/members/am-card", "member", (c: Ctx) => save(c, null, "已拿掉 Am-Card 的 QR code")),
];
