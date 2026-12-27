/**
 * 「付費馬上轉」：每天的免費額度用完以後，杜杜龍看過最高金額、同意了才會用錢接著轉。
 * 兩步：先報價（這幾支最多要多少），十五分鐘內同一個人帶著同一個金額按同意；同意後 24 小時內有效，用到上限就停。
 */
import { type SpeechGrant, type SpeechQuote, aiModel, neuronsUsd } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import { spendStop } from "../../kernel/spend.ts";
import { modelFor, monthOver } from "../ai/gate.ts";
import { itemOf } from "./hear.ts";
import { chosen, minutesOf } from "./pick.ts";
import { countHave, lessonsBySrc } from "./src.ts";
import { type Row, haveOf } from "./store.ts";
import { queueSpeech } from "./work.ts";
import { soundFiles } from "./youtube.ts";

const ACCEPT_MS = 15 * 60_000;
const LIVE_MS = 24 * 3600_000;
type Grant = { id: string; by_id: string; status: string; files: number; minutes: number; max_neurons: number; used: number; created_at: string; until_at: string };
const toGrant = (g: Grant): SpeechGrant => ({ id: g.id, files: g.files, minutes: g.minutes, usd: neuronsUsd(g.max_neurons), usedUsd: neuronsUsd(g.used), until: g.until_at });
/** 現在有效的那一份同意；開關關掉就不能用了。 */
export const openGrant = async (b: Base): Promise<SpeechGrant | null> => {
  if (await spendStop(b, "ai")) return null;
  const g = await row<Grant>(b.db, "SELECT * FROM ai_grants WHERE status = 'active' AND until_at > ? ORDER BY approved_at DESC LIMIT 1", b.now);
  return g && toGrant(g);
};

/** 開關關著就說清楚去哪裡打開。 */
const mustPay = async (c: Ctx): Promise<void> => {
  const stop = await spendStop(c, "ai");
  if (stop) fail(409, "spend_off", stop);
};
export async function quote(c: Ctx): Promise<SpeechQuote> {
  await mustPay(c);
  const list = await chosen(c, await c.body());
  if (!list.length) return fail(400, "empty", "沒有選到任何影片");
  const [had, cat, model] = await Promise.all([
    rows<Pick<Row, "src" | "state" | "parts" | "have_json">>(c.db, "SELECT src, state, parts, have_json FROM transcripts WHERE src IN (SELECT value FROM json_each(?))", JSON.stringify(list)), c.catalog(), modelFor(c, "transcribe"),
  ]);
  const by = new Map(had.map((r) => [r.src, r]));
  const using = lessonsBySrc(cat);
  const left = list.filter((src) => by.get(src)?.state !== "done");
  if (!left.length) return fail(400, "done", "這幾支都已經轉好了，不用付費");
  // 還沒拿到聲音的 YouTube 影片不報：沒有聲音就不能轉，花錢也不會比較快。
  const sounds = await soundFiles(c);
  const todo = left.filter((src) => !src.startsWith("yt:") || sounds.has(src.slice(3)));
  if (!todo.length) return fail(400, "mute", "還沒拿到這幾支影片的聲音，花錢也不會比較快；拿到聲音就會自動開始轉");
  const minutes = todo.reduce((n, src) => n + Math.max(1, minutesOf(using.get(src), by.get(src)) - countHave(haveOf(by.get(src) ?? null))), 0);
  // 影片長度是估的，多留一成；真的用多少才算多少，用不完的不會扣。
  const neurons = Math.ceil(minutes * 1.1 * (aiModel(model)?.neurons?.minute ?? 47));
  const [cap, over] = [(await c.settings("ai")).monthUsd, neuronsUsd(await monthOver(c))];
  const usd = neuronsUsd(neurons);
  if (over + usd > cap) return fail(400, "month", `這幾支最多要 US$${usd.toFixed(2)}，加上這個月已經用的 US$${over.toFixed(2)}，會超過每月上限 US$${cap}。請少選幾支，或到「AI 中心」改上限`);
  const id = newId("ag");
  await write(c.db, [
    // 報了價沒按同意的舊單子順手收掉。
    st(c.db, "DELETE FROM ai_grant_items WHERE grant_id IN (SELECT id FROM ai_grants WHERE status = 'quoted' AND created_at < ?)", new Date(c.ms - LIVE_MS).toISOString()),
    st(c.db, "DELETE FROM ai_grants WHERE status = 'quoted' AND created_at < ?", new Date(c.ms - LIVE_MS).toISOString()),
    st(c.db, "INSERT INTO ai_grants (id, by_id, status, files, minutes, max_neurons, created_at) VALUES (?, ?, 'quoted', ?, ?, ?, ?)", id, c.me.id, todo.length, minutes, neurons, c.now),
    st(c.db, "INSERT INTO ai_grant_items (item, grant_id) SELECT value, ?2 FROM json_each(?1)", JSON.stringify(todo.map((src) => itemOf(src))), id),
  ]);
  return { id, files: todo.length, minutes, usd, skip: list.length - left.length, mute: left.length - todo.length };
}
export async function approve(c: Ctx): Promise<{ grant: SpeechGrant }> {
  await mustPay(c);
  const b = await c.body<{ id?: unknown; usd?: unknown }>();
  const g = await row<Grant>(c.db, "SELECT * FROM ai_grants WHERE id = ? AND status = 'quoted'", String(b.id ?? ""));
  if (!g || g.by_id !== c.me.id || c.ms - Date.parse(g.created_at) > ACCEPT_MS) return fail(409, "old", "這份報價過期了，請重新看一次金額");
  if (Number(b.usd) !== neuronsUsd(g.max_neurons)) return fail(409, "amount", "金額和剛才看到的不一樣，請重新看一次");
  const items = await rows<{ item: string }>(c.db, "SELECT item FROM ai_grant_items WHERE grant_id = ?", g.id);
  const until = new Date(c.ms + LIVE_MS).toISOString();
  await write(c.db, [
    st(c.db, "UPDATE ai_grants SET status = 'active', approved_at = ?, until_at = ? WHERE id = ? AND status = 'quoted'", c.now, until, g.id),
    audit(c, "speech.pay", "speech", g.id, `最多 US$${neuronsUsd(g.max_neurons).toFixed(2)}，${g.files} 支、${g.minutes} 分鐘`),
  ]);
  await queueSpeech(c, items.map((x) => x.item.slice(itemOf("").length)), { lane: "batch", by: c.me.id, first: true });
  return { grant: toGrant({ ...g, until_at: until }) };
}
/** 先不付了：已經用掉的算數，剩下的取消。 */
export async function cancel(c: Ctx): Promise<{ ok: true }> {
  await write(c.db, [st(c.db, "UPDATE ai_grants SET status = 'done' WHERE status = 'active'"), audit(c, "speech.unpay", "speech", "", "")]);
  return { ok: true };
}
