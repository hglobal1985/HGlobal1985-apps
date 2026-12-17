/**
 * 邀請連結自動綁定介紹人（杜杜龍 2026-12-15，規則見 docs/rules/member-central.md「邀請連結自動綁定介紹人」）：
 * - 邀請碼＝發送連結那位會員的「國碼兩碼＋安麗會員編號」（夫妻共用編號加 -1／-2），和 Line儲存櫃網址同一套（core/locker-code.ts）。
 * - 對方打開帶 ?r= 的網址：對方的瀏覽器自己記住第一個邀請碼；伺服器只記一筆點擊，**不記錄對方的裝置**（杜杜龍 2026-12-17 永久撤銷）。
 * - 對方登入、填會員資料時，「如何得知本App？」自動選「朋友介紹」、朋友名字帶入邀請人的真實本名（沒有本名用暱稱），對方可以改。
 * - 對方存好會員資料、朋友名字沒改 → 記一筆並通知邀請人（每位會員只通知一次）。
 */
import { lookupAfterMeeting, lookupCenterLabels, lookupEducationSystem, lookupLegalNames, lookupUplines } from "../central-lookups.ts";
import { lockerCodeOf, ownersByCode } from "./locker-code.ts";
import { notify } from "./base.ts";
import type { D1Database, Env } from "../d1.ts";

const CODE_RE = /^[A-Za-z]{2}\d{3,20}(?:-\d)?$/;
export const validInviteCode = (v: unknown): v is string => typeof v === "string" && CODE_RE.test(v.trim());

// 【永久・不可誤改】不記錄對方的裝置（杜杜龍 2026-12-17 永久撤銷）：不發裝置代號 cookie、不存任何裝置識別；
// 「是誰邀請的」只靠對方自己瀏覽器記住的邀請碼（前端 lib/invite-link.ts 的 hg:invite:ref），由畫面帶給伺服器。

/** 邀請碼 → 邀請人（查不到、夫妻沒寫 -1／-2 分不出是誰回 null）。 */
export async function inviterOf(env: Env, code: string): Promise<string | null> {
  return (await ownersByCode(env, code).catch(() => null))?.sub ?? null;
}

/** 點擊的人是哪種身份（邀請成果逐連結統計，杜杜龍 2026-12-17）：guest＝還沒登入。 */
export type ClickIdentity = "amway" | "newcomer" | "non" | "guest";
/** 只留本站的路徑（最長 200 字），不合法回空字串。邀請碼參數 r 拿掉，同一個連結才會算在一起。 */
export function cleanClickPath(raw: unknown): string {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return "";
  const [path = "", query = ""] = raw.split("#")[0]!.split("?");
  const keep = query.split("&").filter((p) => p && !/^(r|t|v|m)=/.test(p));
  return `${path}${keep.length ? `?${keep.join("&")}` : ""}`.slice(0, 200);
}
/** 記一筆點擊（邀請成果統計）：打開的網址、標題與點的人的身份；不記裝置。自己點自己的不算。 */
export async function recordInviteVisit(db: D1Database, env: Env, code: string, click: { path?: string; title?: string; identity?: ClickIdentity; visitor?: string } = {}): Promise<boolean> {
  const sub = await inviterOf(env, code);
  if (!sub || sub === click.visitor) return false;
  await db.prepare("INSERT INTO invite_clicks (inviter_sub, device_id, path, title, identity) VALUES (?, '', ?, ?, ?)").bind(sub, click.path ?? "", (click.title ?? "").slice(0, 120), click.identity ?? "guest").run();
  return true;
}

/** 邀請人的「系統、中心、上手白金、上手鑽石、會後會小組白金」（新會員的基本資料自動複製，杜杜龍 2026-12-15；會後會 2026-12-17 加）。每次都即時向會員中心讀＝邀請人當下最新的內容；讀不到的欄位是空字串。 */
export type InviteFields = { system: string; center: string; plat: string; diam: string; amg: string };
export async function inviterFields(env: Env, sub: string): Promise<InviteFields> {
  const secret = env.CENTRAL_SERVICE_SECRET;
  const [system, centers, ups, amgs] = await Promise.all([
    lookupEducationSystem(secret, sub).catch(() => ""),
    lookupCenterLabels(secret, [sub]).catch(() => new Map<string, string>()),
    lookupUplines(secret, [sub]).catch(() => undefined),
    lookupAfterMeeting(secret, [sub]).catch(() => new Map<string, string | null>()),
  ]);
  const up = ups?.get(sub);
  return { system: system.trim(), center: (centers.get(sub) ?? "").trim(), plat: (up?.platinum ?? "").trim(), diam: (up?.diamond ?? "").trim(), amg: (amgs.get(sub) ?? "").trim() };
}

/** 顯示用名字：真實本名優先，沒有就用在行動大學的名字。 */
export async function inviteNameOf(db: D1Database, env: Env, sub: string): Promise<string> {
  const legal = (await lookupLegalNames(env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => new Map<string, string>())).get(sub);
  if (legal) return legal;
  return ((await db.prepare("SELECT name FROM member_profiles WHERE sub = ?").bind(sub).first<{ name: string }>().catch(() => null))?.name ?? "").trim();
}

