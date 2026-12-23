/**
 * 寰宇點餐系統 API（/api/*）。每個寫入動作都回傳整場活動的最新狀態（和舊版 Google Apps Script 一樣），前台直接換掉畫面資料。
 * 身分：
 * - 裝置：前台產生的裝置編號（localStorage＋cookie hj_dev，請求帶 x-hj-device）；沒登入時靠它認「自己的點餐」。
 * - 會員：Authorization: Bearer 中央 Access Token；登入後把這台裝置之前點的歸到會員名下（POST /api/claim）。
 * - 管理員：見 central.ts 的 isAdmin。
 * 點餐關閉後，一般人不能新增、修改、刪除、復原（伺服器擋，不只前台）。
 */
import { CentralBusy, isAdmin, isSuper, KeysUnavailable, legalName, legalNameOf, memberOf, TokenExpired, verifyWebhook } from "./central.ts";
import { UPGRADING_MSG } from "../../../packages/server-shared/src/upgrading.ts";
import type { D1Database, Env } from "./env.ts";
import { checkOrder, cleanConfig, type EventRow, parseConfig, publicEvent, type PublicEvent } from "./event.ts";

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) => json({ ok: false, error: { code, message }, ...extra }, status);

/** 會員中心這次沒有回答（不知道身分或權限）：請稍後再試，前台照 Retry-After 自動再問；不可以說沒有權限或沒登入（2026-12-23.1）。 */
const busy = () => json({ ok: false, error: { code: "identity_busy", message: UPGRADING_MSG } }, 503, { "retry-after": "2" });

/** 復原期限（前台顯示 10 分鐘；伺服器多留一點緩衝）。 */
export const RESTORE_MS = 15 * 60 * 1000;

export type OrderRow = {
  id: string;
  event_id: string;
  device_id: string;
  member_sub: string | null;
  name: string;
  referrer: string;
  dish_id: string;
  dish_name: string;
  price: number;
  choice: string;
  upgrade: number;
  upgrade_price: number;
  drink: string;
  fee: number;
  total: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
};
/** 公開的點餐資料（大家都看得到；不含裝置與會員編號）。 */
export type PublicOrder = { id: string; name: string; referrer: string; dishId: string; dishName: string; price: number; choice: string; upgrade: boolean; upgradePrice: number; drink: string; fee: number; total: number; at: number };
const pub = (o: OrderRow): PublicOrder => ({
  id: o.id,
  name: o.name,
  referrer: o.referrer,
  dishId: o.dish_id,
  dishName: o.dish_name,
  price: o.price,
  choice: o.choice,
  upgrade: !!o.upgrade,
  upgradePrice: o.upgrade_price,
  drink: o.drink,
  fee: o.fee,
  total: o.total,
  at: o.created_at,
});

export type State = { ok: true; event: PublicEvent; orders: PublicOrder[]; mine: string[] };

export function deviceOf(req: Request): string {
  const h = req.headers.get("x-hj-device") ?? "";
  const c = /(?:^|;\s*)hj_dev=([a-z0-9]+)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? "";
  const d = /^[a-z0-9]{16,40}$/.test(h) ? h : c;
  return /^[a-z0-9]{16,40}$/.test(d) ? d : "";
}

export const getEvent = (db: D1Database, id: string) => db.prepare("SELECT * FROM events WHERE id = ? AND deleted_at IS NULL").bind(id).first<EventRow>();

/** 首頁顯示哪一場：沒隱藏的活動中，開始時間最晚的那一場。 */
export const currentEvent = (db: D1Database) =>
  db.prepare("SELECT * FROM events WHERE deleted_at IS NULL AND hidden = 0 ORDER BY starts_at DESC, created_at DESC LIMIT 1").first<EventRow>();

/** 一場活動的完整狀態（活動設定、所有點餐、哪些是自己的）。 */
export async function eventState(db: D1Database, ev: EventRow, device: string, sub: string | null): Promise<State> {
  const rows = (await db.prepare("SELECT * FROM orders WHERE event_id = ? AND deleted_at IS NULL ORDER BY created_at, id").bind(ev.id).all<OrderRow>()).results;
  const mine = rows.filter((o) => isOwner(o, device, sub)).map((o) => o.id);
  return { ok: true, event: publicEvent(ev), orders: rows.map(pub), mine };
}

