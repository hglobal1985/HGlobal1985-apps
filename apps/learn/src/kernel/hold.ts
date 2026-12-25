/**
 * 停機時外面送進來、錯過就沒有的通知（LINE 訊息、會員中心的更新）：原封不動先收進檔案桶，回「收到」。
 * 重新開放後由 scripts/replay.mjs 照原樣再送一次，驗證簽章、處理都和平常一樣；送成功才刪掉。
 */
import type { Ctx } from "./ctx.ts";
import { fail } from "./http.ts";

export const HOLD = "closed-hooks/";
const MAX = 1 << 20;
/** 只留驗證簽章要用的檔頭。 */
const wanted = (k: string): boolean => k === "content-type" || (k.startsWith("x-") && !/^x-(?:forwarded|real)/.test(k));

export async function holdIt(c: Ctx): Promise<Response> {
  const body = await c.req.text();
  if (body.length > MAX) return fail(413, "too_big", "內容太大");
  const kept = { path: c.url.pathname + c.url.search, headers: Object.fromEntries([...c.req.headers].filter(([k]) => wanted(k))), body };
  await c.env.MEDIA.put(`${HOLD}${new Date(c.ms).toISOString().replace(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}.json`, JSON.stringify(kept), { httpMetadata: { contentType: "application/json" } });
  return new Response("OK");
}
