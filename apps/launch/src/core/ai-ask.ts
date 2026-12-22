/**
 * 問 AI 一段文字（照「AI 中心」目前的模式：Claude 或 Cloudflare），回傳文字。
 * 額度用完、AI 沒回應時丟出白話的錯誤（AiStopped／Error），呼叫端決定要顯示還是下次再試。
 * 記帳、額度用完自動切換都在 callClaude／reserveAi 裡，這裡不另外處理（docs/rules/ai-center.md）。
 */
import { AiStopped, callClaude, estimateTokens, loadSelection, markExhausted, refundAi, reserveAi } from "../ai-models.ts";
import type { D1Database, Env } from "../d1.ts";

export type AskAi = (env: Env, db: D1Database, o: { system: string; prompt: string; maxTokens: number }) => Promise<string>;
let fake: AskAi | null = null;
/** 測試用：換掉真的 AI。 */
export const setAskAi = (f: AskAi | null) => void (fake = f);

export async function askAi(env: Env, db: D1Database, o: { system: string; prompt: string; maxTokens: number }): Promise<string> {
  if (fake) return fake(env, db, o);
  const model = (await loadSelection(db)).keywords ?? "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  if (model.startsWith("claude-")) {
    const r = await callClaude(env, db, model, o);
    if (r.refused) throw new Error("AI 這次沒有回答，請再試一次");
    return r.text;
  }
  if (!env.AI) throw new AiStopped("這個環境沒有 AI 可以用");
  const est = await reserveAi(db, model, { inputTokens: estimateTokens(o.system + o.prompt) + 100, outputTokens: Math.round(o.maxTokens / 2) });
  try {
    const res = (await env.AI.run(model as never, { messages: [{ role: "system", content: o.system }, { role: "user", content: o.prompt }], max_tokens: o.maxTokens, temperature: 0 } as never)) as { response?: unknown; choices?: { message?: { content?: string } }[] };
    return typeof res?.response === "string" ? res.response : res?.response ? JSON.stringify(res.response) : (res?.choices?.[0]?.message?.content ?? "");
  } catch (e) {
    if (/3036|daily free allocation/i.test(String((e as Error)?.message ?? e))) {
      await markExhausted(db);
      throw new AiStopped("今天的 AI 免費額度已用完，明天早上 8:00 自動恢復");
    }
    await refundAi(db, est);
    throw new Error("AI 暫時沒有回應，請再試一次");
  }
}

/** 從 AI 的回答裡取出第一段 JSON（前後有多餘的字、```json 都可以）。讀不出來回 null。 */
export function jsonIn(text: string): unknown {
  const a = text.search(/[[{]/);
  if (a < 0) return null;
  const close = text[a] === "[" ? "]" : "}";
  for (let b = text.lastIndexOf(close); b > a; b = text.lastIndexOf(close, b - 1)) {
    try {
      return JSON.parse(text.slice(a, b + 1));
    } catch {
      /* 再往前找 */
    }
  }
  return null;
}
