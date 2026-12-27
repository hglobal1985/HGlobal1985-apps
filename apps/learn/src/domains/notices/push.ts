/**
 * 手機推播（Web Push）。
 * - 全站只有一個出口 pushTo：站內通知、聊天、群發、測試都走這裡。同一個人的每支裝置同時送、最多等 10 秒，
 *   對方忙就當場再試一次；每次結果都記進 push_log（後台看得到送達率）。
 * - flushPushes 把等著的站內通知送出去：有人發通知時馬上做一次（工作 notices.push），每分鐘再巡一次。
 *   先佔住（push_at 往後兩分鐘）→ 送 → 真的送到才算完成；做到一半斷掉或對方忙，兩分鐘後自動重送，最多 5 次。
 * - 不會吵：已經在 App 裡看過的不推；同一個人一次有好幾則就合成一則；晚上收到的一般通知，早上合成一則補送。
 * - 鑰匙：VAPID 私鑰放在 Cloudflare（VAPID_PRIVATE_JWK），永遠不換，換了大家的手機都要重新同意一次。沒設定＝不推播，站內照常。
 */
import { awayOf } from "../../kernel/away.ts";
import { eachLimit } from "../../../../../packages/server-shared/src/notice-push.ts";
import { type PushMessage, type PushSub, deliverPush, vapidPublicKey } from "../../../../../packages/server-shared/src/web-push.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows, run, st, write } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { sha256 } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";
import { net } from "../../kernel/net.ts";
import { iso, newsOf, SITES } from "../../shared.ts";
import { chatUnread } from "../chat/unread.ts";
import { noticeHome } from "./helper.ts";
import { pushMode, ringAt } from "./ring.ts";

/** 給手機登記用的公鑰；沒設定鑰匙是 null（畫面顯示「還沒開放」）。 */
export const pushKey = (env: Env): string | null => vapidPublicKey(env.VAPID_PRIVATE_JWK);

/** 裝置代號：推播網址的雜湊前 16 碼（前台用同一個算法認出「這一台」）。 */
export const deviceId = async (endpoint: string): Promise<string> => (await sha256(endpoint)).slice(0, 16);
/** 是哪一家的推播服務（送達統計用）。 */
export function vendorOf(endpoint: string): string {
  let h = "";
  try {
    h = new URL(endpoint).hostname;
  } catch {
    return "other";
  }
  return h.endsWith("push.apple.com") ? "apple" : /(^|\.)google(apis)?\.com$/.test(h) ? "google" : h.endsWith("mozilla.com") ? "mozilla" : h.endsWith("windows.com") ? "windows" : "other";
}
/** 裝置的白話名稱：「iPhone」「Android 手機・Chrome」「Mac 電腦・Chrome」。 */
export function deviceName(ua: string): string {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android 手機" : "Android 平板") : /Mac OS X|Macintosh/.test(ua) ? "Mac 電腦" : /Windows/.test(ua) ? "Windows 電腦" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux 電腦" : "裝置";
  const br = /Edg(A|iOS)?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "三星瀏覽器" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return /iPhone|iPad/.test(os) || !br ? os : `${os}・${br}`;
}

/** 每一次送出去的紀錄種類：bc＝群發（人太多，只記失敗的）、unsend＝聊天收回了，把還沒看的那一張換掉。 */
export type PushKind = "notice" | "chat" | "bc" | "test" | "unsend";
export type PushOutcome = { devices: number; ok: number; /** 推播服務暫時忙、值得晚點再送的有幾支。 */ retry: number; each: { id: string; name: string; r: "ok" | "gone" | "retry" | "error"; status: number }[] };
type Device = PushSub & { id: string; member_id: string; ua: string };

/** 還沒讀的總數（主畫面圖示的紅點），和主選單「聊天」上的同一個。查不到就不帶數字，不影響推播。 */
export async function unreadOf(b: Base, member: string): Promise<number | undefined> {
  try {
    const [n, chat] = await Promise.all([noticeUnread(b, member), chatUnread(b, member)]);
    return newsOf({ n, chat });
  } catch {
    return undefined;
  }
}
/** 還沒讀的通知有幾則（「新的待辦」只負責響手機，不算在裡面）。 */
export const noticeUnread = async (b: Base, member: string): Promise<number> => (await rows<{ n: number }>(b.db, "SELECT COUNT(*) AS n FROM notices WHERE member_id = ? AND read_at IS NULL AND type <> 'task'", member))[0]?.n ?? 0;

