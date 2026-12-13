/**
 * 預覽版（杜杜龍 2026-12-13 同意：固定網址、資料共用正式站）。
 * 做法：同一個 Worker 多放一個「預覽版本」在部署裡、流量 0%（一般人永遠用不到）；
 * 帶 cookie `hg_preview=<版本編號>` 的請求，由 Cloudflare 的請求標頭規則（hglobal1985.com 區域 → http_request_late_transform，
 * ref `learn_preview_version`）加上 `Cloudflare-Workers-Version-Overrides`，改由預覽版本處理。
 * 因為網址一樣（learn.hglobal1985.com），登入、會員中心、資料都和正式站共用，不用動中央。
 * - 固定入口 https://learn.hglobal1985.com/preview ：設定 cookie（＝進入預覽模式）並回首頁；/preview/off：離開。
 * - 進入預覽模式後，之後換了新的預覽版也會自動跟上（正式版看到 cookie 和目前的預覽版編號不同，就換 cookie 重新導向）。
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

function cookieOf(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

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
    const cur = await currentPreview(env);
    if (cur) return go("/", setCookie(cur.id));
    // 沒有預覽版：仍記下「我在預覽模式」（之後有新的預覽版就自動進去），先看正式版。
    return new Response(page("目前沒有預覽版", "<p>現在看到的就是正式版。之後有新的預覽版時，這支手機會自動切換過去（畫面最上面會出現橘色「預覽版」橫條）。</p>").body, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "set-cookie": setCookie("00000000-0000-0000-0000-000000000000") },
    });
  }
  // 自動跟上：只有正式版做（預覽版本身不用）、只在打開網頁時（不是 API、不是程式檔）。
  if (env.PREVIEW === "1") return null;
  const mine = cookieOf(req, PREVIEW_COOKIE);
  if (!mine || url.pathname.startsWith("/api/") || url.pathname.startsWith("/_expo/") || url.pathname.startsWith("/assets/")) return null;
  if (!(req.headers.get("accept") ?? "").includes("text/html")) return null;
  const cur = await currentPreview(env);
  if (!cur || cur.id === mine) return null;
  return go(`${url.pathname}${url.search}`, setCookie(cur.id));
}

/** GET /api/v2/version 的預覽資訊（預覽版才有）。 */
export function previewMeta(env: Env): { branch: string; note: string; changes: string[] } | null {
  if (env.PREVIEW !== "1") return null;
  const changes = (env.PREVIEW_CHANGES ?? "").split("｜").map((x) => x.trim()).filter((x) => x && x !== "-");
  return { branch: env.PREVIEW_BRANCH ?? "", note: env.PREVIEW_NOTE ?? "", changes };
}
