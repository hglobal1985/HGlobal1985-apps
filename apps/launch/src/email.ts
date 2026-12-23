/**
 * Email 通知：把「尚未寄出」的站內通知依收件人的設定寄出（Cloudflare Email Service，Worker 綁定 EMAIL）。
 * - 站內通知永遠保留；Email 只是多一個管道，學員可在「通知設定」關閉（一個總開關）。
 * - 每種通知怎麼寄由超級管理員設定（杜杜龍 2026-12-06 第 8 題，AppSettings.emailModes）：這裡只寄「立即寄」的；
 *   「每日摘要」的由 notice-delivery.ts 每天早上合併成一封；「不寄」的不寄。
 * - 沒有設定 EMAIL 綁定（或沒有寄件地址）就完全不動作，通知維持原樣。
 * - 失敗不影響主流程；信箱不寫入日誌。
 */
import { recordIncident } from "./core/owner-watch.ts";
import { lookupContactEmails, type ContactPurpose } from "./central.ts";
import type { Env } from "./d1.ts";
import { loadConfig } from "./ui-config.ts";

export interface Mailer {
  send(msg: { from: { email: string; name: string }; to: string; subject: string; text: string; html: string }): Promise<unknown>;
}

export const SITE = "https://learn.hglobal1985.com";
export const MAIL_FOOTER = "寰宇行動大學。不想收到 Email：登入後到「設定 → 通知設定」關閉。";
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function mailerOf(env: Env): { mailer: Mailer; from: string } | null {
  const mailer = env.EMAIL;
  const from = env.EMAIL_FROM;
  return mailer && from ? { mailer, from } : null;
}

type Pending = { id: string; recipient_sub: string | null; type: string; title: string; body: string; link: string };

/** 寄出最近 30 分鐘內、尚未處理的通知。回傳寄出的封數。 */
export async function flushEmails(env: Env): Promise<number> {
  const m = mailerOf(env);
  // 信箱不再保存：沒有中央服務金鑰就無法查詢收件人，直接不寄（站內通知照常）。
  if (!m || !env.CENTRAL_SERVICE_SECRET) return 0;
  const db = env.DB;
  const modes = (await loadConfig(db)).app.emailModes;
  const now = Object.entries(modes).filter(([, m]) => m === "now").map(([k]) => k);
  if (!now.length) return 0;
  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  const { results } = await db
    .prepare(`SELECT id, recipient_sub, type, title, body, link FROM notifications WHERE emailed_at IS NULL AND created_at >= ? AND type IN (${now.map(() => "?").join(",")}) ORDER BY created_at LIMIT 20`)
    .bind(since, ...now)
    .all<Pending>();
  let sent = 0;
  for (const n of results) {
    // 先標記再寄：寧可漏寄也不重複寄（站內通知仍在）。
    const claim = await db.prepare("UPDATE notifications SET emailed_at = ? WHERE id = ? AND emailed_at IS NULL").bind(new Date().toISOString(), n.id).run();
    if (claim.meta?.changes === 0) continue;
    const purpose: ContactPurpose = /^\/(admin\/)?orders\//.test(n.link) ? "payment_notice" : "course_notice";
    let unknown = false;
    const to = [...(await lookupContactEmails(env.CENTRAL_SERVICE_SECRET, await emailOn(db, n.recipient_sub ? [n.recipient_sub] : []), purpose, () => void (unknown = true))).values()];
    // 會員中心這次沒有回答：信還沒寄出，把記號拿掉、下次再寄（30 分鐘內的都還會再試）；不會重複寄。
    if (unknown) {
      await db.prepare("UPDATE notifications SET emailed_at = NULL WHERE id = ?").bind(n.id).run();
      break; // 這一刻都問不到，剩下的也留到下次
    }
    for (const email of to) {
      try {
        const link = `${SITE}${n.link.startsWith("/") ? n.link : `/${n.link}`}`;
        const text = `${n.body ? `${n.body}\n\n` : ""}查看詳情：${link}\n\n——\n${MAIL_FOOTER}`;
        const html = `<div style="font-family:sans-serif;line-height:1.6"><h3>${esc(n.title)}</h3><p>${esc(n.body).replace(/\n/g, "<br>")}</p><p><a href="${esc(link)}">查看詳情</a></p><hr><p style="color:#888;font-size:12px">${MAIL_FOOTER}</p></div>`;
        await m.mailer.send({ from: { email: m.from, name: "寰宇行動大學" }, to: email, subject: n.title, text, html });
        sent++;
      } catch (e) {
        console.error("email send failed", e instanceof Error ? e.message : "error");
        await recordIncident(db, "email", e instanceof Error ? e.message : "寄信服務沒有回應");
      }
    }
  }
  return sent;
}

/**
 * 這些會員當中，沒關掉 Email 的（只查誰要收；信箱本身寄信時才向中央查）。
 * 還沒有聯絡資料列的人（例如剛被指派、還沒登入過的小編）也照寄；信箱由會員中心依同意範圍提供。
 * 杜杜龍 2026-12-06 第 3 階段：會員只剩一個總開關，每種通知怎麼寄改由超級管理員統一設定（舊的逐項開關不再使用）。
 */
export async function emailOn(db: Env["DB"], subs: string[]): Promise<string[]> {
  const off = new Set<string>();
  for (let i = 0; i < subs.length; i += 80) {
    const part = subs.slice(i, i + 80);
    const rows = await db.prepare(`SELECT member_sub FROM member_contacts WHERE notify_email = 0 AND member_sub IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ member_sub: string }>();
    for (const r of rows.results) off.add(r.member_sub);
  }
  return [...new Set(subs)].filter((s) => !off.has(s));
}
