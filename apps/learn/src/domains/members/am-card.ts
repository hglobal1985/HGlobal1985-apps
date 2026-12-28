/**
 * 自己的 Am-Card 行動條碼：看、存、拿掉。圖是從截圖裁下來的原圖，只給本人；
 * 裡面的字（text）用來認「掃到這一張是哪一位」，一張只認一位。
 * 夫妻是同一張：一位上傳，另一半就直接用那一張；別人掃到會請他選是哪一位（杜杜龍 2026-12-28）。
 */
import { AM_TEXT_MAX, type AmCard, amCardWhy, isAmCardImg } from "../../../../../packages/shared/src/am-card.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, type Stmt, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { del, get, put, type Routes } from "../../kernel/router.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";

type Kept = { img: string | null; text: string };
const out = (k: Kept): AmCard => ({ img: k.img, bound: !!k.img && !!k.text });
const kept = async (c: Ctx): Promise<Kept> => {
  const r = await row<Kept>(c.db, "SELECT img, text FROM am_cards WHERE member_id = ?", c.me.id);
  return r?.img ? r : { img: null, text: "" };
};
/** 給他看的：自己的優先；沒有上傳就用另一半的。 */
async function mine(c: Ctx): Promise<AmCard> {
  const own = await kept(c);
  if (own.img || !c.me.spouse) return out(own);
  const theirs = await row<Kept>(c.db, "SELECT img, text FROM am_cards WHERE member_id = ?", c.me.spouse);
  return theirs?.img ? { ...out(theirs), shared: true } : out(own);
}
const uploadedBy = async (c: Ctx, text: string): Promise<string[]> => (text ? (await rows<{ id: string }>(c.db, "SELECT member_id AS id FROM am_cards WHERE text = ? AND img IS NOT NULL", text)).map((r) => r.id) : []);
/** 掃到這一張是誰；夫妻會有兩位（另一半自己傳了別張的不算）。刪除帳號、停用的不算。 */
export async function cardOwners(c: Ctx, text: string): Promise<string[]> {
  const ids = await uploadedBy(c, text.trim());
  if (!ids.length) return [];
  const cards = await c.roster.cards(ids);
  const other = ids.flatMap((id) => cards.get(id)?.spouse ?? []).filter((id) => !ids.includes(id));
  const has = other.length ? new Set((await rows<{ id: string }>(c.db, "SELECT member_id AS id FROM am_cards WHERE member_id IN (SELECT value FROM json_each(?)) AND img IS NOT NULL", JSON.stringify(other))).map((r) => r.id)) : new Set<string>();
  const all = [...ids, ...other.filter((id) => !has.has(id))];
  const now = await c.roster.cards(all);
  return all.filter((id) => now.get(id)?.state === "ok");
}
const set = (c: Ctx, k: Kept): Stmt =>
  k.img === null
    ? st(c.db, "DELETE FROM am_cards WHERE member_id = ?", c.me.id)
    : st(c.db, "INSERT INTO am_cards (member_id, text, img, at) VALUES (?, ?, ?, ?) ON CONFLICT (member_id) DO UPDATE SET text = excluded.text, img = excluded.img, at = excluded.at", c.me.id, k.text, k.img, c.now);
async function save(c: Ctx, k: Kept, label: string): Promise<AmCard & { undo: UndoInfo }> {
  const { stmt, undo } = undoable(c, "members.am-card", label, await kept(c));
  await write(c.db, [set(c, k), stmt]);
  return { ...(k.img ? out(k) : await mine(c)), undo };
}
/** 收到的字能不能用；另一位（不是另一半）已經用了同一張就不認，圖照樣放得上去。 */
async function textOf(c: Ctx, v: unknown): Promise<string> {
  const text = typeof v === "string" && v.length <= AM_TEXT_MAX ? v.trim() : "";
  if (!text || amCardWhy(text)) return "";
  return (await uploadedBy(c, text)).some((id) => id !== c.me.id && id !== c.me.spouse) ? "" : text;
}
export const undoAmCard = async (c: Ctx, was: Partial<Kept>): Promise<void> => {
  const text = await textOf(c, was.text);
  await write(c.db, [set(c, { img: was.img ?? null, text })]);
};

export const amCardRoutes: Routes = [
  get("/members/am-card", "member", mine),
  put("/members/am-card", "member", async (c: Ctx) => {
    const { img, text } = await c.body<{ img?: unknown; text?: unknown }>();
    return isAmCardImg(img) ? save(c, { img, text: await textOf(c, text) }, "Am-Card 的 QR code 放好了") : fail(400, "bad_image", "這張圖不能用，請換一張截圖");
  }),
  // 以前只存了圖的：手機把字讀出來補上，圖一點都不動。
  put("/members/am-card/text", "member", async (c: Ctx) => {
    const [now, text] = [await kept(c), await textOf(c, (await c.body<{ text?: unknown }>()).text)];
    if (!now.img || now.text || !text) return mine(c);
    await write(c.db, [st(c.db, "UPDATE am_cards SET text = ? WHERE member_id = ?", text, c.me.id)]);
    return out({ ...now, text });
  }),
  del("/members/am-card", "member", (c: Ctx) => save(c, { img: null, text: "" }, "已拿掉 Am-Card 的 QR code")),
];
