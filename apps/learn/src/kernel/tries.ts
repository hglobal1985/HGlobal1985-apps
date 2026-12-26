/** 短的代碼（分享密碼、檔案的分享編號）猜錯太多次就停一下：同一個網路 10 分鐘猜錯 20 次，停 10 分鐘。 */
import type { Ctx } from "./ctx.ts";
import { row, run, st } from "./db.ts";
import { hmac } from "./http.ts";

const MAX = 20;
const WINDOW = 600_000;
/** 只留算過的一段字，不存網路位址。what＝哪一種代碼，各算各的。 */
const netOf = async (c: Ctx, what: string): Promise<string> => what + (await hmac(c.env.MEDIA_URL_SECRET || "net", c.ip)).slice(0, 20);

/** 正在暫停中嗎。這時猜對的也不可以給，不然還是能一直猜。 */
export async function triedOut(c: Ctx, what = ""): Promise<boolean> {
  return ((await row<{ until: number }>(c.events, "SELECT until FROM reel_tries WHERE net = ?", await netOf(c, what)))?.until ?? 0) > c.ms;
}
/** 記一次猜錯；回傳有沒有因此暫停。 */
export async function missed(c: Ctx, what = ""): Promise<boolean> {
  const net = await netOf(c, what);
  const r = await st(
    c.events,
    `INSERT INTO reel_tries (net, n, at) VALUES (?1, 1, ?2)
     ON CONFLICT(net) DO UPDATE SET n = CASE WHEN at < ?3 THEN 1 ELSE n + 1 END, at = CASE WHEN at < ?3 THEN ?2 ELSE at END RETURNING n`,
    net, c.ms, c.ms - WINDOW,
  ).first<{ n: number }>();
  if ((r?.n ?? 0) < MAX) return false;
  await run(c.events, "UPDATE reel_tries SET n = 0, at = 0, until = ? WHERE net = ?", c.ms + WINDOW, net);
  return true;
}
