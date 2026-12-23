/** 繳作業 API 共用核心：基礎：版本、錯誤、輸入整理、登入身分（2026-12-04 從 core.ts 拆出）。 */
import { isSuperAdmin, ownProfile, verifyAccessToken } from "../central.ts";
import type { Env } from "../env.ts";
import { UPGRADING_MSG } from "../../../../packages/server-shared/src/upgrading.ts";

export const API_VERSION = "0.1.0";

export type Row = Record<string, unknown>;
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
/** 會員中心這次沒有回答，不知道他有沒有權限（2026-12-23.1）：回「請稍後再試」，不可以說沒有權限。畫面會照 Retry-After 自動再問。 */
export const busy = (): never => {
  throw new HttpError(503, UPGRADING_MSG);
};
export const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

export const rid = (n = 12) => {
  const a = "abcdefghijkmnpqrstuvwxyz23456789";
  const b = crypto.getRandomValues(new Uint8Array(n));
  return [...b].map((x) => a[x % a.length]).join("");
};
export const now = () => new Date().toISOString();
export const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
export const bool = (v: unknown) => v === true || v === 1 || v === "1";

export type Ctx = { env: Env; sub: string; token: string; bg: (p: Promise<unknown>) => void; superAdmin?: boolean;
  /** 這個請求是不是只讀（GET）：只是決定畫面時，超級管理員可以沿用 5 分鐘內問到的「是」；要執行動作就一定要現在問得到。 */
  read?: boolean;
  /** 會員中心這次沒有回答他是不是超級管理員：這個請求如果因此被擋，要回「請稍後再試」（handleApi 統一處理），不可以說沒有權限。 */
  unsure?: boolean;
  /** 有一項會員資料這次問不到，回應可能不完整：畫面會隔 2 秒自動再問一次。 */
  partial?: boolean;
};

export async function authenticate(req: Request, env: Env): Promise<{ sub: string; token: string } | null> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return null;
  if (env.DEV_LOGIN === "on" && token.startsWith("dev:")) return { sub: token.slice(4, 60), token };
  const sub = await verifyAccessToken(token);
  return sub ? { sub, token } : null;
}
export async function superAdmin(c: Ctx): Promise<boolean> {
  if (c.superAdmin === undefined) {
    if (c.env.DEV_LOGIN === "on" && c.token.startsWith("dev:")) c.superAdmin = c.sub.startsWith("admin");
    else {
      const yes = await isSuperAdmin(c.sub, c.token, !c.read);
      if (yes === "expired") fail(401, "請先登入"); // App 會先換新的憑證再送一次
      if (yes === undefined) c.unsure = true;
      c.superAdmin = yes === true;
    }
  }
  return c.superAdmin;
}

/** 顯示名稱的必要副本：本人每次使用時（最多 10 分鐘一次）從中央讀取更新。回 false＝會員中心這次沒有回答。 */
export async function refreshPerson(c: Ctx): Promise<boolean> {
  if (c.token.startsWith("dev:")) {
    await c.env.DB.prepare("INSERT INTO people (member_id, display_name) VALUES (?, ?) ON CONFLICT(member_id) DO NOTHING").bind(c.sub, c.sub).run();
    return true;
  }
  const p = await ownProfile(c.sub, c.token);
  if (!p) return false;
  await c.env.DB.prepare(
    "INSERT INTO people (member_id, display_name, avatar_url, stale, updated_at, legal_name) VALUES (?, ?, ?, 0, ?, ?) ON CONFLICT(member_id) DO UPDATE SET display_name = excluded.display_name, avatar_url = excluded.avatar_url, stale = 0, updated_at = excluded.updated_at, legal_name = excluded.legal_name",
  )
    .bind(c.sub, p.name, p.avatarUrl, now(), p.legalName)
    .run();
  return true;
}
