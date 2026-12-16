/**
 * Cloudflare Worker 進入點（寰宇點餐系統 hglobal-join，輕量網頁版 App）：
 * - /api/* → API（src/api.ts）
 * - / → 首頁顯示「目前的活動」；/e/<代號> → 指定活動。伺服器直接把活動與點餐資料塞進網頁（不用再等第二趟請求，LINE 裡開也快）。
 * - /admin → 活動管理頁（含管理員名單）；/admin-invite/<代碼> → 管理員邀請頁；/auth/done → 中央會員登入回傳頁。
 */
import { pages } from "hglobal-join:web";
import { currentEvent, deviceOf, eventState, getEvent, handleApi } from "./api.ts";
import { memberOf } from "./central.ts";
import type { Env } from "./env.ts";
import { parseConfig } from "./event.ts";

const SECURITY: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
};
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const html = (body: string, extra: Record<string, string> = {}, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SECURITY, ...extra } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path.startsWith("/api/")) {
      const res = await handleApi(req, env);
      for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
      return res;
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    if (path === "/admin" || path.startsWith("/admin/")) return html(pages.admin);
    if (path === "/auth/done") return html(pages.done);
    if (/^\/admin-invite\/[a-z0-9]{12,40}\/?$/.test(path)) return html(pages.invite);
    if (path === "/favicon.ico") return new Response(null, { status: 204 });
    const m = /^\/e\/([a-z0-9-]+)\/?$/.exec(path);
    if (path !== "/" && !m) return Response.redirect(url.origin + "/", 302);
    return orderPage(req, env, m?.[1] ?? null);
  },
};

/** 點餐頁：活動資料直接放進網頁（window.__BOOT），裝置編號沒有就發一個（cookie，前台再存一份到 localStorage）。 */
async function orderPage(req: Request, env: Env, id: string | null): Promise<Response> {
  const ev = id ? await getEvent(env.DB, id) : await currentEvent(env.DB);
  const headers: Record<string, string> = {};
  let device = deviceOf(req);
  if (!device) {
    device = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 20);
    headers["set-cookie"] = `hj_dev=${device}; Path=/; Max-Age=34560000; SameSite=Lax; Secure`;
  }
  if (!ev) return html(pages.order.replace("/*BOOT*/null", JSON.stringify({ missing: true, device })).replace(/<!--TITLE-->/g, "寰宇點餐系統").replace(/<!--DESC-->/g, ""), headers, 404);
  let sub: string | null = null;
  try {
    sub = (await memberOf(req, env))?.sub ?? null; // 網頁請求通常沒有 Bearer；前台載入後會再用登入身分更新一次
  } catch {
    sub = null;
  }
  const state = await eventState(env.DB, ev, device, sub);
  const cfg = parseConfig(ev.config);
  const boot = JSON.stringify({ ...state, device }).replace(/</g, "\\u003c");
  const desc = [cfg.dateText, cfg.place].filter(Boolean).join("｜");
  const page = pages.order
    .replace("/*BOOT*/null", () => boot)
    .replace(/<!--TITLE-->/g, () => esc(ev.title))
    .replace(/<!--DESC-->/g, () => esc(desc || "寰宇點餐系統"));
  return html(page, headers);
}
