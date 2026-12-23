/**
 * Email 通知（Cloudflare Email Service，Worker 綁定 EMAIL）。杜杜龍 2026-12-23 重做，原則「不要過度打擾，只有重要的訊息才可以發 Email」：
 * - 每種通知寄不寄由超級管理員設定（AppSettings.mailModes，預設只有報名結果、申請結果、身分職務、明天開課、課表提醒會寄）。
 * - 先等 10 分鐘：這段時間已經在 App 裡看過就不寄。
 * - 同一個人一小時最多一封：期間又有新的重要通知，合併到下一封。
 * - 寄信服務暫時忙、或會員中心暫時沒回答：不算寄過，之後再寄（最多一天）；不會重複寄。
 * - 站內通知永遠保留；會員可在「通知設定」關掉全部 Email（一個總開關）。信箱寄信當下才向中央查，不保存、不寫進日誌。
 */
import { recordIncident } from "./core/owner-watch.ts";
import { lookupContactEmails, type ContactPurpose } from "./central.ts";
import type { D1Database, Env } from "./d1.ts";
import { loadConfig } from "./ui-config.ts";

export interface Mailer {
  send(msg: { from: { email: string; name: string }; to: string; subject: string; text: string; html: string; headers?: Record<string, string> }): Promise<unknown>;
}

export const SITE = "https://learn.hglobal1985.com";
export const MAIL_FOOTER = "寰宇行動大學。不想收到 Email：登入後到「設定 → 通知設定」關閉。";
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function mailerOf(env: Env): { mailer: Mailer; from: string } | null {
  const mailer = env.EMAIL;
  const from = env.EMAIL_FROM;
  return mailer && from ? { mailer, from } : null;
}

export type MailKind = "notice" | "task" | "digest" | "monthly";
export const logMail = (db: D1Database, sub: string, kind: MailKind, result: "ok" | "retry" | "fail", n = 1, now = Date.now()) =>
  db.prepare("INSERT INTO mail_log (at, member_sub, kind, result, n) VALUES (?, ?, ?, ?, ?)").bind(new Date(now).toISOString(), sub, kind, result, n).run().catch(() => undefined);

/**
 * 寄信服務說的錯誤，值不值得晚點再寄：每日額度用完、太快、服務暫時故障＝之後再寄；信箱不存在、被退過信＝不再寄。
 * 錯誤代碼：https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
 */
export function mailRetryable(e: unknown): boolean {
  const code = String((e as { code?: unknown } | null)?.code ?? "");
  return !/RECIPIENT|HEADER|FIELD|VALIDATION|TOO_LARGE|TOO_MANY|DELIVERY_FAILED|SENDER_NOT_VERIFIED/.test(code);
}

/** 寄一封；回傳 ok／retry（之後再寄）／fail（這個信箱寄不到）。 */
export async function sendMail(env: Env, to: string, mail: { subject: string; text: string; html: string; headers?: Record<string, string> }): Promise<"ok" | "retry" | "fail"> {
  const m = mailerOf(env);
  if (!m) return "fail";
  try {
    await m.mailer.send({ from: { email: m.from, name: "寰宇行動大學" }, to, ...mail });
    return "ok";
  } catch (e) {
    const code = String((e as { code?: unknown } | null)?.code ?? "");
    console.error("email send failed", code || (e instanceof Error ? e.message.replace(/\S+@\S+/g, "…") : "error"));
    const again = mailRetryable(e);
    if (again) await recordIncident(env.DB, "email", code || "寄信服務沒有回應");
    return again ? "retry" : "fail";
  }
}

type Pending = { id: string; recipient_sub: string; type: string; title: string; body: string; link: string };
const MIN = 60_000;
/** 等這麼久還沒在 App 裡看過才寄。 */
export const MAIL_WAIT_MIN = 10;
/** 同一個人兩封通知信至少隔這麼久。 */
export const MAIL_GAP_MIN = 60;

