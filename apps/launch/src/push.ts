import type { D1Database, Env } from "./d1.ts";

/**
 * 手機推播通知（Web Push，杜杜龍 2026-11-17；2026-12-23 因「經常沒有跳出來」整個重做）：
 * - 全站只有一個出口 `pushToMember`：站內通知、聊天、轉傳、群發、測試都走這裡（以前 4 個地方各寫一份，規則不一樣）。
 *   同一個人的每支裝置同時送、最多等 10 秒、對方忙就當場再試一次，每次結果都記進 push_log（後台看得到送達率）。
 * - `flushPushes` 把還沒推的站內通知推出去：每分鐘一次（worker.ts 的每分鐘排程），有人寫入資料時也馬上做一次。
 *   先占住（pushed = 2）→ 送 → 送到了才算完成（pushed = 1）；中途斷掉或推播服務忙，2 分鐘後自動重送，最多 5 次。
 * - 什麼時候可以響在 core/ring.ts。
 * - 金鑰：VAPID 私鑰（JWK）放在 Cloudflare Secret `VAPID_PRIVATE_JWK`；公鑰由私鑰算出，給瀏覽器訂閱用。沒設定就整個不推播（站內通知照常）。
 */
import { eachLimit } from "../../../packages/server-shared/src/notice-push.ts";
import { deliverPush, encryptPayload, vapidJwk as parseJwk, vapidPublicKey as publicOf, type PushMessage, type PushSub } from "../../../packages/server-shared/src/web-push.ts";
import { chatUnreadTotal, chatDb } from "./core/chat.ts";
import { reminderHour, ringNow } from "./core/ring.ts";
import { loadConfig } from "./ui-config.ts";
export { encryptPayload, type PushMessage };

const SUBJECT = "https://learn.hglobal1985.com";
const vapidJwk = (env: Env) => parseJwk(env.VAPID_PRIVATE_JWK);
/** 給瀏覽器訂閱用的公鑰（65 bytes 未壓縮點，base64url）；沒設定金鑰回 null。 */
export function vapidPublicKey(env: Env): string | null {
  return publicOf(env.VAPID_PRIVATE_JWK);
}

/** 裝置代號：推播網址的雜湊前 16 碼（畫面不顯示推播網址本身：拿到那個網址就能亂推）。前台 lib/web-push.ts 算法相同。 */
export async function deviceId(endpoint: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)));
  return [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** 推播服務是哪一家（送達統計用）：蘋果的裝置、Chrome／Edge／安卓、Firefox、Windows。 */
export function vendorOf(endpoint: string): string {
  let h = "";
  try {
    h = new URL(endpoint).hostname;
  } catch {
    return "other";
  }
  return h.endsWith("push.apple.com") ? "apple" : h.endsWith("googleapis.com") || h.endsWith("google.com") ? "google" : h.endsWith("mozilla.com") ? "mozilla" : h.endsWith("windows.com") ? "windows" : "other";
}
/** 裝置的白話名稱（由登記時的瀏覽器資訊判斷）：「iPhone」「Android 手機・Chrome」「Mac 電腦・Chrome」。 */
export function deviceName(ua: string): string {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android 手機" : "Android 平板") : /Mac OS X|Macintosh/.test(ua) ? "Mac 電腦" : /Windows/.test(ua) ? "Windows 電腦" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux 電腦" : "裝置";
  const br = /Edg(A|iOS)?\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "三星瀏覽器" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return /iPhone|iPad/.test(os) || !br ? os : `${os}・${br}`;
}

export type PushKind = "notice" | "chat" | "bc" | "test";
type Device = PushSub & { user_agent?: string };
export type PushOutcome = { devices: number; ok: number; /** 推播服務暫時忙、值得晚點再送的裝置數。 */ retry: number; each: { endpoint: string; ua: string; r: "ok" | "gone" | "retry" | "error"; status: number }[] };

/** 未讀總數（主畫面圖示的紅點數字）：站內通知＋聊天。讀不到就不帶數字，不影響推播。 */
async function unreadOf(env: Env, sub: string): Promise<number | undefined> {
  try {
    const [a, b] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM notifications WHERE recipient_sub = ? AND read_at IS NULL AND type <> 'task'").bind(sub).first<{ n: number }>(),
      env.CHAT ? chatUnreadTotal(chatDb(env), sub) : 0,
    ]);
    return (a?.n ?? 0) + b;
  } catch {
    return undefined;
  }
}

/**
 * 推一則給一位會員的每一支裝置（全站唯一的推播出口）。失效的裝置自動移除，失敗的累計次數，送達的歸零。
 * light＝群發用：不查未讀數、送達的不逐筆記錄（二十萬人各寫一筆太重），只記失敗。
 */
