/** 「問 AI」的名單裡，每個人自己釘選的那幾位（最多五位）。名單怎麼排在前台（shared/asks.ts 的 aiOrder）。 */
import { AI_PIN_MAX, type AskRank } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Catalog } from "../catalog/index.ts";
import { askAll } from "../find/people.ts";
import { allOf } from "../people/who.ts";
import { askTalks } from "./mine.ts";

export type Pins = Map<string, string>;
export const pinsOf = async (c: Ctx, me: string): Promise<Pins> =>
  new Map((await rows<{ id: string; at: string }>(c.db, "SELECT target_id AS id, at FROM ask_pins WHERE member_id = ?", me)).map((x) => [x.id, x.at]));
/** 同一位可能有好幾種寫法、合併過的舊編號：哪一個釘過都算。 */
const spellings = (cat: Catalog, id: string): string[] => [id, ...allOf(cat, id).map((p) => p.id)];
export function pinned<T extends { id: string } & AskRank>(cat: Catalog, list: readonly T[], pins: Pins): T[] {
  if (!pins.size) return [...list];
  return list.map((x) => {
    const at = spellings(cat, x.id).map((id) => pins.get(id)).find(Boolean);
    return at ? { ...x, pin: at } : x;
  });
}
/** PUT /ask/pin/:id {on}。 */
export async function pinAsk(c: Ctx): Promise<{ pinned: boolean }> {
  const id = c.params["id"]!;
  const { on } = await c.body<{ on?: unknown }>();
  const [cat, pins] = await Promise.all([c.catalog(), pinsOf(c, c.me.id)]);
  const same = [...new Set(spellings(cat, id))];
  const drop = st(c.db, "DELETE FROM ask_pins WHERE member_id = ? AND target_id IN (SELECT value FROM json_each(?))", c.me.id, JSON.stringify(same));
  if (on !== true) {
    await write(c.db, [drop]);
    return { pinned: false };
  }
  if (!allOf(cat, id).length) return notFound("這一位");
  // 只算名單上看得到的：本人關掉了、分享收起來的不佔位置，不然會滿了卻沒有地方取消。
  const shown = pinned(cat, await askAll(c, await askTalks(c, c.me.id)), pins).filter((x) => x.pin && !same.includes(x.id));
  if (shown.length >= AI_PIN_MAX) return fail(400, "pin_full", `最多釘選 ${AI_PIN_MAX} 位，請先取消一位`);
  await write(c.db, [drop, st(c.db, "INSERT INTO ask_pins (member_id, target_id, at) VALUES (?, ?, ?)", c.me.id, id, c.now)]);
  return { pinned: true };
}
