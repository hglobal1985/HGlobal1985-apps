/**
 * 通知寄送時間的安排（杜杜龍 2026-12-06 通知重新規劃第 3 階段；設定在「設定 > 通知寄送設定」，存在 AppSettings）：
 * 1. 夜間勿擾（quietFrom～quietTo，台灣時間）：這段時間不推播；結束後，同一個人夜裡累積兩則以上就合併成一則「夜間有 N 則新通知」補推，只有一則就照原樣補推。
 *    （Email 不受夜間勿擾影響：信不會吵人。）
 * 2. 每日待辦摘要（digestHour 點 30 分）：有待辦的人（窗口、會長、總部）收到一則推播「今天有 N 件待辦」（taskDigest 開啟時）；
 *    「新的待辦」設成每日摘要時，這則也放進每日摘要信。
 * 3. 每日摘要信（同一時間）：Email 寄送方式是「每日摘要」的通知，把昨天到今天早上還沒讀的合併成一封寄出（已讀的不寄）。
 */
import type { AppSettings, NoticeType } from "./contract.ts";
import { NOTICE_TYPES, isNoticeType } from "./contract.ts";
import { adminSubs } from "./core/base.ts";
import { reviewerSubs } from "./core/orders.ts";
import { lookupContactEmails } from "./central.ts";
import type { D1Database, Env } from "./d1.ts";
import { emailOn, esc, MAIL_FOOTER, mailerOf, SITE } from "./email.ts";
import { loadConfig } from "./ui-config.ts";

const H = 3600_000;
const TW = 8 * H;

/** 夜間勿擾：now 是否在勿擾時段內；不在的話，最近一段已經結束的勿擾時段（UTC 毫秒）。from === to＝不啟用。 */
export function quietWindow(now: number, from: number, to: number): { quiet: boolean; last: { start: number; end: number } | null } {
  if (from === to) return { quiet: false, last: null };
  const len = ((to - from + 24) % 24) * H;
  const tw = now + TW;
  const day0 = Math.floor(tw / 86_400_000) * 86_400_000;
  for (let d = 0; d <= 2; d++) {
    const start = day0 - d * 86_400_000 + from * H;
    if (start > tw) continue;
    if (tw < start + len) return { quiet: true, last: null };
    return { quiet: false, last: { start: start - TW, end: start + len - TW } };
  }
  return { quiet: false, last: null };
}

/**
 * 推播前的夜間勿擾處理（push.ts 的 flushPushes 每次都會先問這裡）：
 * 回傳 null＝現在是勿擾時段、這次不推；否則回傳要找「還沒推播」通知的起點（平常是 30 分鐘內；勿擾結束後 4 小時內從勿擾開始時算）。
 * 勿擾結束後第一次執行時，同一人夜裡累積兩則以上的，標成已推播並改推一則合併的（type task：不進通知清單，原本的通知都還在）。
 */
export async function pushWindow(db: D1Database, now = Date.now(), app?: AppSettings): Promise<number | null> {
  const cfg = app ?? (await loadConfig(db)).app;
  const q = quietWindow(now, cfg.quietFrom, cfg.quietTo);
  if (q.quiet) return null;
  const since = now - 30 * 60_000;
  if (!q.last || now - q.last.end >= 4 * H) return since;
  const from = new Date(q.last.start).toISOString();
  const to = new Date(q.last.end).toISOString();
  const { results } = await db
    .prepare("SELECT recipient_sub AS sub, COUNT(*) AS n FROM notifications WHERE pushed = 0 AND recipient_sub IS NOT NULL AND created_at >= ? AND created_at < ? GROUP BY recipient_sub HAVING COUNT(*) >= 2 LIMIT 200")
    .bind(from, to)
    .all<{ sub: string; n: number }>();
  for (const r of results) {
    // 先標記（同時有兩個排程在跑也只合併一次）。
    const claim = await db.prepare("UPDATE notifications SET pushed = 1 WHERE recipient_sub = ? AND pushed = 0 AND created_at >= ? AND created_at < ?").bind(r.sub, from, to).run();
    const n = claim.meta?.changes ?? 0;
    if (n < 1) continue;
    const latest = await db.prepare("SELECT title FROM notifications WHERE recipient_sub = ? AND type <> 'task' AND created_at >= ? AND created_at < ? ORDER BY created_at DESC LIMIT 3").bind(r.sub, from, to).all<{ title: string }>();
    const body = latest.results.map((x) => x.title).join("、") || "到「通知」查看";
    await db
      .prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed, emailed_at) VALUES (?, ?, 'task', ?, ?, '/notices', 0, ?)")
      .bind(crypto.randomUUID(), r.sub, `夜間有 ${n} 則新通知`, body.slice(0, 600), new Date(now).toISOString())
      .run();
  }
  return Math.min(since, q.last.start);
}