/** 寄出重要通知（mailModes = now）。每分鐘執行一次，一次最多 20 人。回傳寄出的封數。 */
export async function flushEmails(env: Env, now = Date.now()): Promise<number> {
  // 信箱不再保存：沒有中央服務金鑰就無法查詢收件人，直接不寄（站內通知照常）。
  if (!mailerOf(env) || !env.CENTRAL_SERVICE_SECRET) return 0;
  const db = env.DB;
  const iso = (t: number) => new Date(t).toISOString();
  const modes = (await loadConfig(db)).app.mailModes;
  const types = Object.entries(modes).filter(([, m]) => m === "now").map(([k]) => k);
  if (!types.length) return 0;
  const { results } = await db
    .prepare(
      `SELECT id, recipient_sub, type, title, body, link FROM notifications
        WHERE emailed_at IS NULL AND read_at IS NULL AND recipient_sub IS NOT NULL AND created_at >= ?1 AND created_at <= ?2 AND type IN (SELECT value FROM json_each(?3))
          AND recipient_sub NOT IN (SELECT member_sub FROM mail_log WHERE at > ?4 AND kind IN ('notice', 'digest'))
        ORDER BY created_at LIMIT 200`,
    )
    .bind(iso(now - 24 * 60 * MIN), iso(now - MAIL_WAIT_MIN * MIN), JSON.stringify(types), iso(now - MAIL_GAP_MIN * MIN))
    .all<Pending>();
  if (!results.length) return 0;
  const per = new Map<string, Pending[]>();
  for (const r of results) per.set(r.recipient_sub, [...(per.get(r.recipient_sub) ?? []), r]);
  const people = [...per.keys()].slice(0, 20);
  const want = new Set(await emailOn(db, people));
  const unknown = new Set<string>();
  const later = (subs: string[]) => subs.forEach((x) => unknown.add(x));
  const pay = (rows: Pending[]) => rows.some((r) => /^\/(admin\/)?orders\//.test(r.link));
  const ask = people.filter((p) => want.has(p));
  const [payTo, courseTo] = await Promise.all((["payment_notice", "course_notice"] as ContactPurpose[]).map((purpose) => lookupContactEmails(env.CENTRAL_SERVICE_SECRET!, ask.filter((p) => pay(per.get(p)!) === (purpose === "payment_notice")), purpose, later)));
  let sent = 0;
  for (const sub of people) {
    if (unknown.has(sub)) continue; // 會員中心這次沒有回答：還沒寄，下一分鐘再查
    const rows = per.get(sub)!;
    const ids = JSON.stringify(rows.map((r) => r.id));
    // 先標記再寄：同時有兩個排程也只寄一次。
    const claim = await db.prepare("UPDATE notifications SET emailed_at = ? WHERE emailed_at IS NULL AND id IN (SELECT value FROM json_each(?)) RETURNING id").bind(iso(now), ids).all<{ id: string }>();
    const mine = new Set(claim.results.map((x) => x.id));
    const list = rows.filter((r) => mine.has(r.id));
    const to = want.has(sub) ? (payTo!.get(sub) ?? courseTo!.get(sub)) : undefined;
    if (!list.length || !to) continue; // 關掉 Email、沒有信箱：標記過就不再查
    const r = await sendMail(env, to, noticeMail(list));
    await logMail(db, sub, "notice", r, list.length, now);
    if (r === "ok") sent++;
    else if (r === "retry") await db.prepare("UPDATE notifications SET emailed_at = NULL WHERE id IN (SELECT value FROM json_each(?))").bind(ids).run(); // 一小時後再試
  }
  return sent;
}

const abs = (l: string) => `${SITE}${l.startsWith("/") ? l : `/${l}`}`;
/** 重要通知信：一則＝標題就是主旨；好幾則＝合併成一封。 */
export function noticeMail(list: { title: string; body: string; link: string }[]): { subject: string; text: string; html: string } {
  const many = list.length > 1;
  const subject = many ? `${list[0]!.title}（另有 ${list.length - 1} 則通知）` : list[0]!.title;
  const text = `${list.map((n) => `${many ? `【${n.title}】\n` : ""}${n.body ? `${n.body}\n` : ""}查看詳情：${abs(n.link)}`).join("\n\n")}\n\n——\n${MAIL_FOOTER}`;
  const html = mailFrame(
    list
      .map(
        (n) => `<div style="background:#ffffff;border:1px solid #e3e0d5;border-radius:14px;padding:18px 18px 20px;margin:0 0 14px">
<div style="font-size:19px;line-height:1.5;font-weight:700;color:#1b2a22">${esc(n.title)}</div>
${n.body ? `<div style="font-size:16px;line-height:1.7;color:#3b463f;margin-top:8px">${esc(n.body).replace(/\n/g, "<br>")}</div>` : ""}
<div style="margin-top:16px">${mailButton("查看詳情", abs(n.link))}</div></div>`,
      )
      .join(""),
    `<p style="margin:0">${esc(MAIL_FOOTER)}</p>`,
  );
  return { subject, text, html };
}

export const mailButton = (label: string, href: string, color = "#0c603c") =>
  `<a href="${esc(href)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;font-weight:700;font-size:17px;line-height:1.3;padding:13px 24px;border-radius:12px">${esc(label)}</a>`;

/** 全站信件的外框（米色底、寬 600、手機滿版）：重要通知、每日一封、每月報告共用。 */
export function mailFrame(inner: string, footer: string, head = ""): string {
  return `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f8f6ef;font-family:-apple-system,BlinkMacSystemFont,'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif;color:#1b2a22">
<div style="max-width:600px;margin:0 auto;padding:20px 14px 28px">
<div style="font-size:16px;font-weight:800;color:#0c603c;padding:2px 4px 14px"><img src="${SITE}/icon-192.png?v=2" width="28" height="28" alt="" style="vertical-align:middle;border-radius:7px;margin-right:8px">寰宇行動大學</div>
${head}${inner}
<div style="font-size:13px;line-height:1.7;color:#7a7f78;padding:10px 4px 0">${footer}</div>
</div></body></html>`;
}

/**
 * 這些會員當中，沒關掉 Email 的（只查誰要收；信箱本身寄信時才向中央查）。
 * 還沒有聯絡資料列的人（例如剛被指派、還沒登入過的小編）也照寄；信箱由會員中心依同意範圍提供。
 */
export async function emailOn(db: Env["DB"], subs: string[]): Promise<string[]> {
  if (!subs.length) return [];
  const rows = await db.prepare("SELECT member_sub FROM member_contacts WHERE notify_email = 0 AND member_sub IN (SELECT value FROM json_each(?))").bind(JSON.stringify(subs)).all<{ member_sub: string }>();
  const off = new Set(rows.results.map((r) => r.member_sub));
  return [...new Set(subs)].filter((s) => !off.has(s));
}
