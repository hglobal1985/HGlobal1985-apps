/**
 * 每天早上一次的提醒與摘要信（杜杜龍 2026-12-06；2026-12-23 改成「不重複打擾」；設定在「設定 > 通知寄送設定」，存在 AppSettings）：
 * 1. 待辦提醒（digestHour 點 30 分）：新的報名一進來就已經通知過窗口，所以早上只提醒「放超過一天還沒處理」的，同一件三天內不再提醒；
 *    沒有開手機通知的窗口收不到即時的那一次，所以隔天早上就會提醒他。
 * 2. 每天一封的信（同一時間）：Email 寄送方式是「每天一封」的通知（預設只有待辦），把還沒讀的合併成一封寄出（已讀的不寄）。
 * 手機什麼時候可以響在 core/ring.ts；推播送出在 push.ts；重要通知的信在 email.ts。
 */
import type { AppSettings, NoticeType } from "./contract.ts";
import { NOTICE_TYPES, isNoticeType } from "./contract.ts";
import { adminSubs } from "./core/base.ts";
import { reviewerSubs } from "./core/orders.ts";
import { lookupContactEmails } from "./central.ts";
import type { D1Database, Env } from "./d1.ts";
import { emailOn, esc, logMail, mailButton, mailFrame, MAIL_FOOTER, mailerOf, sendMail, SITE } from "./email.ts";
import { loadConfig } from "./ui-config.ts";

const H = 3600_000;
const TW = 8 * H;
/** 同一批待辦隔幾天才再提醒一次。 */
export const TASK_AGAIN_DAYS = 3;

/** 台灣日期與今天的摘要時間（UTC 毫秒）。 */
function digestMoment(now: number, hour: number): { day: string; at: number } {
  const day = new Date(now + TW).toISOString().slice(0, 10);
  return { day, at: Date.parse(`${day}T00:00:00Z`) + hour * H + 30 * 60_000 - TW };
}

type Item = { id: string; kind: "order" | "comment" | "recipe"; at: string };
const countsText = (list: Item[]) => {
  const n = (k: Item["kind"]) => list.filter((x) => x.kind === k).length;
  return [n("order") ? `${n("order")} 筆報名待審核` : "", n("comment") ? `${n("comment")} 則留言被檢舉` : "", n("recipe") ? `${n("recipe")} 篇食譜待審核` : ""].filter(Boolean).join("、");
};

/**
 * 待辦提醒（一天最多一次）：算出每個人的待辦（報名審核依通知對象 reviewerSubs，不含自己的報名；總部另加被檢舉留言與待審食譜），
 * 放超過一天、而且三天內沒提醒過的才提醒。發一則 task（手機推播；「新的待辦」設成每天一封＝也寄信）。回傳發了幾則。
 */
export async function taskDigest(db: D1Database, now: number, app: AppSettings, day: string, secret?: string): Promise<number> {
  const mail = app.mailModes.task === "digest";
  if (!app.taskDigest) return 0;
  const claim = await db.prepare("INSERT OR IGNORE INTO daily_jobs (name, day) VALUES ('task_digest', ?)").bind(day).run();
  if ((claim.meta?.changes ?? 0) === 0) return 0;
  const { results: orders } = await db
    .prepare(
      `SELECT o.id, o.created_at, o.member_sub, o.center_key, o.hglobal,
              (SELECT c.review_group_id FROM order_items i JOIN courses c ON c.id = i.course_id WHERE i.order_id = o.id LIMIT 1) AS group_id,
              (SELECT i.course_id FROM order_items i WHERE i.order_id = o.id LIMIT 1) AS course_id
         FROM orders o WHERE o.status = 'pending' LIMIT 2000`,
    )
    .all<{ id: string; created_at: string; member_sub: string; center_key: string | null; hglobal: number; group_id: string | null; course_id: string | null }>();
  const per = new Map<string, Item[]>();
  const add = (sub: string, x: Item) => void per.set(sub, [...(per.get(sub) ?? []), x]);
  const memo = new Map<string, Promise<string[]>>();
  for (const o of orders)
    for (const sub of await reviewerSubs(db, { centerKey: o.center_key, hglobal: o.hglobal === 1, groupId: o.group_id, courseId: o.course_id, memberSub: o.member_sub }, memo, secret))
      if (sub !== o.member_sub) add(sub, { id: `o:${o.id}`, kind: "order", at: o.created_at });
  const [comments, recipes, admins] = await Promise.all([
    db.prepare("SELECT comment_id AS id, MIN(created_at) AS at FROM comment_reports GROUP BY comment_id LIMIT 200").all<{ id: string; at: string }>(),
    db.prepare("SELECT id, created_at AS at FROM recipes WHERE status = 'pending' LIMIT 200").all<{ id: string; at: string }>(),
    adminSubs(db),
  ]);
  for (const sub of admins) {
    for (const x of comments.results) add(sub, { id: `c:${x.id}`, kind: "comment", at: x.at });
    for (const x of recipes.results) add(sub, { id: `r:${x.id}`, kind: "recipe", at: x.at });
  }
  if (!per.size) return 0;
  const people = JSON.stringify([...per.keys()]);
  const [last, phones] = await Promise.all([
    db.prepare("SELECT member_sub, items, at FROM task_remind WHERE member_sub IN (SELECT value FROM json_each(?))").bind(people).all<{ member_sub: string; items: string; at: string }>(),
    db.prepare("SELECT DISTINCT member_sub AS s FROM push_subscriptions WHERE failures < 3 AND member_sub IN (SELECT value FROM json_each(?))").bind(people).all<{ s: string }>(),
  ]);
  const had = new Map(last.results.map((r) => [r.member_sub, r]));
  const phone = new Set(phones.results.map((r) => r.s));
  const stamp = new Date(now).toISOString();
  const send: { sub: string; list: Item[] }[] = [];
  for (const [sub, all] of per) {
    // 有開手機通知的人，進來當下就響過了：放超過一天才算「該提醒」。沒開的人是第一次知道，隔天早上就提醒。
    const due = all.filter((x) => !phone.has(sub) || Date.parse(x.at) < now - 24 * H);
    if (!due.length) continue;
    const prev = had.get(sub);
    const known = new Set<string>(prev ? (JSON.parse(prev.items) as string[]) : []);
    const again = !prev || Date.parse(prev.at) < now - TASK_AGAIN_DAYS * 24 * H + H;
    if (again || due.some((x) => !known.has(x.id))) send.push({ sub, list: due });
  }
  const row = db.prepare("INSERT INTO notifications (id, recipient_sub, type, group_key, title, body, link, pushed, emailed_at, created_at) VALUES (?, ?, 'task', ?, ?, ?, '/notices', 0, ?, ?)");
  const mark = db.prepare("INSERT INTO task_remind (member_sub, items, at) VALUES (?1, ?2, ?3) ON CONFLICT(member_sub) DO UPDATE SET items = excluded.items, at = excluded.at");
  for (let i = 0; i < send.length; i += 25)
    await db.batch(send.slice(i, i + 25).flatMap(({ sub, list }) => [row.bind(crypto.randomUUID(), sub, `task-digest:${day}`, `有 ${list.length} 件待辦等你處理`, countsText(list), mail ? null : stamp, stamp), mark.bind(sub, JSON.stringify(list.map((x) => x.id)), stamp)]));
  return send.length;
}