/**
 * 推一則給一位會員的每一支裝置（全站唯一的推播出口）。失效的裝置當場刪掉，失敗的累計次數，送到的歸零。
 * light＝群發用：不查未讀數、送到的不逐筆記（幾萬人各寫一筆太重），只記失敗的。
 */
export async function pushTo(b: Base, member: string, msg: PushMessage, o: { kind: PushKind; noticeId?: string; light?: boolean }): Promise<PushOutcome> {
  const out: PushOutcome = { devices: 0, ok: 0, retry: 0, each: [] };
  if (!pushKey(b.env) || member.startsWith("@")) return out;
  // 刪除帳號、還在可以回來的期限內：裝置留著（回來就恢復），但什麼都不送
  if ((await awayOf(b)).has(member)) return out;
  let devices = await rows<Device>(b.db, "SELECT endpoint, p256dh, auth, id, member_id, ua FROM push_devices WHERE member_id = ? LIMIT 20", member);
  // 蘋果不能安靜地換掉通知，再送一則反而會多響一次：收回時蘋果的裝置就不送。
  if (o.kind === "unsend") devices = devices.filter((d) => !d.endpoint.includes("push.apple.com"));
  out.devices = devices.length;
  if (!devices.length) return out;
  const unread = o.light || msg.unread !== undefined ? msg.unread : await unreadOf(b, member);
  const full = { now: true, kind: o.kind === "bc" ? "chat" : o.kind, ...msg, ...(unread === undefined ? {} : { unread }) } as PushMessage;
  const at = iso();
  const got = await Promise.all(devices.map(async (d) => ({ d, x: await deliverPush(b.env.VAPID_PRIVATE_JWK, SITES.learn, d, full, (u, i) => net.fetch(String(u), { ...i, redirect: "manual" })) })));
  const save: Stmt[] = [];
  const log: Stmt[] = [];
  for (const { d, x } of got) {
    out.each.push({ id: d.id, name: deviceName(d.ua), r: x.r, status: x.status });
    if (x.r === "ok") {
      out.ok++;
      // 一小時內（群發一天內）記過就不再寫，省寫入。
      save.push(st(b.db, "UPDATE push_devices SET ok_at = ?1, fails = 0 WHERE endpoint = ?2 AND (fails > 0 OR ok_at IS NULL OR ok_at < ?3)", at, d.endpoint, iso(Date.now() - (o.light ? 24 : 1) * 3600_000)));
    } else if (x.r === "gone") save.push(st(b.db, "DELETE FROM push_devices WHERE endpoint = ?", d.endpoint));
    else if (x.r === "retry") out.retry++; // 對方忙，不算這支裝置的錯
    else save.push(st(b.db, "UPDATE push_devices SET fails = fails + 1 WHERE endpoint = ?", d.endpoint));
    if (!o.light || x.r !== "ok") log.push(st(b.events, "INSERT INTO push_log (at, member_id, kind, notice_id, device, vendor, result, status, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", at, member, o.kind, o.noticeId ?? null, d.id, vendorOf(d.endpoint), x.r === "ok" ? "ok" : x.r === "gone" ? "gone" : "fail", x.status, x.ms));
  }
  await Promise.all([write(b.db, save), write(b.events, log)]).catch((e) => console.error("推播紀錄沒寫成：", e instanceof Error ? e.message : e));
  return out;
}

type Wait = { id: string; member_id: string; type: string; title: string; body: string; link: string; created_at: string; push_tries: number; read: number };
const MIN = 60_000;
/** 最多往回找多久：晚上收到、早上才能響的最長隔 14 小時，再加緩衝。更早的就不再響了。 */
const TOO_OLD = 20 * 60 * MIN;
const LEASE = 2 * MIN;
const MAX_TRY = 5;
const IN = "(SELECT value FROM json_each(?))";