const isOwner = (o: OrderRow, device: string, sub: string | null) => (!!device && o.device_id === device) || (!!sub && o.member_sub === sub);

/** 訂單編號：前段是建立時間（36 進位，和舊版相同格式），後段隨機。 */
const newOrderId = () => Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36).padStart(7, "0").slice(0, 6);

type Ctx = { req: Request; env: Env; db: D1Database; device: string; who: { sub: string; token: string } | null; admin: () => Promise<boolean> };

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, "");
  const method = req.method;
  try {
    if (path === "/version") return json({ app: "hglobal-join", sha: env.GIT_SHA ?? null });
    if (path === "/central/webhook" && method === "POST") return await webhook(req, env);
    let who: Ctx["who"] = null;
    try {
      who = await memberOf(req, env);
    } catch (e) {
      // 會員中心公鑰暫時抓不到：絕不可當成沒登入（登入永久維持規則）；回伺服器忙碌，前台保留登入。
      if (e instanceof KeysUnavailable) return busy();
      throw e;
    }
    let adminMemo: Promise<boolean> | null = null;
    const ctx: Ctx = { req, env, db: env.DB, device: deviceOf(req), who, admin: () => (adminMemo ??= isAdmin(env, who)) };
    const body = method === "GET" || method === "DELETE" ? {} : ((await req.json().catch(() => ({}))) as Record<string, unknown>);

    let m: RegExpExecArray | null;
    if ((m = /^\/events\/([a-z0-9-]+)$/.exec(path)) && method === "GET") return await getState(ctx, m[1]!);
    if ((m = /^\/events\/([a-z0-9-]+)\/orders$/.exec(path)) && method === "POST") return await addOrder(ctx, m[1]!, body);
    if ((m = /^\/orders\/([a-z0-9]+)$/.exec(path)) && method === "PATCH") return await updateOrder(ctx, m[1]!, body);
    if ((m = /^\/orders\/([a-z0-9]+)$/.exec(path)) && method === "DELETE") return await deleteOrder(ctx, m[1]!);
    if (path === "/orders/restore" && method === "POST") return await restoreOrders(ctx, body);
    if ((m = /^\/events\/([a-z0-9-]+)\/clear$/.exec(path)) && method === "POST") return await clearOrders(ctx, m[1]!);
    if ((m = /^\/events\/([a-z0-9-]+)\/status$/.exec(path)) && method === "PUT") return await setStatus(ctx, m[1]!, body);
    if (path === "/me" && method === "GET") return await me(ctx);
    if (path === "/claim" && method === "POST") return await claim(ctx);
    if (path === "/admin/events" && method === "GET") return await adminEvents(ctx);
    if (path === "/admin/events" && method === "POST") return await saveEvent(ctx, null, body);
    if ((m = /^\/admin\/events\/([a-z0-9-]+)$/.exec(path)) && method === "PUT") return await saveEvent(ctx, m[1]!, body);
    if ((m = /^\/admin\/events\/([a-z0-9-]+)$/.exec(path)) && method === "DELETE") return await deleteEvent(ctx, m[1]!);
    if (path === "/admin/admins" && method === "GET") return await listAdmins(ctx);
    if ((m = /^\/admin\/admins\/([^/]{1,128})$/.exec(path)) && method === "DELETE") return await removeAdmin(ctx, decodeURIComponent(m[1]!));
    if (path === "/admin/invites" && method === "POST") return await createInvite(ctx);
    if ((m = /^\/admin-invite\/([a-z0-9]{12,40})$/.exec(path)) && method === "GET") return await inviteInfo(ctx, m[1]!);
    if ((m = /^\/admin-invite\/([a-z0-9]{12,40})\/accept$/.exec(path)) && method === "POST") return await acceptInvite(ctx, m[1]!);
    return fail(404, "not_found", "找不到這個功能");
  } catch (e) {
    if (e instanceof CentralBusy) return busy();
    if (e instanceof TokenExpired) return fail(401, "unauthenticated", "請先登入寰宇會員"); // 前台會先換新的憑證再送一次
    console.error("api error", path, e instanceof Error ? e.message : "unknown");
    return fail(500, "upgrading", UPGRADING_MSG);
  }
}