export async function pushToMember(env: Env, sub: string, msg: PushMessage, opts: { kind: PushKind; noticeId?: string; light?: boolean; fetcher?: typeof fetch }): Promise<PushOutcome> {
  const out: PushOutcome = { devices: 0, ok: 0, retry: 0, each: [] };
  if (!vapidJwk(env)) return out;
  const db = env.DB;
  const devices = (await db.prepare("SELECT endpoint, p256dh, auth, user_agent FROM push_subscriptions WHERE member_sub = ? LIMIT 20").bind(sub).all<Device>()).results;
  out.devices = devices.length;
  if (!devices.length) return out;
  const unread = opts.light || msg.unread !== undefined ? msg.unread : await unreadOf(env, sub);
  const at = new Date().toISOString();
  const writes = [];
  const full: PushMessage = { now: true, kind: opts.kind === "chat" || opts.kind === "bc" ? "chat" : opts.kind === "test" ? "test" : "notice", ...msg, ...(unread !== undefined ? { unread } : {}) };
  const got = await Promise.all(devices.map(async (d) => ({ d, x: await deliverPush(env.VAPID_PRIVATE_JWK, SUBJECT, d, full, opts.fetcher ?? fetch) })));
  for (const { d, x } of got) {
    out.each.push({ endpoint: d.endpoint, ua: d.user_agent ?? "", r: x.r, status: x.status });
    if (x.r === "ok") {
      out.ok++;
      writes.push(db.prepare("UPDATE push_subscriptions SET last_ok_at = ?1, failures = 0 WHERE endpoint = ?2 AND (failures > 0 OR last_ok_at IS NULL OR last_ok_at < ?3)").bind(at, d.endpoint, new Date(Date.now() - (opts.light ? 24 : 1) * 3600_000).toISOString()));
    } else if (x.r === "gone") writes.push(db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(d.endpoint));
    else {
      if (x.r === "retry") out.retry++;
      else writes.push(db.prepare("UPDATE push_subscriptions SET failures = failures + 1 WHERE endpoint = ?").bind(d.endpoint)); // 對方忙不算這支裝置的錯
    }
    if (!opts.light || x.r !== "ok")
      writes.push(
        db
          .prepare("INSERT INTO push_log (at, member_sub, kind, notice_id, device, vendor, result, status, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(at, sub, opts.kind, opts.noticeId ?? null, await deviceId(d.endpoint), vendorOf(d.endpoint), x.r === "ok" ? "ok" : x.r === "gone" ? "gone" : "fail", x.status, x.ms),
      );
  }
  if (writes.length) await db.batch(writes).catch((e) => console.error("push log", e instanceof Error ? e.message : "error"));
  return out;
}

type Pending = { id: string; recipient_sub: string | null; type: string; title: string; body: string; link: string; created_at: string; push_try: number };
const MIN = 60_000;
/** 最多往回找多久：晚上收到、早上才能響的（一般通知最長隔 12～14 小時），再加一點緩衝。更早的就不再響了。 */
const LOOKBACK = 20 * 60 * MIN;
const LEASE = 2 * MIN;
const MAX_TRY = 5;

/**
 * 把還沒推播的站內通知推出去，回傳成功送到的裝置次數。
 * 不會漏：沒有「最近 30 分鐘、一次 30 則」的限制；不會重複：先占住再送；不會吵：已經在 App 裡看過的不推，同一個人一次有好幾則就合併成一則。
 */
export async function flushPushes(env: Env, fetcher: typeof fetch = fetch, now = Date.now()): Promise<number> {
  if (!vapidJwk(env)) return 0;
  const db = env.DB;
  const iso = (t: number) => new Date(t).toISOString();
  const { ok: can, never } = ringNow((await loadConfig(db)).app, now);
  const since = iso(now - LOOKBACK);
  const done = (ids: string[]) => (ids.length ? db.prepare("UPDATE notifications SET pushed = 1 WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)).run() : null);
  const { results } = await db
    .prepare(
      `SELECT id, recipient_sub, type, title, body, link, created_at, push_try FROM notifications
        WHERE pushed <> 1 AND created_at >= ?1 AND (pushed = 0 OR push_at < ?2) AND type IN (SELECT value FROM json_each(?3)) ORDER BY created_at LIMIT 500`,
    )
    .bind(since, iso(now - LEASE), JSON.stringify([...can, ...never]))
    .all<Pending>();
  // 太舊的收尾（下次就不必再掃到）。
  await db.prepare("UPDATE notifications SET pushed = 1 WHERE pushed <> 1 AND created_at < ?").bind(since).run();
  if (!results.length) return 0;
  const people = [...new Set(results.map((r) => r.recipient_sub ?? ""))].filter(Boolean);
  const [owners, read] = await Promise.all([
    db.prepare("SELECT DISTINCT member_sub AS s FROM push_subscriptions WHERE member_sub IN (SELECT value FROM json_each(?))").bind(JSON.stringify(people)).all<{ s: string }>(),
    db.prepare("SELECT id FROM notifications WHERE read_at IS NOT NULL AND id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(results.map((r) => r.id))).all<{ id: string }>(),
  ]);
  const has = new Set(owners.results.map((x) => x.s));
  const seen = new Set(read.results.map((x) => x.id));
  const skip: string[] = [];
  const per = new Map<string, Pending[]>();
  for (const r of results) {
    const late = r.type === "reminder" && Date.parse(r.created_at) < now - 4 * 60 * MIN; // 「明天開課」隔天才響就變成錯的消息
    if (!r.recipient_sub || !has.has(r.recipient_sub) || seen.has(r.id) || late || never.includes(r.type as never) || r.push_try >= MAX_TRY) skip.push(r.id);
    else per.set(r.recipient_sub, [...(per.get(r.recipient_sub) ?? []), r]);
  }
  await done(skip);
  let sent = 0;
  const t0 = Date.now();
  await eachLimit([...per], 6, async ([sub, rows]) => {
    if (Date.now() - t0 > 40_000) return; // 這一輪做太久：剩下的下一分鐘接著做
    const claim = await db
      .prepare("UPDATE notifications SET pushed = 2, push_at = ?1, push_try = push_try + 1 WHERE id IN (SELECT value FROM json_each(?2)) AND (pushed = 0 OR (pushed = 2 AND push_at < ?3)) RETURNING id")
      .bind(iso(now), JSON.stringify(rows.map((r) => r.id)), iso(now - LEASE))
      .all<{ id: string }>();
    const mine = new Set(claim.results.map((x) => x.id));
    const list = rows.filter((r) => mine.has(r.id));
    if (!list.length) return;
    // 三則以上，或是放了一陣子（晚上累積的）兩則以上 → 合併成一則。
    const merge = list.length >= 3 || (list.length >= 2 && Date.parse(list[0]!.created_at) < now - 30 * MIN);
    const links = new Set(list.map((r) => r.link));
    const msgs: { ids: string[]; msg: PushMessage }[] = merge
      ? [{ ids: list.map((r) => r.id), msg: { title: `你有 ${list.length} 則新通知`, body: list.slice(-4).reverse().map((r) => r.title).join("、"), link: links.size === 1 ? list[0]!.link || "/notices" : "/notices", id: `n-${list[list.length - 1]!.id}` } }]
      : list.map((r) => ({ ids: [r.id], msg: { title: r.title, body: r.body, link: r.link || "/notices", id: `n-${r.id}`, ...(r.type === "reminder" ? { ttl: 4 * 3600 } : {}) } }));
    for (const m of msgs) {
      const x = await pushToMember(env, sub, m.msg, { kind: "notice", noticeId: m.ids[0], fetcher });
      sent += x.ok;
      // 全部裝置都是「對方忙」→ 先不算完成，2 分鐘後自動重送；其他情況都算處理完。
      if (x.ok || !x.retry) await done(m.ids);
    }
  });
  // 連續失敗太多次的裝置不再嘗試（他下次打開 App 會自動重新登記）。
  await db.prepare("DELETE FROM push_subscriptions WHERE failures >= 20").run();
  return sent;
}

/**
 * 開課前一天提醒（杜杜龍 2026-11-17）：晚上 8 點之後第一次執行時（提醒種類設成更早就不響時會提早，見 core/ring.ts reminderHour），替「明天開課」的已上架課程（清單卡除外），
 * 通知每位已報名（已開通）的學員。同一門課同一天只發一次（course_reminders）。回傳發出幾則。
 */
export async function courseReminders(env: Env, now = Date.now()): Promise<number> {
  const tw = new Date(now + 8 * 3600 * 1000);
  const db = env.DB;
  if (tw.getUTCHours() < 12 || tw.getUTCHours() < reminderHour((await loadConfig(db)).app)) return 0;
  const today = tw.toISOString().slice(0, 10);
  const tomorrow = new Date(now + 32 * 3600 * 1000).toISOString().slice(0, 10);
  const { results } = await db
    .prepare("SELECT id, title FROM courses WHERE status = 'published' AND is_list = 0 AND substr(event_start, 1, 10) = ? AND NOT EXISTS (SELECT 1 FROM course_reminders r WHERE r.course_id = courses.id AND r.day = ?)")
    .bind(tomorrow, today)
    .all<{ id: string; title: string }>();
  let n = 0;
  for (const c of results) {
    const claim = await db.prepare("INSERT OR IGNORE INTO course_reminders (course_id, day) VALUES (?, ?)").bind(c.id, today).run();
    if (claim.meta?.changes === 0) continue;
    const { results: subs } = await db.prepare("SELECT member_sub FROM enrollments WHERE course_id = ?").bind(c.id).all<{ member_sub: string }>();
    const rows = subs.map((s) => notifyRow(db, s.member_sub, "明天開課提醒", `「${c.title}」明天開課，別忘了準時參加！`, `/course/${c.id}`));
    for (let i = 0; i < rows.length; i += 50) await db.batch(rows.slice(i, i + 50));
    n += rows.length;
  }
  return n;
}
const notifyRow = (db: D1Database, sub: string, title: string, body: string, link: string) =>
  db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link) VALUES (?, ?, 'reminder', ?, ?, ?)").bind(crypto.randomUUID(), sub, title, body, link);