/** 送出一批；回這一批看了幾則（0＝沒有要送的了）。 */
async function round(j: Job, now: number): Promise<{ seen: number; sent: number }> {
  const db = j.db;
  const rules = await j.settings("notices");
  const list = await rows<Wait>(db, "SELECT id, member_id, type, title, body, link, created_at, push_tries, read_at IS NOT NULL AS read FROM notices WHERE push_state = 'wait' AND push_at <= ? ORDER BY push_at LIMIT 500", iso(now));
  if (!list.length) return { seen: 0, sent: 0 };
  const people = [...new Set(list.map((r) => r.member_id))];
  const has = new Set((await rows<{ m: string }>(db, `SELECT DISTINCT member_id AS m FROM push_devices WHERE member_id IN ${IN}`, JSON.stringify(people))).map((r) => r.m));
  const done: string[] = [];
  const later = new Map<number, string[]>();
  const per = new Map<string, Wait[]>();
  for (const r of list) {
    const age = now - Date.parse(r.created_at);
    const when = ringAt(rules, pushMode(rules, r.type), now);
    // 沒開手機通知、看過了、太久了、「明天開課」過了四小時（變成錯的消息）、試太多次：不用再推。
    if (when === null || !has.has(r.member_id) || r.read || age > TOO_OLD || (r.type === "reminder" && age > 4 * 60 * MIN) || r.push_tries >= MAX_TRY) done.push(r.id);
    else if (when > now) later.set(when, [...(later.get(when) ?? []), r.id]);
    else per.set(r.member_id, [...(per.get(r.member_id) ?? []), r]);
  }
  const close = (ids: string[]) => st(db, `UPDATE notices SET push_state = 'done' WHERE id IN ${IN}`, JSON.stringify(ids));
  await write(db, [done.length ? close(done) : null, ...[...later].map(([at, ids]) => st(db, `UPDATE notices SET push_at = ? WHERE id IN ${IN}`, iso(at), JSON.stringify(ids)))]);
  let sent = 0;
  await eachLimit([...per], 6, async ([member, mine]) => {
    if (j.left() < 20_000) return; // 這一輪做太久：剩下的下一輪接著做
    const got = new Set((await rows<{ id: string }>(db, `UPDATE notices SET push_at = ?, push_tries = push_tries + 1 WHERE id IN ${IN} AND push_state = 'wait' AND push_at <= ? RETURNING id`, iso(Date.now() + LEASE), JSON.stringify(mine.map((r) => r.id)), iso(now))).map((r) => r.id));
    const all = mine.filter((r) => got.has(r.id));
    if (!all.length) return;
    // 三則以上，或放了一陣子（晚上累積的）兩則以上：合成一則。
    const together = all.length >= 3 || (all.length >= 2 && now - Date.parse(all[0]!.created_at) > 30 * MIN);
    const links = new Set(all.map((r) => r.link));
    const msgs: { ids: string[]; msg: PushMessage }[] = together
      ? [{ ids: all.map((r) => r.id), msg: { title: `你有 ${all.length} 則新通知`, body: all.slice(-4).reverse().map((r) => r.title).join("、"), link: (links.size === 1 && all[0]!.link) || noticeHome(all.map((r) => r.type)), id: `n-${all.at(-1)!.id}` } }]
      : all.map((r) => ({ ids: [r.id], msg: { title: r.title, body: r.body, link: r.link || noticeHome([r.type]), id: `n-${r.id}`, ...(r.type === "reminder" ? { ttl: 4 * 3600 } : {}) } }));
    for (const m of msgs) {
      const x = await pushTo(j, member, m.msg, { kind: "notice", noticeId: m.ids[0] });
      sent += x.ok;
      // 全部的裝置都是「對方忙」→ 先不算完成，兩分鐘後重送；其他都算處理完。
      if (x.ok || !x.retry) await close(m.ids).run();
    }
  });
  return { seen: list.length, sent };
}
/** 把可以送的都送出去（一次最多做到時間快用完）。 */
export async function flushPushes(j: Job, now = Date.now()): Promise<number> {
  if (!pushKey(j.env)) {
    await run(j.db, "UPDATE notices SET push_state = 'done' WHERE push_state = 'wait' AND push_at <= ?", iso(now)); // 沒設定鑰匙：不推播，也不要一直累積
    return 0;
  }
  let sent = 0;
  for (let i = 0; i < 40 && j.left() > 20_000; i++) {
    const r = await round(j, now);
    sent += r.sent;
    if (r.seen < 500) break;
  }
  return sent;
}