async function getState(c: Ctx, id: string): Promise<Response> {
  const ev = await getEvent(c.db, id);
  if (!ev) return fail(404, "no_event", "找不到這場活動");
  return json(await eventState(c.db, ev, c.device, c.who?.sub ?? null));
}

/** 點餐已關閉而且不是管理員：回 403 closed（附最新狀態，前台順便更新畫面）。 */
async function closedGuard(c: Ctx, ev: EventRow): Promise<Response | null> {
  if (!ev.closed || (await c.admin())) return null;
  return json({ ...(await eventState(c.db, ev, c.device, c.who?.sub ?? null)), ok: false, error: { code: "closed", message: "點餐已關閉，無法再修改" } }, 403);
}

async function addOrder(c: Ctx, eventId: string, body: Record<string, unknown>): Promise<Response> {
  const ev = await getEvent(c.db, eventId);
  if (!ev) return fail(404, "no_event", "找不到這場活動");
  if (!c.device && !c.who) return fail(400, "no_device", "請重新整理網頁再試一次");
  const closed = await closedGuard(c, ev);
  if (closed) return closed;
  const o = checkOrder(parseConfig(ev.config), body);
  if ("error" in o) return fail(400, "invalid", o.error);
  const now = Date.now();
  const id = newOrderId();
  await c.db
    .prepare(
      "INSERT INTO orders (id, event_id, device_id, member_sub, name, referrer, dish_id, dish_name, price, choice, upgrade, upgrade_price, drink, fee, total, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, ev.id, c.device, c.who?.sub ?? null, o.name, o.referrer, o.dish.id, o.dish.name, o.dish.price, o.choice, o.upgrade ? 1 : 0, o.upgradePrice, o.drink, o.fee, o.total, now, now)
    .run();
  return json({ ...(await eventState(c.db, ev, c.device, c.who?.sub ?? null)), id });
}

async function loadOrder(c: Ctx, id: string): Promise<{ order: OrderRow; ev: EventRow } | Response> {
  const order = await c.db.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first<OrderRow>();
  if (!order) return fail(404, "no_order", "找不到這份點餐");
  const ev = await getEvent(c.db, order.event_id);
  if (!ev) return fail(404, "no_event", "找不到這場活動");
  if (!isOwner(order, c.device, c.who?.sub ?? null) && !(await c.admin())) return fail(403, "not_owner", "只能修改自己登記的餐點");
  const closed = await closedGuard(c, ev);
  return closed ?? { order, ev };
}

async function updateOrder(c: Ctx, id: string, body: Record<string, unknown>): Promise<Response> {
  const r = await loadOrder(c, id);
  if (r instanceof Response) return r;
  if (r.order.deleted_at) return fail(404, "no_order", "這份點餐已經被移除");
  const o = checkOrder(parseConfig(r.ev.config), body);
  if ("error" in o) return fail(400, "invalid", o.error);
  await c.db
    .prepare("UPDATE orders SET name = ?, referrer = ?, dish_id = ?, dish_name = ?, price = ?, choice = ?, upgrade = ?, upgrade_price = ?, drink = ?, fee = ?, total = ?, updated_at = ? WHERE id = ?")
    .bind(o.name, o.referrer, o.dish.id, o.dish.name, o.dish.price, o.choice, o.upgrade ? 1 : 0, o.upgradePrice, o.drink, o.fee, o.total, Date.now(), id)
    .run();
  return json(await eventState(c.db, r.ev, c.device, c.who?.sub ?? null));
}

async function deleteOrder(c: Ctx, id: string): Promise<Response> {
  const r = await loadOrder(c, id);
  if (r instanceof Response) return r;
  if (!r.order.deleted_at)
    await c.db.prepare("UPDATE orders SET deleted_at = ?, deleted_by = ? WHERE id = ?").bind(Date.now(), c.who?.sub ?? c.device, id).run();
  return json(await eventState(c.db, r.ev, c.device, c.who?.sub ?? null));
}

/** 復原誤刪（刪除或清空後 10 分鐘內）：一次可以多筆。 */
async function restoreOrders(c: Ctx, body: Record<string, unknown>): Promise<Response> {
  const ids = (Array.isArray(body.ids) ? body.ids : []).filter((x): x is string => typeof x === "string" && /^[a-z0-9]+$/.test(x)).slice(0, 500);
  if (!ids.length) return fail(400, "invalid", "沒有要復原的點餐");
  let ev: EventRow | null = null;
  const now = Date.now();
  const restore: string[] = [];
  for (const id of ids) {
    const o = await c.db.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first<OrderRow>();
    if (!o || !o.deleted_at || o.deleted_at < now - RESTORE_MS) continue;
    if (ev && ev.id !== o.event_id) continue; // 一次只復原同一場
    ev ??= await getEvent(c.db, o.event_id);
    if (!ev) break;
    if (!isOwner(o, c.device, c.who?.sub ?? null) && !(await c.admin())) continue;
    restore.push(id);
  }
  if (!ev) return fail(404, "no_order", "已經超過可以復原的時間");
  const closed = await closedGuard(c, ev);
  if (closed) return closed;
  if (restore.length) await c.db.batch(restore.map((id) => c.db.prepare("UPDATE orders SET deleted_at = NULL, deleted_by = NULL WHERE id = ?").bind(id)));
  return json({ ...(await eventState(c.db, ev, c.device, c.who?.sub ?? null)), restored: restore.length });
}

async function adminOnly(c: Ctx): Promise<Response | null> {
  if (!c.who) return fail(401, "unauthenticated", "請先登入寰宇會員");
  if (!(await c.admin())) return fail(403, "forbidden", "這個帳號沒有管理員權限");
  return null;
}

async function clearOrders(c: Ctx, eventId: string): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  const ev = await getEvent(c.db, eventId);
  if (!ev) return fail(404, "no_event", "找不到這場活動");
  const ids = (await c.db.prepare("SELECT id FROM orders WHERE event_id = ? AND deleted_at IS NULL").bind(ev.id).all<{ id: string }>()).results.map((r) => r.id);
  await c.db.prepare("UPDATE orders SET deleted_at = ?, deleted_by = ? WHERE event_id = ? AND deleted_at IS NULL").bind(Date.now(), c.who!.sub, ev.id).run();
  return json({ ...(await eventState(c.db, ev, c.device, c.who!.sub)), cleared: ids });
}

