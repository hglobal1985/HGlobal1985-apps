/** 後台「溝通 › 聊天」：誰可以代表寰宇總部回訊息（分「看和回覆」「群發」兩個開關）、個人群發的門檻、哪些中心一開始就顯示「會後會」。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { audit } from "../../kernel/audit.ts";
import { write } from "../../kernel/db.ts";
import { ranksOf, unitById } from "../../kernel/org.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import { type Routes, get, put } from "../../kernel/router.ts";
import { fail } from "../../kernel/http.ts";
import type { ChatAdmin } from "../../shared.ts";
import { type Seat, picked, secretaries, setSecretaries, supers } from "./hq.ts";
import { centersList } from "../centers/data.ts";
import { mustMember, peersOf } from "./people.ts";

async function page(c: Ctx): Promise<ChatAdmin> {
  const [chosen, now, top, chat, centers, ranks] = await Promise.all([picked(c), secretaries(c, true), supers(c), loadSetting(c, "chat"), centersList(c), ranksOf(c)]);
  const peers = await peersOf(c, [...now.map((x) => x.id), ...top]);
  const { amgUnits, bcRank, bcPerDay } = chat.value;
  return {
    secretaries: now.flatMap(({ id, read, send }) => (peers.has(id) ? [{ ...peers.get(id)!, read, send }] : [])), auto: !chosen.length,
    supers: top.flatMap((id) => peers.get(id) ?? []),
    amg: { units: amgUnits, ver: chat.ver }, centers: centers.filter((u) => u.kind === "center").map(({ id, name }) => ({ id, name })),
    bc: { rank: bcRank, perDay: bcPerDay }, ranks: [...ranks].sort((x, y) => x.level - y.level).map(({ code, name }) => ({ code, name })),
  };
}
/**
 * 換名單或改開關：按了就生效。會員看到的永遠是「寰宇總部」，換人以後原本的對話都還在。
 * people＝整份名單和兩個開關；ids＝還開著舊畫面的人送來的，本來就在的人照原本的開關。
 */
async function saveSecretaries(c: Ctx): Promise<ChatAdmin & { undo: UndoInfo }> {
  const { ids, people } = await c.body<{ ids?: unknown; people?: unknown }>();
  const [before, now] = await Promise.all([picked(c), secretaries(c, true)]);
  const raw = Array.isArray(people) ? (people as (Partial<Seat> | null)[]) : (Array.isArray(ids) ? ids : []).map((id: unknown): Partial<Seat> => now.find((x) => x.id === id) ?? { id: id as string, read: true, send: true });
  const list = new Map<string, Seat>();
  for (const x of raw) if (typeof x?.id === "string" && x.id) list.set(x.id, { id: x.id, read: x.read !== false, send: x.send !== false });
  for (const id of list.keys()) if (!now.some((x) => x.id === id)) await mustMember(c, id);
  await setSecretaries(c, [...list.values()]);
  const back = undoable(c, "chat.secretaries", "已改寰宇總部的人", { list: before });
  await write(c.db, [back.stmt, audit(c, "chat.secretaries", "chat", "", `可以代表寰宇總部的人改成 ${list.size} 位`)]);
  return { ...(await page(c)), undo: back.undo };
}
/** 用自己的名義群發：要到哪個獎銜、一天幾次。 */
async function saveBc(c: Ctx): Promise<ChatAdmin & { undo: UndoInfo }> {
  const { rank, perDay, ver } = await c.body<{ rank?: unknown; perDay?: unknown; ver?: number }>();
  if (!(await ranksOf(c)).some((x) => x.code === rank)) return fail(400, "bad_rank", "找不到這個獎銜，請從清單裡選");
  if (!Number.isInteger(perDay) || Number(perDay) < 1 || Number(perDay) > 50) return fail(400, "bad_number", "一天的次數要在 1 到 50 之間");
  const { undo } = await saveSetting(c, "chat", { bcRank: rank, bcPerDay: perDay }, ver, "已改個人群發的規則");
  return { ...(await page(c)), undo };
}
async function saveAmg(c: Ctx): Promise<ChatAdmin & { undo: UndoInfo }> {
  const { units, ver } = await c.body<{ units?: unknown; ver?: number }>();
  const list = (Array.isArray(units) ? units : []).filter((x): x is string => typeof x === "string");
  for (const id of list) if (!(await unitById(c, id))) return fail(400, "bad_unit", "找不到這個中心，請從清單裡選");
  const { undo } = await saveSetting(c, "chat", { amgUnits: list }, ver, "已改會後會中心");
  return { ...(await page(c)), undo };
}
export const adminRoutes: Routes = [get("/admin/chat", "page:chat", page), put("/admin/chat/secretaries", "page:chat", saveSecretaries), put("/admin/chat/bc", "page:chat", saveBc), put("/admin/chat/amg", "page:chat", saveAmg)];
