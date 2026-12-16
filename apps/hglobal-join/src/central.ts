/**
 * 中央會員串接（伺服器端；串接指令 https://id.hglobal1985.com/handoff/hglobal-join）。
 * - Access Token 驗證一律用共用模組 packages/server-shared/src/central-verify.ts（不另寫）。
 * - 管理員：Worker 變數 ADMIN_SUBS 列出的會員編號，或中央超級管理員（GET /v1/apps/hglobal-join/handoff 只有超級管理員能成功）。
 * - 姓名自動帶入：本人的本名（/v1/me/profile 的 legal_name），只放記憶體 10 分鐘，不存資料庫。
 * - 日誌不得出現 Token、信箱、姓名。
 */
import { createTokenVerifier, KeysUnavailable, verifyWebhook } from "../../../packages/server-shared/src/central-verify.ts";
import type { Env } from "./env.ts";

export const CENTRAL = "https://id.hglobal1985.com";
export const APP_ID = "hglobal-join";
/**
 * 採用的串接指令版本（每次依新版指令更新完才改）。
 * 2026-12-16 開工時中央還沒登記本 App（handoff 網址回「Unknown app」），先照繳作業系統（2026-12-09.11）的串接方式做；
 * 中央登記後要重新讀串接指令，補差異後改成新版本號。
 */
export const INTEGRATED_VERSION = "pending";
export const STANDARDS = ["webhook", "delete_copy", "no_email_copy", "least_scope", "in_app_delete"];

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
let centralFetch: Fetch = (input, init) => fetch(input, init);
/** 測試用：替換對中央的網路請求。 */
export function setCentralFetch(f: Fetch): void {
  centralFetch = f;
  verifier.reset();
  memo.clear();
}

const verifier = createTokenVerifier(CENTRAL, APP_ID, () => centralFetch);
export { KeysUnavailable, verifyWebhook };

/** 驗證 Authorization: Bearer，成功回 sub；沒帶或無效回 null；公鑰暫時抓不到會丟 KeysUnavailable（呼叫端回 503，不可當成沒登入）。 */
export async function memberOf(req: Request, env: Env): Promise<{ sub: string; token: string } | null> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return null;
  if (env.DEV_LOGIN === "on" && token.startsWith("dev:")) return { sub: token.slice(4).slice(0, 64), token };
  const sub = await verifier.verify(token);
  return sub ? { sub, token } : null;
}

const memo = new Map<string, { value: unknown; until: number }>();
async function cached<T>(key: string, ttl: number, load: () => Promise<T | undefined>): Promise<T | undefined> {
  const hit = memo.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  const value = await load();
  if (value !== undefined) {
    if (memo.size > 3000) memo.clear();
    memo.set(key, { value, until: Date.now() + ttl });
  }
  return value;
}

async function callCentral(token: string, path: string): Promise<Response | null> {
  try {
    return await centralFetch(CENTRAL + path, { headers: { accept: "application/json", authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000) });
  } catch {
    return null;
  }
}

/** 是否為管理員：ADMIN_SUBS 列出的會員，或中央超級管理員（查不到一律當作不是；成功結果快取 10 分鐘）。 */
export async function isAdmin(env: Env, who: { sub: string; token: string } | null): Promise<boolean> {
  if (!who) return false;
  const list = (env.ADMIN_SUBS ?? "").split(/[\s,，]+/).filter(Boolean);
  if (list.includes(who.sub)) return true;
  if (env.DEV_LOGIN === "on" && who.token.startsWith("dev:")) return who.sub.startsWith("admin");
  const r = await cached(`super:${who.sub}`, 600_000, async () => {
    const res = await callCentral(who.token, `/v1/apps/${APP_ID}/handoff?integrated=${INTEGRATED_VERSION}&standards=${STANDARDS.join(",")}`);
    if (!res) return undefined;
    if (res.ok) return true;
    if (res.status === 401 || res.status === 403 || res.status === 404) return false;
    return undefined;
  });
  return r === true;
}

/** 本人的本名（姓名欄自動帶入；讀不到回空字串）。 */
export async function legalName(who: { sub: string; token: string }): Promise<string> {
  if (who.token.startsWith("dev:")) return "";
  const r = await cached(`name:${who.sub}`, 600_000, async () => {
    const res = await callCentral(who.token, "/v1/me/profile");
    if (!res?.ok) return undefined;
    const b = (await res.json().catch(() => null)) as { fields?: Record<string, { value?: unknown }> } | null;
    const v = b?.fields?.legal_name?.value;
    return typeof v === "string" ? v.trim().slice(0, 40) : "";
  });
  return r ?? "";
}