async function setStatus(c: Ctx, eventId: string, body: Record<string, unknown>): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  const ev = await getEvent(c.db, eventId);
  if (!ev) return fail(404, "no_event", "找不到這場活動");
  const closed = body.closed === true ? 1 : 0;
  const notice = typeof body.notice === "string" ? body.notice.trim().slice(0, 500) : ev.notice;
  await c.db.prepare("UPDATE events SET closed = ?, notice = ?, updated_at = ? WHERE id = ?").bind(closed, notice, Date.now(), ev.id).run();
  return json(await eventState(c.db, { ...ev, closed, notice }, c.device, c.who!.sub));
}

async function me(c: Ctx): Promise<Response> {
  if (!c.who) return fail(401, "unauthenticated", "尚未登入");
  const [name, admin] = await Promise.all([
    legalNameOf(c.who),
    isAdmin(c.env, c.who, false).catch((e) => {
      if (e instanceof CentralBusy) return undefined;
      throw e;
    }),
  ]);
  // unsure＝會員中心有一項這次沒有回答：前台沿用原本的（管理按鈕不可以消失），隔幾秒自動再問。
  return json({ ok: true, sub: c.who.sub, name: name ?? "", admin: !!admin, ...(name === undefined || admin === undefined ? { unsure: true } : {}) });
}

/** 登入後：把這台裝置之前（沒登入時）點的，歸到會員名下（換手機登入也看得到）。 */
async function claim(c: Ctx): Promise<Response> {
  if (!c.who) return fail(401, "unauthenticated", "尚未登入");
  if (!c.device) return json({ ok: true, claimed: 0 });
  const r = await c.db.prepare("UPDATE orders SET member_sub = ? WHERE device_id = ? AND member_sub IS NULL").bind(c.who.sub, c.device).run();
  return json({ ok: true, claimed: r.meta?.changes ?? 0 });
}

