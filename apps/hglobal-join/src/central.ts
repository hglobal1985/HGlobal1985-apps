/**
 * 中央會員串接（伺服器端；串接指令 https://id.hglobal1985.com/handoff/hglobal-join）。
 * - Access Token 驗證一律用共用模組 packages/server-shared/src/central-verify.ts（不另寫）。
 * - 管理員：App 內的管理員名單（邀請網址加入）或中央超級管理員；ADMIN_SUBS 變數只是緊急備用。
 * - 姓名自動帶入：本人的本名（/v1/me/profile 的 legal_name），只放記憶體 10 分鐘，不存資料庫。
 * - 日誌不得出現 Token、信箱、姓名。
 */
import { createCentralFetch, isUnknown } from "../../../packages/server-shared/src/central-ask.ts";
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
let innerFetch: Fetch = (input, init) => fetch(input, init);
/** 對會員中心的請求（三款 App 同一份 central-ask.ts）：查詢類照 Retry-After 自動再問；5xx、429、逾時＝「暫時不知道」（串接指令 2026-12-23.1）。 */
const centralFetch = createCentralFetch(() => innerFetch);
/** 測試用：替換對中央的網路請求。 */
export function setCentralFetch(f: Fetch): void {
  innerFetch = f;
  centralFetch.reset();
  verifier.reset();
  memo.clear();
  supers.clear();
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

/** 會員中心這次沒有回答（5xx、429、逾時）：不知道他是不是超級管理員，不可以當成「不是」（2026-12-23.1）。呼叫端回「請稍後再試」。 */
export class CentralBusy extends Error {
  constructor() {
    super("central_unknown");
  }
}
/** 會員中心說這張登入憑證要換新（401）：前台換一次憑證再問，不可以當成沒有權限。 */
export class TokenExpired extends Error {
  constructor() {
    super("token_expired");
  }
}
/** 超級管理員的答案（只放記憶體；at＝問到的時間）。「暫時不知道」不會放進來。 */
const supers = new Map<string, { yes: boolean; at: number }>();
const SUPER_FRESH_MS = 60_000;
const SUPER_KEEP_MS = 300_000;
const NOT_SUPER_MS = 600_000;

/** 問會員中心：true／false＝明確的答案；undefined＝暫時不知道。 */
async function askSuper(who: { sub: string; token: string }): Promise<boolean | undefined> {
  const ctx = await callCentral(who.token, "/v1/eligibility/context");
  if (ctx?.status === 401) throw new TokenExpired();
  if (!ctx || isUnknown(ctx.status)) return undefined;
  if (ctx.ok) {
    const b = (await ctx.json().catch(() => null)) as { member_id?: string; roles?: { role?: string }[] } | null;
    if (!b) return undefined;
    if (!b.member_id || b.member_id === who.sub) return (b.roles ?? []).some((x) => x?.role === "super_admin");
  }
  // 會員中心明確說這款 App 不能讀職務（403、404）：退回版本回報那支（只有超級管理員呼叫得成功）。
  console.log("central eligibility/context", ctx.status);
  const res = await callCentral(who.token, `/v1/apps/${APP_ID}/handoff${INTEGRATED_VERSION === "pending" ? "" : `?integrated=${INTEGRATED_VERSION}&standards=${STANDARDS.join(",")}`}`);
  console.log("central handoff", res?.status ?? "network");
  if (res?.status === 401) throw new TokenExpired();
  if (!res || isUnknown(res.status)) return undefined;
  return res.ok;
}

/**
 * 是否為中央超級管理員：讀本人的職務（GET /v1/eligibility/context 的 roles 含 super_admin；和行動大學同一個做法）。
 * 2026-12-16 杜杜龍回報：已登入卻顯示「還不是管理員」——原本只靠 GET /v1/apps/hglobal-join/handoff 判斷，那支 API 是「標準符合度回報」，
 * 不能當成身分判斷。會員中心明確說不能讀職務時才退回 handoff（成功＝超級管理員）。
 * 會員中心沒有回答時丟 CentralBusy（2026-12-23.1）；live＝false（只是決定畫面）時可以沿用 5 分鐘內問到的「是」。
 */
export async function isSuper(env: Env, who: { sub: string; token: string }, live = true): Promise<boolean> {
  if (env.DEV_LOGIN === "on" && who.token.startsWith("dev:")) return who.sub.startsWith("super");
  const hit = supers.get(who.sub);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < (hit.yes ? SUPER_FRESH_MS : NOT_SUPER_MS)) return hit.yes;
  const yes = await askSuper(who);
  if (yes !== undefined) {
    if (supers.size > 3000) supers.clear();
    supers.set(who.sub, { yes, at: Date.now() });
    return yes;
  }
  if (!live && hit?.yes && age < SUPER_KEEP_MS) return true;
  throw new CentralBusy();
}

/**
 * 是否為管理員（杜杜龍 2026-12-16：管理員一律在 App 內用邀請網址新增）：
 * 管理員名單（admins 資料表）裡的人、中央超級管理員（不在名單內，永遠是管理員）、
 * 以及緊急備用的 Worker 變數 ADMIN_SUBS（文件與畫面都不再要求設定）。
 * 名單裡沒有、又問不到會員中心時丟 CentralBusy（不可以說沒有權限）。
 */
export async function isAdmin(env: Env, who: { sub: string; token: string } | null, live = true): Promise<boolean> {
  if (!who) return false;
  if ((env.ADMIN_SUBS ?? "").split(/[\s,，]+/).filter(Boolean).includes(who.sub)) return true;
  if (await env.DB.prepare("SELECT 1 AS x FROM admins WHERE member_sub = ?").bind(who.sub).first()) return true;
  if (env.DEV_LOGIN === "on" && who.token.startsWith("dev:") && who.sub.startsWith("admin")) return true;
  return isSuper(env, who, live);
}

/** 本人的本名（姓名欄自動帶入；沒填回空字串；undefined＝會員中心這次沒有回答）。 */
export async function legalNameOf(who: { sub: string; token: string }): Promise<string | undefined> {
  if (who.token.startsWith("dev:")) return "";
  return cached(`name:${who.sub}`, 600_000, async () => {
    const res = await callCentral(who.token, "/v1/me/profile");
    if (!res || isUnknown(res.status) || res.status === 401) return undefined;
    if (!res.ok) return "";
    const b = (await res.json().catch(() => null)) as { fields?: Record<string, { value?: unknown }> } | null;
    const v = b?.fields?.legal_name?.value;
    return typeof v === "string" ? v.trim().slice(0, 40) : "";
  });
}
/** 本名；問不到就空字串（邀請人名字這類只是順便顯示的地方用）。 */
export const legalName = async (who: { sub: string; token: string }): Promise<string> => (await legalNameOf(who)) ?? "";
