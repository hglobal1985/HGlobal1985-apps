/**
 * 邀請連結自動綁定介紹人（杜杜龍 2026-12-15，規則見 docs/rules/member-central.md「邀請連結自動綁定介紹人」）：
 * - 邀請碼＝發送連結那位會員的「國碼兩碼＋安麗會員編號」（夫妻共用編號加 -1／-2），和 Line儲存櫃網址同一套（core/locker-code.ts）。
 * - 對方還沒登入時打開帶 ?r= 的網址：伺服器發一個裝置代號 cookie（最長 400 天），記下「這台裝置是誰邀請的」；第一個邀請的人算數。
 * - 對方登入、填會員資料時，「如何得知本App？」自動選「朋友介紹」、朋友名字帶入邀請人的真實本名（沒有本名用暱稱），對方可以改。
 * - 對方存好會員資料、朋友名字沒改 → 記一筆並通知邀請人（每位會員只通知一次）。
 */
import { lookupLegalNames } from "../central-lookups.ts";
import { lockerCodeOf, ownersByCode } from "./locker-code.ts";
import { notify } from "./base.ts";
import type { D1Database, Env } from "../d1.ts";

export const INVITE_COOKIE = "hg_ivd";
const CODE_RE = /^[A-Za-z]{2}\d{3,15}(?:-\d)?$/;
export const validInviteCode = (v: unknown): v is string => typeof v === "string" && CODE_RE.test(v.trim());

/** 請求裡的裝置代號（沒有回 null）。 */
export function deviceIdOf(req: Request): string | null {
  const m = /(?:^|;\s*)hg_ivd=([A-Za-z0-9-]{20,60})/.exec(req.headers.get("cookie") ?? "");
  return m ? m[1]! : null;
}
/** 發給裝置的 cookie（只有伺服器讀得到，400 天＝瀏覽器允許的上限）。 */
export const deviceCookie = (id: string) => `${INVITE_COOKIE}=${id}; Path=/; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax`;

/** 邀請碼 → 邀請人（查不到、夫妻沒寫 -1／-2 分不出是誰回 null）。 */
export async function inviterOf(env: Env, code: string): Promise<string | null> {
  return (await ownersByCode(env, code).catch(() => null))?.sub ?? null;
}

/** 記下這台裝置是誰邀請的：已經有紀錄就不動（第一個邀請的人算數）。 */
export async function recordInviteVisit(db: D1Database, env: Env, deviceId: string, code: string): Promise<boolean> {
  const sub = await inviterOf(env, code);
  if (!sub) return false;
  await db.prepare("INSERT OR IGNORE INTO invite_devices (device_id, inviter_sub, code) VALUES (?, ?, ?)").bind(deviceId, sub, code.toUpperCase()).run();
  return true;
}

/** 顯示用名字：真實本名優先，沒有就用在行動大學的名字。 */
export async function inviteNameOf(db: D1Database, env: Env, sub: string): Promise<string> {
  const legal = (await lookupLegalNames(env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => new Map<string, string>())).get(sub);
  if (legal) return legal;
  return ((await db.prepare("SELECT name FROM member_profiles WHERE sub = ?").bind(sub).first<{ name: string }>().catch(() => null))?.name ?? "").trim();
}

/** 這位會員是誰邀請的：先看裝置 cookie，沒有再用畫面帶來的邀請碼（瀏覽器記住的）；自己邀請自己不算。 */
export async function referrerFor(db: D1Database, env: Env, me: string, deviceId: string | null, code: string | null): Promise<{ sub: string; code: string; name: string } | null> {
  let row = deviceId ? await db.prepare("SELECT inviter_sub AS sub, code FROM invite_devices WHERE device_id = ?").bind(deviceId).first<{ sub: string; code: string }>().catch(() => null) : null;
  if (!row && code && validInviteCode(code)) {
    const sub = await inviterOf(env, code);
    row = sub ? { sub, code: code.toUpperCase() } : null;
  }
  if (!row || row.sub === me) return null;
  const name = await inviteNameOf(db, env, row.sub);
  return name ? { sub: row.sub, code: row.code, name } : null;
}

/** 對方存好會員資料：記一筆、通知邀請人（同一位會員只通知一次）。 */
export async function claimInvite(db: D1Database, env: Env, me: string, myName: string, inviter: string): Promise<boolean> {
  if (inviter === me) return false;
  const r = await db.prepare("INSERT OR IGNORE INTO invite_claims (member_sub, inviter_sub) VALUES (?, ?)").bind(me, inviter).run();
  if (!r.meta?.changes) return false;
  const who = (await inviteNameOf(db, env, me)) || myName || "一位朋友";
  await notify(db, { sub: inviter }, "invite", "你邀請的朋友加入了", `${who} 透過你的邀請連結加入寰宇行動大學`, "/me").run();
  return true;
}

/** 我的邀請碼：只有安麗會員、而且填過自己的會員編號才有。 */
export async function myInviteCode(env: Env, sub: string): Promise<string | null> {
  return lockerCodeOf(env, sub).catch(() => null);
}