// ───── 活動管理（管理員） ─────
async function adminEvents(c: Ctx): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  const rows = (await c.db.prepare("SELECT * FROM events WHERE deleted_at IS NULL ORDER BY starts_at DESC, created_at DESC").all<EventRow>()).results;
  const counts = (await c.db.prepare("SELECT event_id, COUNT(*) AS n FROM orders WHERE deleted_at IS NULL GROUP BY event_id").all<{ event_id: string; n: number }>()).results;
  const n = new Map(counts.map((x) => [x.event_id, x.n]));
  return json({ ok: true, events: rows.map((r) => ({ ...publicEvent(r), orderCount: n.get(r.id) ?? 0 })) });
}

const EVENT_ID = /^[a-z0-9][a-z0-9-]{1,39}$/;

async function saveEvent(c: Ctx, id: string | null, body: Record<string, unknown>): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 60) : "";
  if (!title) return fail(400, "invalid", "請輸入活動標題");
  const cfg = cleanConfig(body.config);
  if (!cfg.menu.length) return fail(400, "invalid", "菜單至少要有一項");
  const startsAt = typeof body.startsAt === "string" && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(body.startsAt) ? body.startsAt : "";
  const hidden = body.hidden === true ? 1 : 0;
  const now = Date.now();
  if (id === null) {
    const newId = typeof body.id === "string" ? body.id.trim().toLowerCase() : "";
    if (!EVENT_ID.test(newId)) return fail(400, "invalid", "網址代號只能用英文小寫、數字與 -（2～40 個字）");
    if (await c.db.prepare("SELECT id FROM events WHERE id = ?").bind(newId).first()) return fail(409, "exists", "這個網址代號已經用過了，請換一個");
    await c.db
      .prepare("INSERT INTO events (id, title, config, closed, notice, starts_at, hidden, created_at, updated_at) VALUES (?, ?, ?, 0, '', ?, ?, ?, ?)")
      .bind(newId, title, JSON.stringify(cfg), startsAt, hidden, now, now)
      .run();
    return json({ ok: true, id: newId });
  }
  const ev = await getEvent(c.db, id);
  if (!ev) return fail(404, "no_event", "找不到這場活動");
  await c.db.prepare("UPDATE events SET title = ?, config = ?, starts_at = ?, hidden = ?, updated_at = ? WHERE id = ?").bind(title, JSON.stringify(cfg), startsAt, hidden, now, id).run();
  return json({ ok: true, id });
}

async function deleteEvent(c: Ctx, id: string): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  await c.db.prepare("UPDATE events SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL").bind(Date.now(), id).run();
  return json({ ok: true });
}

// ───── 管理員名單與邀請網址（杜杜龍 2026-12-16：管理員一律在 App 內用邀請網址新增，不靠 Cloudflare 變數） ─────
export const INVITE_MS = 24 * 60 * 60 * 1000;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(15))].map((b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);

/** 管理員名單（中央超級管理員不在名單內，永遠是管理員；名單內的管理員與超級管理員都能邀請、刪除）。 */
async function listAdmins(c: Ctx): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  const rows = (await c.db.prepare("SELECT member_sub, name, added_at FROM admins ORDER BY added_at").all<{ member_sub: string; name: string; added_at: number }>()).results;
  const isSup = await isSuper(c.env, c.who!, false).catch(() => false); // 只影響畫面上的一行說明
  return json({ ok: true, me: c.who!.sub, meSuper: isSup, admins: rows.map((r) => ({ sub: r.member_sub, name: r.name || "（未填本名）", addedAt: r.added_at, me: r.member_sub === c.who!.sub })) });
}

async function removeAdmin(c: Ctx, sub: string): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  const r = await c.db.prepare("DELETE FROM admins WHERE member_sub = ?").bind(sub).run();
  if (!r.meta?.changes) return fail(404, "not_found", "名單裡沒有這位管理員（超級管理員不在名單內，不能刪除）");
  return json({ ok: true });
}

/** 產生邀請網址：24 小時有效、只能一人使用。 */
async function createInvite(c: Ctx): Promise<Response> {
  const no = await adminOnly(c);
  if (no) return no;
  const code = newCode();
  const now = Date.now();
  const name = await legalName(c.who!).catch(() => "");
  await c.db.prepare("INSERT INTO admin_invites (code, created_by, created_by_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").bind(code, c.who!.sub, name, now, now + INVITE_MS).run();
  return json({ ok: true, code, url: `${new URL(c.req.url).origin}/admin-invite/${code}`, expiresAt: now + INVITE_MS });
}

