/** 問 AI：文字和看圖。照「AI 中心」現在的模式交給 Claude 或 Cloudflare；Claude 剛好用完就當場改用 Cloudflare，不用等下一輪。 */
import { AI_JOBS, type AiJob, tokensOf } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Ask, base64, callClaude, claudeOn } from "./claude.ts";
import { AiFailed, AiStopped, modelFor, runAi } from "./gate.ts";

type Reply = { response?: unknown; choices?: { message?: { content?: string | null } }[] };
/** 每一家回答的格式不一樣：都變成文字。 */
export const replyText = (r: Reply | string | null | undefined): string => {
  if (typeof r === "string") return r;
  if (typeof r?.response === "string") return r.response;
  return r?.response ? JSON.stringify(r.response) : (r?.choices?.[0]?.message?.content ?? "");
};
export type Question = Ask & { job: AiJob; item?: string; share?: number; /** 要固定的 JSON 格式時給。 */ schema?: object };
/** GLM 預設會先「想」一大段才回答：關掉，不然額度被想的部分用光，答案是空的。 */
const NO_THINKING = { chat_template_kwargs: { enable_thinking: false } };
/** 一張圖最多大約用掉幾個 token（寧可多估，做完會改成實際的）。 */
const IMAGE_TOKENS = 4000;

export async function ask(b: Base, q: Question): Promise<string> {
  if (AI_JOBS[q.job].claude && (await claudeOn(b))) {
    try {
      return await callClaude(b, q);
    } catch (e) {
      if (!(e instanceof AiStopped)) throw e; // 額度用完、金鑰不對：下面改用 Cloudflare
    }
  }
  const content = q.images?.length ? [{ type: "text", text: q.prompt }, ...q.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.type};base64,${base64(i.bytes)}` } }))] : q.prompt;
  // 設定讀不到時交給 runAi 停下來（它會說清楚原因），不在這裡丟錯。
  const model = await modelFor(b, q.job).catch(() => undefined);
  const res = await runAi<Reply>(b, {
    job: q.job, model, item: q.item, share: q.share,
    input: { messages: [...(q.system ? [{ role: "system", content: q.system }] : []), { role: "user", content }], max_tokens: q.maxTokens, temperature: 0, ...(model?.includes("/glm-") ? NO_THINKING : {}), ...(q.schema ? { response_format: { type: "json_schema", json_schema: q.schema } } : {}) },
    work: { input: tokensOf((q.system ?? "") + q.prompt) + 100 + (q.images?.length ?? 0) * IMAGE_TOKENS, output: q.maxTokens },
  });
  const text = replyText(res).trim();
  if (!text) throw new AiFailed("AI 這次沒有回答，請再試一次");
  return text;
}
/** 從回答裡取出第一段 JSON（前後有多餘的字、```json 都可以）。讀不出來是 null。 */
export function jsonIn(text: string): unknown {
  const a = text.search(/[[{]/);
  if (a < 0) return null;
  const close = text[a] === "[" ? "]" : "}";
  for (let i = text.lastIndexOf(close); i > a; i = text.lastIndexOf(close, i - 1)) {
    try {
      return JSON.parse(text.slice(a, i + 1));
    } catch {
      /* 再往前找 */
    }
  }
  return null;
}
