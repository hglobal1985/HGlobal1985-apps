/**
 * 預覽版（杜杜龍 2026-12-13 同意：固定網址、資料共用正式站）。
 * 做法：同一個 Worker 多放一個「預覽版本」在部署裡、流量 0%（一般人永遠用不到）；
 * 帶 cookie `hg_preview`（值固定 1，舊的版本編號也算）的請求，由 Cloudflare 的請求標頭規則（hglobal1985.com 區域 → http_request_late_transform，
 * ref `learn_preview_version`）加上 `Cloudflare-Workers-Version-Overrides: learn="<目前預覽版編號>"`，改由預覽版本處理；
 * 版本編號寫死在規則裡，每次預覽部署由 scripts/build-steps.mjs 的 setPreviewRule 更新（幾秒內全球生效）。
 * 因為網址一樣（learn.hglobal1985.com），登入、會員中心、資料都和正式站共用，不用動中央。
 * - 固定入口 https://learn.hglobal1985.com/preview ：設定 cookie（＝進入預覽模式）並回首頁；/preview/off：離開。
 * - 進入預覽模式後，之後換了新的預覽版自動跟上（規則指向新版本）；正式部署後規則裡的舊版本不在部署裡，Cloudflare 會忽略、照常看正式版。
 * - 目前的預覽版記在 KV（SHARED）`learn:preview`，由 `npm run preview -w @learn/launch`（scripts/preview-deploy.mjs）寫入；正式部署時清空。
 */
import type { Env } from "./d1.ts";

export const PREVIEW_COOKIE = "hg_preview";
const KV_KEY = "learn:preview";
export type PreviewRecord = { id: string; sha: string; branch: string; note: string; at: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function currentPreview(env: Env): Promise<PreviewRecord | null> {
  const raw = await env.SHARED?.get(KV_KEY).catch(() => null);
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as PreviewRecord;
    return typeof r?.id === "string" && UUID.test(r.id) ? r : null;
  } catch {
    return null;
  }
}


/** 這個請求帶著「我在預覽模式」的 cookie（值非空）。 */
export const previewCookieOn = (req: Request) => new RegExp(`(?:^|;\\s*)${PREVIEW_COOKIE}=[^;\\s]`).test(req.headers.get("cookie") ?? "");

const setCookie = (id: string) => `${PREVIEW_COOKIE}=${id}; Path=/; Max-Age=31536000; Secure; SameSite=Lax`;
const clearCookie = `${PREVIEW_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
const go = (to: string, cookie: string) => new Response(null, { status: 302, headers: { location: to, "set-cookie": cookie, "cache-control": "no-store" } });

const page = (title: string, body: string) =>
  new Response(
    `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>` +
      `<style>body{font-family:system-ui,"Noto Sans TC",sans-serif;background:#F8F6EF;color:#1d2420;margin:0;padding:32px 20px;line-height:1.7}main{max-width:420px;margin:auto}h1{font-size:22px;color:#0C603C}a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:14px;background:#0C603C;color:#fff;text-decoration:none;font-weight:700}</style></head>` +
      `<body><main><h1>${title}</h1>${body}<a href="/">回到行動大學</a></main></body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

/** 預覽版的入口、出口與「自動跟上最新預覽版」。回傳 null＝不是預覽相關的請求，照常處理。 */
export async function handlePreview(req: Request, env: Env, url: URL): Promise<Response | null> {
  if (req.method !== "GET") return null;
  if (url.pathname === "/preview/off") return go("/", clearCookie);
  if (url.pathname === "/preview") {
    // cookie 只是「我在預覽模式」的記號（值固定 1）；交給哪個版本由 Cloudflare 分流規則決定（預覽部署時寫入目前的版本編號，
    // scripts/build-steps.mjs setPreviewRule；杜杜龍 2026-12-13「按進入預覽版沒反應」：以前 cookie 存 KV 讀到的版本編號，KV 舊資料會寫進已失效的編號）。
    const cur = await currentPreview(env);
    if (cur) return go(`/?preview=${Date.now()}`, setCookie("1"));
    // 沒有預覽版：仍記下「我在預覽模式」（之後有新的預覽版就自動進去），先看正式版。
    return new Response(page("目前沒有預覽版", "<p>現在看到的就是正式版。之後有新的預覽版時，這支手機會自動切換過去（畫面最上面會出現橘色「預覽版」橫條）。</p>").body, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": setCookie("1") },
    });
  }
  return null;
}

/**
 * GET /api/v2/version 的預覽資訊（預覽版、而且這個人真的在預覽模式才有）。
 * 為什麼還要看 cookie（2026-12-22 事故）：在 Cloudflare 後台新增一個祕密時，Cloudflare 會拿「最後上傳的版本」複製成新的正式版；
 * 那時最後上傳的剛好是備註「已全部上線」的預覽版，於是正式站的每個人都收到預覽資訊、畫面自動離開預覽、回首頁、又收到……
 * 整站每 2 秒重新整理一次，持續 24 分鐘，也把會員中心問到被擋（一分鐘 1,021 次 429）。沒有 cookie 的人一律當正式版。
 */
export function previewMeta(env: Env, req: Request): { branch: string; note: string; changes: string[] } | null {
  if (env.PREVIEW !== "1" || !previewCookieOn(req)) return null;
  const changes = (env.PREVIEW_CHANGES ?? "").split("｜").map((x) => x.trim()).filter((x) => x && x !== "-");
  return { branch: env.PREVIEW_BRANCH ?? "", note: env.PREVIEW_NOTE ?? "", changes };
}