type InviteRow = { code: string; created_by: string; created_by_name: string; expires_at: number; used_by: string | null };
async function inviteInfo(c: Ctx, code: string): Promise<Response> {
  const inv = await c.db.prepare("SELECT * FROM admin_invites WHERE code = ?").bind(code).first<InviteRow>();
  if (!inv) return fail(404, "no_invite", "找不到這個邀請，請向邀請人要新的網址");
  const already = c.who ? await isAdmin(c.env, c.who, false).catch(() => false) : false; // 問不到就照樣顯示「接受」，按了也不會有壞處
  const state = inv.used_by ? "used" : inv.expires_at < Date.now() ? "expired" : "ok";
  return json({ ok: true, state, inviter: inv.created_by_name, expiresAt: inv.expires_at, already });
}

async function acceptInvite(c: Ctx, code: string): Promise<Response> {
  if (!c.who) return fail(401, "unauthenticated", "請先用寰宇會員登入");
  const inv = await c.db.prepare("SELECT * FROM admin_invites WHERE code = ?").bind(code).first<InviteRow>();
  if (!inv) return fail(404, "no_invite", "找不到這個邀請，請向邀請人要新的網址");
  if (inv.used_by && inv.used_by !== c.who.sub) return fail(410, "used", "這個邀請網址已經被使用過了，請向邀請人要新的網址");
  if (!inv.used_by && inv.expires_at < Date.now()) return fail(410, "expired", "這個邀請網址已經超過 24 小時，請向邀請人要新的網址");
  const now = Date.now();
  // 搶先標記已使用（只能一人使用：兩個人同時按，只有一個成功）
  if (!inv.used_by) {
    const r = await c.db.prepare("UPDATE admin_invites SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL").bind(c.who.sub, now, code).run();
    if (!r.meta?.changes) return fail(410, "used", "這個邀請網址已經被使用過了，請向邀請人要新的網址");
  }
  const name = await legalName(c.who).catch(() => "");
  await c.db
    .prepare("INSERT INTO admins (member_sub, name, added_at, added_by) VALUES (?, ?, ?, ?) ON CONFLICT(member_sub) DO UPDATE SET name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE admins.name END")
    .bind(c.who.sub, name, now, inv.created_by)
    .run();
  return json({ ok: true });
}

/** 中央 webhook：member.deleted → 從管理員名單移除，並解除這位會員和點餐的連結（點餐內容是本人填的、活動統計要用，保留；不再屬於任何會員）。 */
async function webhook(req: Request, env: Env): Promise<Response> {
  const raw = await req.text();
  if (!env.CENTRAL_WEBHOOK_SECRET) return fail(503, "not_configured", "webhook 尚未設定");
  if (!(await verifyWebhook(env.CENTRAL_WEBHOOK_SECRET, req.headers.get("x-hg-timestamp"), req.headers.get("x-hg-signature"), raw))) return fail(401, "bad_signature", "簽章不正確");
  let ev: { id?: string; type?: string; member_id?: string };
  try {
    ev = JSON.parse(raw);
  } catch {
    return fail(400, "bad_request", "內容不正確");
  }
  const id = String(ev.id ?? req.headers.get("x-hg-event-id") ?? "");
  if (!id) return fail(400, "bad_request", "缺少事件編號");
  const fresh = await env.DB.prepare("INSERT INTO webhook_events (id) VALUES (?) ON CONFLICT(id) DO NOTHING").bind(id).run();
  if (!fresh.meta?.changes) return json({ ok: true, duplicate: true });
  if (ev.type === "member.deleted" && typeof ev.member_id === "string" && ev.member_id)
    await env.DB.batch([
      env.DB.prepare("UPDATE orders SET member_sub = NULL WHERE member_sub = ?").bind(ev.member_id),
      env.DB.prepare("DELETE FROM admins WHERE member_sub = ?").bind(ev.member_id),
    ]);
  return json({ ok: true });
}