/** 這位會員是誰邀請的：用畫面帶來的邀請碼（對方瀏覽器自己記住的）；自己邀請自己不算。 */
export async function referrerFor(db: D1Database, env: Env, me: string, code: string | null): Promise<{ sub: string; code: string; name: string } | null> {
  if (!code || !validInviteCode(code)) return null;
  const sub = await inviterOf(env, code);
  if (!sub || sub === me) return null;
  const name = await inviteNameOf(db, env, sub);
  return name ? { sub, code: code.toUpperCase(), name } : null;
}

/** 對方用邀請連結註冊（第一次打開基本資料）：記一筆、通知邀請人（同一位會員只記一次、只通知一次）。 */
export async function claimInvite(db: D1Database, env: Env, me: string, myName: string, inviter: string): Promise<boolean> {
  if (inviter === me) return false;
  const r = await db.prepare("INSERT OR IGNORE INTO invite_claims (member_sub, inviter_sub) VALUES (?, ?)").bind(me, inviter).run();
  if (!r.meta?.changes) return false;
  const who = (await inviteNameOf(db, env, me)) || myName || "一位朋友";
  await notify(db, { sub: inviter }, "invite", "你邀請的朋友註冊了", `${who} 透過你的邀請連結註冊寰宇行動大學`, "/invite").run();
  return true;
}

/** 我的邀請註冊頁的統計與名單。 */
/** 一個被打開過的連結：標題、路徑、總點擊與三種身份＋訪客各幾次。 */
export type InviteLink = { path: string; title: string; clicks: number; amway: number; newcomer: number; non: number; guest: number; lastAt: string };
/** 點擊明細的一列（杜杜龍 2026-12-17）：每一次點擊各一列，新的在上面。 */
export type InviteClick = { path: string; title: string; identity: string; at: string };
export type InviteStats = { recent: InviteClick[]; links: InviteLink[]; clicks: number; clicks30: number; devices: number; joined: number; done: number; people: { name: string; avatar: string; joinedAt: string; doneAt: string | null }[] };
export async function inviteStats(db: D1Database, env: Env, me: string): Promise<InviteStats> {
  const [c, linkRows, rows, recentRows] = await db.batch([
    db.prepare("SELECT COUNT(*) AS n, 0 AS d, SUM(CASE WHEN created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days') THEN 1 ELSE 0 END) AS m FROM invite_clicks WHERE inviter_sub = ?").bind(me),
    db.prepare("SELECT path, MAX(title) AS title, COUNT(*) AS n, SUM(identity = 'amway') AS a, SUM(identity = 'newcomer') AS w, SUM(identity = 'non') AS x, SUM(identity = 'guest' OR identity = '') AS g, MAX(created_at) AS at FROM invite_clicks WHERE inviter_sub = ? GROUP BY path ORDER BY n DESC, at DESC LIMIT 200").bind(me),
    db.prepare("SELECT ic.member_sub AS sub, ic.created_at AS at, ic.done_at AS done, COALESCE(mp.name, '') AS name, COALESCE(mp.avatar, '') AS avatar FROM invite_claims ic LEFT JOIN member_profiles mp ON mp.sub = ic.member_sub WHERE ic.inviter_sub = ? ORDER BY ic.created_at DESC LIMIT 500").bind(me),
    db.prepare("SELECT path, title, identity, created_at AS at FROM invite_clicks WHERE inviter_sub = ? ORDER BY created_at DESC, id DESC LIMIT 200").bind(me),
  ]);
  const cnt = (c!.results[0] ?? {}) as { n?: number; d?: number; m?: number };
  const list = rows!.results as { sub: string; at: string; done: string | null; name: string; avatar: string }[];
  const legal = list.length ? await lookupLegalNames(env.CENTRAL_SERVICE_SECRET, list.map((r) => r.sub)).catch(() => new Map<string, string>()) : new Map<string, string>();
  const links = (linkRows!.results as { path: string; title: string; n: number; a: number; w: number; x: number; g: number; at: string }[]).map((r) => ({ path: r.path, title: r.title || "", clicks: Number(r.n) || 0, amway: Number(r.a) || 0, newcomer: Number(r.w) || 0, non: Number(r.x) || 0, guest: Number(r.g) || 0, lastAt: r.at }));
  const recent = (recentRows!.results as InviteClick[]).map((r) => ({ path: r.path || "", title: r.title || "", identity: r.identity || "guest", at: r.at }));
  return {
    recent,
    links,
    clicks: Number(cnt.n) || 0,
    clicks30: Number(cnt.m) || 0,
    devices: Number(cnt.d) || 0,
    joined: list.length,
    done: list.filter((r) => r.done).length,
    people: list.map((r) => ({ name: legal.get(r.sub) || r.name.trim() || "新會員", avatar: r.avatar, joinedAt: r.at, doneAt: r.done })),
  };
}

/** 我的邀請碼：只有安麗會員、而且填過自己的會員編號才有。 */
export async function myInviteCode(env: Env, sub: string): Promise<string | null> {
  return lockerCodeOf(env, sub).catch(() => null);
}
