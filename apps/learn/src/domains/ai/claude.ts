/**
 * 【全站唯一出口】所有 Claude 都從 callClaude 出去：只在 Claude 模式送、記下花費；
 * 額度用完或金鑰不對就自動改用 Cloudflare（後台「AI 中心」看得到原因），之後每天試一次，恢復了自動換回來。
 */
import Anthropic from "@anthropic-ai/sdk";
import { CLAUDE_MODEL, CLAUDE_PROBE, type SettingValue, claudeMicro } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { run, st } from "../../kernel/db.ts";
import { net } from "../../kernel/net.ts";
import { bump } from "../../kernel/versions.ts";
import { AiFailed, AiStopped } from "./gate.ts";

type AiRules = SettingValue<"ai">;
export type Image = { bytes: Uint8Array; type: string };
/** model＝要用哪一個 Claude（不寫＝CLAUDE_MODEL）；spent＝這一次花了多少（百萬分之一美元），有自己上限的工作（校稿）拿去記。 */
export type Ask = { system?: string; prompt: string; maxTokens: number; images?: Image[]; model?: string; spent?: (micro: number) => void };
const IMAGES = /^image\/(jpeg|png|gif|webp)$/;
export const base64 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
/** 官方沒有「餘額不足」專用的錯誤，只能看訊息。 */
const outOfCredit = (status: number | undefined, msg: string) => (status === 400 || status === 402 || status === 403) && /credit balance|billing|insufficient|purchase credits/i.test(msg);

async function send(b: Base, model: string, o: Ask, effort: AiRules["effort"]): Promise<{ text: string; input: number; output: number; refused: boolean }> {
  const client = new Anthropic({ apiKey: b.env.ANTHROPIC_API_KEY, maxRetries: 2, fetch: (url, init) => net.fetch(String(url), init as RequestInit) });
  const pics = (o.images ?? []).filter((i) => IMAGES.test(i.type) && i.bytes.length);
  const msg = await client.beta.messages.create({
    model,
    // 思考也算在 max_tokens 裡：多留空間，答案才不會被截斷。
    max_tokens: o.maxTokens + 4000,
    ...(o.system ? { system: o.system } : {}),
    output_config: { effort },
    // 安全審查誤擋時由對方自動換備用模型重做（只有 Sonnet 有）。
    ...(model === CLAUDE_MODEL ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    messages: [{ role: "user", content: [...pics.map((i): Anthropic.Beta.BetaImageBlockParam => ({ type: "image", source: { type: "base64", media_type: i.type as "image/jpeg", data: base64(i.bytes) } })), { type: "text", text: o.prompt }] }],
  });
  const u = msg.usage;
  return { text: msg.content.map((x) => (x.type === "text" ? x.text : "")).join(""), input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens ?? 0, refused: msg.stop_reason === "refusal" };
}

export const spendMonth = (b: Pick<Base, "ms">): string => new Date(b.ms).toISOString().slice(0, 7);
/** 現在能不能用 Claude（有金鑰、而且是 Claude 模式）。 */
export const claudeOn = async (b: Base): Promise<boolean> => !!b.env.ANTHROPIC_API_KEY && (await b.settings("ai")).mode === "claude";

export async function callClaude(b: Base, o: Ask): Promise<string> {
  if (!(await claudeOn(b))) throw new AiStopped("現在不使用 Claude", "mode");
  const { effort } = await b.settings("ai");
  const model = o.model ?? CLAUDE_MODEL;
  let out: Awaited<ReturnType<typeof send>>;
  try {
    out = await send(b, model, o, effort);
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? (e.status as number | undefined) : undefined;
    const msg = String((e as Error)?.message ?? e);
    const why = status === 401 ? "金鑰不正確，請到 Cloudflare 後台更新" : outOfCredit(status, msg) ? "Claude 的額度用完了" : "";
    if (!why) throw new AiFailed(`Claude 沒有回應${status ? `（${status}）` : ""}：${msg.slice(0, 200)}`);
    await patchAi(b, { mode: "cloudflare", offAt: b.now, offWhy: why });
    throw new AiStopped(`${why}，已經自動改用 Cloudflare`, "mode");
  }
  const micro = claudeMicro(model, out.input, out.output);
  o.spent?.(micro);
  if (micro) await run(b.db, "INSERT INTO ai_spend (month, micro_usd) VALUES (?1, ?2) ON CONFLICT(month) DO UPDATE SET micro_usd = micro_usd + ?2", spendMonth(b), micro);
  if (out.refused || !out.text.trim()) throw new AiFailed("AI 這次沒有回答，請再試一次");
  return out.text;
}

/** 系統自己改 AI 設定（自動換走、換回來）：只動給的欄位，馬上全站生效。 */
export async function patchAi(b: Base, change: Partial<AiRules>): Promise<void> {
  const now = await b.settings("ai");
  await b.db.batch([
    st(b.db, "INSERT INTO settings (key, value_json, ver, updated_at, by_id) VALUES ('ai', ?1, 1, ?2, '') ON CONFLICT(key) DO UPDATE SET value_json = json_patch(value_json, ?3), ver = ver + 1, updated_at = ?2, by_id = ''", JSON.stringify({ ...now, ...change }), b.now, JSON.stringify(change)),
    bump(b.db, "settings"),
  ]);
  b.fresh = true;
}
/** 每天試一次：只有被系統自動換走的才試，成功就換回 Claude。杜杜龍自己切換的不會自動回來。 */
export async function probeClaude(b: Base): Promise<string> {
  const r = await b.settings("ai");
  if (r.mode !== "cloudflare" || !r.offAt || !r.autoReturn || !b.env.ANTHROPIC_API_KEY) return "不用試";
  try {
    await send(b, CLAUDE_PROBE, { prompt: "hi", maxTokens: 16 }, "low");
  } catch {
    return "還不能用，明天再試";
  }
  await patchAi(b, { mode: "claude", offAt: "", offWhy: "" });
  return "Claude 恢復了，已經換回來";
}