/** 台灣日期與今天的摘要時間（UTC 毫秒）。 */
function digestMoment(now: number, hour: number): { day: string; at: number } {
  const day = new Date(now + TW).toISOString().slice(0, 10);
  return { day, at: Date.parse(`${day}T00:00:00Z`) + hour * H + 30 * 60_000 - TW };
}

type Counts = { orders: number; reported: number; comments: number; recipes: number };
const total = (c: Counts) => c.orders + c.comments + c.recipes;
const countsText = (c: Counts) =>
  [c.orders ? `${c.orders} 筆報名待審核${c.reported ? `（${c.reported} 筆學員已回報繳費）` : ""}` : "", c.comments ? `${c.comments} 則留言被檢舉` : "", c.recipes ? `${c.recipes} 篇食譜待審核` : ""].filter(Boolean).join("、");

/**
 * 每日待辦摘要（一天一次）：算出每個人的待辦（報名審核依通知對象 reviewerSubs，不含自己的報名；總部另加被檢舉留言與待審食譜），
 * 有待辦的人各發一則 task「今天有 N 件待辦」（taskDigest＝推播；「新的待辦」設成每日摘要＝也放進摘要信）。回傳發了幾則。
 */
export async function taskDigest(db: D1Database, now: number, app: AppSettings, day: string, secret?: string): Promise<number> {
  const mail = app.emailModes.task === "digest";
  if (!app.taskDigest && !mail) return 0;
  const claim = await db.prepare("INSERT OR IGNORE INTO daily_jobs (name, day) VALUES ('task_digest', ?)").bind(day).run();
  if ((claim.meta?.changes ?? 0) === 0) return 0;
  const { results: orders } = await db
    .prepare(
      `SELECT o.member_sub, o.center_key, o.hglobal,
              (SELECT c.review_group_id FROM order_items i JOIN courses c ON c.id = i.course_id WHERE i.order_id = o.id LIMIT 1) AS group_id,
              (SELECT i.course_id FROM order_items i WHERE i.order_id = o.id LIMIT 1) AS course_id,
              EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = o.id) AS reported
         FROM orders o WHERE o.status = 'pending' LIMIT 2000`,
    )
    .all<{ member_sub: string; center_key: string | null; hglobal: number; group_id: string | null; course_id: string | null; reported: number }>();
  const per = new Map<string, Counts>();
  const of = (sub: string) => per.get(sub) ?? (per.set(sub, { orders: 0, reported: 0, comments: 0, recipes: 0 }), per.get(sub)!);
  const memo = new Map<string, Promise<string[]>>();
  for (const o of orders) {
    for (const sub of await reviewerSubs(db, { centerKey: o.center_key, hglobal: o.hglobal === 1, groupId: o.group_id, courseId: o.course_id, memberSub: o.member_sub }, memo, secret)) {
      if (sub === o.member_sub) continue;
      const c = of(sub);
      c.orders++;
      if (o.reported) c.reported++;
    }
  }
  const [comments, recipes] = await Promise.all([
    db.prepare("SELECT COUNT(DISTINCT comment_id) AS n FROM comment_reports").first<{ n: number }>().then((r) => r?.n ?? 0),
    db.prepare("SELECT COUNT(*) AS n FROM recipes WHERE status = 'pending'").first<{ n: number }>().then((r) => r?.n ?? 0),
  ]);
  if (comments || recipes) for (const sub of await adminSubs(db)) Object.assign(of(sub), { comments, recipes });
  const stamp = new Date(now).toISOString();
  const rows = [...per].filter(([, c]) => total(c) > 0);
  const stmt = db.prepare("INSERT INTO notifications (id, recipient_sub, type, group_key, title, body, link, pushed, emailed_at, created_at) VALUES (?, ?, 'task', ?, ?, ?, '/notices', ?, ?, ?)");
  for (let i = 0; i < rows.length; i += 50) {
    await db.batch(rows.slice(i, i + 50).map(([sub, c]) => stmt.bind(crypto.randomUUID(), sub, `task-digest:${day}`, `今天有 ${total(c)} 件待辦`, countsText(c), app.taskDigest ? 0 : 1, mail ? null : stamp, stamp)));
  }
  return rows.length;
}

