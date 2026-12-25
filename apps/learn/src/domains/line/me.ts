/** 這個 LINE 綁定的是哪一位、他的雲端檔案和檔案的網址、後台改過的回覆文字。 */
import { type Card, type LineReplyKey, lineReply } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows } from "../../kernel/db.ts";
import { babyName } from "./words.ts";

/** card 是 null＝會員中心這次沒回答：稱呼先不寫、網址用不帶編號的，不可以當成「不能用」。 */
export type Me = { id: string; menu: string; card: Card | null; hello: string; space: string };
export async function meOf(b: Base, origin: string, line: string): Promise<Me | null> {
  const r = await row<{ member_id: string; menu_id: string }>(b.db, "SELECT member_id, menu_id FROM line_binds WHERE line_id = ?", line);
  if (!r) return null;
  const card = await b.roster.card(r.member_id).catch(() => null);
  return { id: r.member_id, menu: r.menu_id, card, hello: babyName(card?.name ?? ""), space: card?.code ? `${origin}/${card.code}/LINE` : `${origin}/me/space?openExternalBrowser=1` };
}
/** 這幾個檔案自己的網址（最多 10 個，照給的順序；已經刪掉的不列）。網址乾乾淨淨，不加任何參數。 */
export async function fileUrls(b: Base, origin: string, me: Pick<Me, "id" | "card">, ids: readonly string[]): Promise<string[]> {
  const list = await rows<{ id: string; code: string }>(b.db, "SELECT id, code FROM locker_files WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL", me.id, JSON.stringify(ids.slice(0, 10)));
  const by = new Map(list.map((x) => [x.id, x.code]));
  return ids.slice(0, 10).flatMap((id) => (by.has(id) ? [me.card?.code && by.get(id) ? `${origin}/${me.card.code}/${by.get(id)}` : `${origin}/f/${id}`] : []));
}
/** 固定的回覆文字（後台可以改）。 */
export const textFor = async (b: Base, key: LineReplyKey, vars: Record<string, string | number> = {}): Promise<string> => lineReply((await b.settings("line")).replies, key, { 儲存櫃: "雲端檔案", ...vars });
export const undoDays = async (b: Base): Promise<number> => (await b.settings("line")).undoDays;