type DigestRow = { id: string; recipient_sub: string; type: string; group_key: string | null; title: string; body: string; link: string; cnt: number };

/**
 * 每天一封的信：寄送方式是「每天一封」的通知，摘要時間以前 36 小時內建立、還沒讀、還沒寄的，每人合併成一封（今天的待辦提醒也算）。
 * 每次排程最多處理 25 人，沒寄完的下一次排程（10 分鐘後）接著寄。已讀的不寄；個別的「新的待辦」不逐則列出（由待辦提醒代替）。
 */
export async function digestEmails(env: Env, now: number, app: AppSettings, day: string, at: number): Promise<number> {
  const m = mailerOf(env);
  if (!m || !env.CENTRAL_SERVICE_SECRET) return 0;
  const types = (Object.keys(app.mailModes) as NoticeType[]).filter((k) => app.mailModes[k] === "digest");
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
    const r = await sendMail(env, to, digestMail(x.summary, x.items));
    await logMail(db, x.sub, x.items.length ? "digest" : "task", r, x.items.length || 1, now);
    if (r === "ok") sent++;
  }
  return sent;
}

/** 每天一封的內容（純文字＋HTML）。 */
export function digestMail(summary: { title: string; body: string } | null, items: { title: string; body: string; link: string; cnt: number }[]): { subject: string; text: string; html: string } {
  const url = (l: string) => `${SITE}${l.startsWith("/") ? l : `/${l}`}`;
  const subject = [summary?.title ?? "", items.length ? `${items.length} 則新通知` : ""].filter(Boolean).join("、");
  const lines = items.map((n) => `・${n.title}${n.cnt > 1 ? `（${n.cnt} 次）` : ""}${n.body ? `\n  ${n.body.slice(0, 120)}` : ""}\n  ${url(n.link)}`);
  const text = [summary ? `【${summary.title}】\n${summary.body}\n打開待辦：${url("/notices")}` : "", items.length ? `【新通知】\n${lines.join("\n")}` : "", `——\n${MAIL_FOOTER}`].filter(Boolean).join("\n\n");
  const box = 'style="background:#ffffff;border:1px solid #e3e0d5;border-radius:14px;padding:18px;margin:0 0 14px"';
  const li = items
    .map((n) => `<div style="padding:10px 0;border-top:1px solid #eeebe0"><a href="${esc(url(n.link))}" style="font-size:17px;font-weight:700;color:#0c603c;text-decoration:none">${esc(n.title)}</a>${n.cnt > 1 ? `<span style="color:#7a7f78">（${n.cnt} 次）</span>` : ""}${n.body ? `<div style="font-size:15px;line-height:1.6;color:#55605a;margin-top:2px">${esc(n.body.slice(0, 120))}</div>` : ""}</div>`)
    .join("");
  const html = mailFrame(
    `${summary ? `<div ${box}><div style="font-size:19px;font-weight:700">${esc(summary.title)}</div><div style="font-size:16px;color:#3b463f;margin:8px 0 16px">${esc(summary.body)}</div>${mailButton("打開待辦", url("/notices"))}</div>` : ""}
${items.length ? `<div ${box}><div style="font-size:19px;font-weight:700;margin-bottom:10px">新通知</div>${li}</div>` : ""}`,
    `<p style="margin:0">${esc(MAIL_FOOTER)}</p>`,
  );
  return { subject, text, html };
}

/** 排程（每分鐘）：到了時間（台灣時間 digestHour:30～21:00）就做待辦提醒（一天一次）與每天一封的信（分批寄完）。 */
export async function dailyDigest(env: Env, now = Date.now()): Promise<{ tasks: number; mailed: number }> {
  const app = (await loadConfig(env.DB)).app;
  const { day, at } = digestMoment(now, app.digestHour);
  const twHour = new Date(now + TW).getUTCHours();
  if (now < at || twHour >= 21) return { tasks: 0, mailed: 0 };
  const tasks = await taskDigest(env.DB, now, app, day, env.CENTRAL_SERVICE_SECRET);
  const mailed = await digestEmails(env, now, app, day, at);
  return { tasks, mailed };
}