type DigestRow = { id: string; recipient_sub: string; type: string; group_key: string | null; title: string; body: string; link: string; cnt: number };

/**
 * 每日摘要信：寄送方式是「每日摘要」的通知，摘要時間以前 36 小時內建立、還沒讀、還沒寄的，每人合併成一封（今天的待辦摘要也算）。
 * 每次排程最多處理 25 人，沒寄完的下一次排程（10 分鐘後）接著寄。已讀的不寄；個別的「新的待辦」不逐則列出（由待辦摘要代替）。
 */
export async function digestEmails(env: Env, now: number, app: AppSettings, day: string, at: number): Promise<number> {
  const m = mailerOf(env);
  if (!m || !env.CENTRAL_SERVICE_SECRET) return 0;
  const types = (Object.keys(app.emailModes) as NoticeType[]).filter((k) => app.emailModes[k] === "digest");
  if (!types.length) return 0;
  const db = env.DB;
  const since = new Date(at - 36 * H).toISOString();
  const cut = new Date(at).toISOString();
  const where = `emailed_at IS NULL AND read_at IS NULL AND recipient_sub IS NOT NULL AND type IN (${types.map(() => "?").join(",")}) AND created_at >= ? AND (created_at < ? OR group_key = ?)`;
  const args = [...types, since, cut, `task-digest:${day}`];
  const subs = (await db.prepare(`SELECT DISTINCT recipient_sub AS sub FROM notifications WHERE ${where} LIMIT 25`).bind(...args).all<{ sub: string }>()).results.map((r) => r.sub);
  if (!subs.length) return 0;
  const stamp = new Date(now).toISOString();
  const mails: { sub: string; summary: DigestRow | null; items: DigestRow[] }[] = [];
  for (const sub of subs) {
    const rows = (await db.prepare(`SELECT id, recipient_sub, type, group_key, title, body, link, cnt FROM notifications WHERE recipient_sub = ? AND ${where} ORDER BY created_at DESC LIMIT 60`).bind(sub, ...args).all<DigestRow>()).results;
    // 先標記再寄：寧可漏寄也不重複寄（站內通知仍在）。
    let claimed = 0;
    for (let i = 0; i < rows.length; i += 80) {
      const part = rows.slice(i, i + 80);
      claimed += (await db.prepare(`UPDATE notifications SET emailed_at = ? WHERE emailed_at IS NULL AND id IN (${part.map(() => "?").join(",")})`).bind(stamp, ...part.map((r) => r.id)).run()).meta?.changes ?? 0;
    }
    if (!claimed) continue;
    const summary = rows.find((r) => r.group_key === `task-digest:${day}`) ?? null;
    const items = rows.filter((r) => r.type !== "task");
    if (summary || items.length) mails.push({ sub, summary, items });
  }
  if (!mails.length) return 0;
  const want = await emailOn(db, mails.map((x) => x.sub));
  const pay = (x: (typeof mails)[number]) => !!x.summary || x.items.some((r) => isNoticeType(r.type) && NOTICE_TYPES[r.type].group === "order");
  const go = mails.filter((x) => want.includes(x.sub));
  // 會員中心這次沒有回答的人：信還沒寄出，把記號拿掉，下次摘要再一起寄；不會重複寄。
  const unknown = new Set<string>();
  const later = (subs: string[]) => subs.forEach((x) => unknown.add(x));
  const [payTo, courseTo] = await Promise.all([
    lookupContactEmails(env.CENTRAL_SERVICE_SECRET, go.filter(pay).map((x) => x.sub), "payment_notice", later),
    lookupContactEmails(env.CENTRAL_SERVICE_SECRET, go.filter((x) => !pay(x)).map((x) => x.sub), "course_notice", later),
  ]);
  for (const x of unknown) await db.prepare("UPDATE notifications SET emailed_at = NULL WHERE recipient_sub = ? AND emailed_at = ?").bind(x, stamp).run();
  let sent = 0;
  for (const x of go) {
    const to = (pay(x) ? payTo : courseTo).get(x.sub);
    if (!to) continue;
    const mail = digestMail(x.summary, x.items);
    try {
      await m.mailer.send({ from: { email: m.from, name: "寰宇行動大學" }, to, subject: mail.subject, text: mail.text, html: mail.html });
      sent++;
    } catch (e) {
      console.error("digest email failed", e instanceof Error ? e.message : "error");
    }
  }
  return sent;
}

