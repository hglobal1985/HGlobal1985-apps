/**
 * 停機（部署時帶 CLOSED:1）：搬資料、換資料庫的那段時間，整個會員中心只說「網站正在升級中」，不碰資料庫。
 * 一律回 503。絕對不可以回 401：繳作業、點餐、還開著的舊畫面會把 401 當成「登出」。
 */
import { UPGRADING_HINT, UPGRADING_MSG, UPGRADING_TITLE } from "../../../packages/shared/src/errors.ts";
import type { Env } from "./env.ts";
import { sameFamily } from "./lib/http.ts";
import { page } from "./lib/page.ts";

/** 請對方三分鐘後再來（秒）。 */
const WAIT = "180";
export const isClosed = (env: Env): boolean => env.CLOSED === "1";

const json = (headers: Record<string, string> = {}): Response =>
  Response.json({ error: { code: "closed", message: UPGRADING_MSG } }, { status: 503, headers: { "retry-after": WAIT, "cache-control": "no-store", ...headers } });
/** 內部連線的回答：App 看到 5xx 一律當成「忙線中」，不會把人登出。 */
export const closedInside = (): Response => json();

/** 公開網址的回答：用瀏覽器打開的看到整頁，程式來問的拿到 JSON。 */
export function closedOutside(req: Request, env: Env): Response {
  const cors = familyHeaders(req, env);
  // 別的子網域的網頁要先問一聲可不可以送；讓它送，它才讀得到「升級中」，不會變成看不懂的連線失敗
  if (req.method === "OPTIONS" && Object.keys(cors).length) return new Response(null, { status: 204, headers: cors });
  if (!(req.headers.get("accept") ?? "").includes("text/html")) return json(cors);
  return page({ title: UPGRADING_TITLE, status: 503, body: `<h1>${UPGRADING_TITLE}</h1><p>${UPGRADING_HINT}</p>`, headers: { "retry-after": WAIT } });
}
function familyHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get("origin");
  if (!origin || !sameFamily(origin, env.ISSUER)) return {};
  return {
    "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "origin", "access-control-max-age": "60",
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE", "access-control-allow-headers": req.headers.get("access-control-request-headers") ?? "content-type, authorization",
  };
}