/** 每日摘要信的內容（純文字＋HTML）。 */
export function digestMail(summary: { title: string; body: string } | null, items: { title: string; body: string; link: string; cnt: number }[]): { subject: string; text: string; html: string } {
  const url = (l: string) => `${SITE}${l.startsWith("/") ? l : `/${l}`}`;
  const head = [summary?.title.replace(/^今天有 /, "") ?? "", items.length ? `${items.length} 則新通知` : ""].filter(Boolean).join("、");
  const subject = `每日摘要：${head}`;
  const lines = items.map((n) => `・${n.title}${n.cnt > 1 ? `（${n.cnt} 次）` : ""}${n.body ? `\n  ${n.body.slice(0, 120)}` : ""}\n  ${url(n.link)}`);
  const text = [summary ? `【${summary.title}】\n${summary.body}\n打開待辦：${url("/notices")}` : "", items.length ? `【新通知】\n${lines.join("\n")}` : "", `查看全部通知：${url("/notices")}`, `——\n${MAIL_FOOTER}`].filter(Boolean).join("\n\n");
  const li = items
    .map((n) => `<li style="margin:0 0 10px"><a href="${esc(url(n.link))}" style="font-weight:600;color:#14532d">${esc(n.title)}</a>${n.cnt > 1 ? `<span style="color:#888">（${n.cnt} 次）</span>` : ""}${n.body ? `<br><span style="color:#555">${esc(n.body.slice(0, 120))}</span>` : ""}</li>`)
    .join("");
  const html = `<div style="font-family:sans-serif;line-height:1.6;max-width:560px">
<h3 style="margin:0 0 12px">每日摘要</h3>
${summary ? `<div style="background:#eef6f0;border-radius:10px;padding:12px 14px;margin:0 0 16px"><b>${esc(summary.title)}</b><br>${esc(summary.body)}<br><a href="${esc(url("/notices"))}">打開待辦</a></div>` : ""}
${items.length ? `<h4 style="margin:0 0 8px">新通知（${items.length}）</h4><ul style="padding-left:18px;margin:0 0 16px">${li}</ul>` : ""}
<p><a href="${esc(url("/notices"))}">查看全部通知</a></p><hr><p style="color:#888;font-size:12px">${esc(MAIL_FOOTER)}</p></div>`;
  return { subject, text, html };
}

/** 排程（每 10 分鐘）：到了每日摘要時間（台灣時間 digestHour:30～21:00）就做待辦摘要（一天一次）與每日摘要信（分批寄完）。 */
export async function dailyDigest(env: Env, now = Date.now()): Promise<{ tasks: number; mailed: number }> {
  const app = (await loadConfig(env.DB)).app;
  const { day, at } = digestMoment(now, app.digestHour);
  const twHour = new Date(now + TW).getUTCHours();
  if (now < at || twHour >= 21) return { tasks: 0, mailed: 0 };
  const tasks = await taskDigest(env.DB, now, app, day, env.CENTRAL_SERVICE_SECRET);
  const mailed = await digestEmails(env, now, app, day, at);
  return { tasks, mailed };
}
