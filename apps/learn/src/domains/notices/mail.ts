/**
 * 寄信（Cloudflare Email Service，綁定 EMAIL）：全站唯一的出口 sendMail。
 * 信箱寄的當下才向會員中心問，用完就丟，不存、不寫進任何紀錄。
 */
import type { Base } from "../../kernel/base.ts";
import { inChunks, run, st } from "../../kernel/db.ts";
import { spendStop } from "../../kernel/spend.ts";
import { iso, PLAIN, type PlainLook, SITES, skinFile, type SkinId, twDay } from "../../shared.ts";
import { recordIncident } from "./incident.ts";

export type Mail = { subject: string; text: string; html: string; headers?: Record<string, string> };
export type MailKind = "notice" | "digest" | "weekly";
export const MAIL_FOOTER = "寰宇行動大學。不想收到 Email：登入後到「我的 → 設定」關閉。";
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const siteUrl = (l: string): string => `${SITES.learn}${l.startsWith("/") ? l : `/${l}`}`;

/** 今天可以寄信嗎：沒有設定寄信服務、今天的量用完了、這個月免費的快用完了就不寄（明天再來，不要一直重試）。 */
export async function mailOpen(b: Base): Promise<boolean> {
  if (!b.env.EMAIL || !b.env.EMAIL_FROM) return false;
  if (await st(b.db, "SELECT 1 AS x FROM day_marks WHERE name = 'mail_full' AND day = ?", twDay()).first()) return false;
  return !(await spendStop(b, "mail"));
}
/**
 * 寄一封。ok＝寄了；retry＝服務暫時忙，晚點再寄；full＝今天的量用完，明天再寄；fail＝這個信箱寄不到，不用再試。
 * 錯誤代碼：https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
 */
export async function sendMail(b: Base, to: string, m: Mail): Promise<"ok" | "retry" | "full" | "fail"> {
  try {
    await b.env.EMAIL!.send({ from: { email: b.env.EMAIL_FROM!, name: "寰宇行動大學" }, to, ...m });
    return "ok";
  } catch (e) {
    const code = String((e as { code?: unknown } | null)?.code ?? "");
    console.error("寄信沒有成功：", code || (e instanceof Error ? e.message.replace(/\S+@\S+/g, "（信箱）") : "沒有說明"));
    if (/RECIPIENT|HEADER|FIELD|VALIDATION|TOO_LARGE|TOO_MANY|DELIVERY_FAILED/.test(code)) return "fail";
    await recordIncident(b, "email", code || "寄信服務沒有回應");
    if (!code.includes("DAILY_LIMIT")) return "retry";
    await run(b.db, "INSERT OR IGNORE INTO day_marks (name, day) VALUES ('mail_full', ?)", twDay());
    return "full";
  }
}
export const mailLog = (b: Base, member: string, kind: MailKind, result: "ok" | "retry" | "full" | "fail", n = 1) =>
  st(b.events, "INSERT INTO mail_log (at, member_id, kind, result, n) VALUES (?, ?, ?, ?, ?)", iso(), member, kind, result === "full" ? "retry" : result, n);

/**
 * 這些會員的信箱：不在結果裡的＝沒有信箱、或不同意收信。
 * null＝會員中心這次沒有回答：暫時不知道，晚點再問，不可以當成沒有信箱。會員中心一次最多回 200 位，所以分批問。
 */
export async function mailsOf(b: Base, members: string[]): Promise<Map<string, string> | null> {
  try {
    return new Map(await inChunks([...new Set(members)], 200, async (part) => Object.entries((await b.id.call<{ emails: Record<string, string> }>("mail/find", { members: part })).emails)));
  } catch {
    return null;
  }
}

// ───────── 版型：米色底、寬 600、手機滿版，全站的信都用這一份 ─────────
/** 平常的樣子；過節時每週學習報告換成那一款的（杜杜龍 2026-12-27）。 */
const PLAIN_MAIL = PLAIN.classic;
export const mailButton = (label: string, href: string, look: PlainLook = PLAIN_MAIL): string =>
  `<a href="${esc(href)}" style="display:inline-block;background:${look.main};color:#ffffff;text-decoration:none;font-weight:700;font-size:17px;line-height:1.3;padding:13px 24px;border-radius:12px">${esc(label)}</a>`;
export const mailBox = (inner: string): string => `<div style="background:#ffffff;border:1px solid #e3e0d5;border-radius:14px;padding:18px;margin:0 0 14px">${inner}</div>`;
export function mailFrame(inner: string, footer: string, skin: SkinId = "classic"): string {
  const look = PLAIN[skin];
  const top = look.top ? `<img src="${SITES.learn}/skins/${skin}/${look.top}?v=1" width="572" alt="" style="display:block;width:100%;height:auto;border-radius:14px;margin:0 0 14px">\n` : "";
  return `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:${look.back};font-family:-apple-system,BlinkMacSystemFont,'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif;color:#1b2a22">
<div style="max-width:600px;margin:0 auto;padding:20px 14px 28px">
<div style="font-size:16px;font-weight:800;color:${look.main};padding:2px 4px 14px"><img src="${SITES.learn}${skinFile(skin, "icon-192.png")}" width="28" height="28" alt="" style="vertical-align:middle;border-radius:7px;margin-right:8px">寰宇行動大學</div>
${top}${inner}
<div style="font-size:13px;line-height:1.7;color:#7a7f78;padding:10px 4px 0">${footer}</div>
</div></body></html>`;
}
const foot = `<p style="margin:0">${esc(MAIL_FOOTER)}</p>`;
type Line = { title: string; body: string; link: string };

/** 重要通知：一則＝標題就是主旨；好幾則＝合併成一封。 */
export function noticeMail(list: Line[]): Mail {
  const many = list.length > 1;
  return {
    subject: many ? `${list[0]!.title}（另有 ${list.length - 1} 則通知）` : list[0]!.title,
    text: `${list.map((n) => `${many ? `【${n.title}】\n` : ""}${n.body ? `${n.body}\n` : ""}查看詳情：${siteUrl(n.link)}`).join("\n\n")}\n\n——\n${MAIL_FOOTER}`,
    html: mailFrame(
      list
        .map((n) =>
          mailBox(`<div style="font-size:19px;line-height:1.5;font-weight:700;color:#1b2a22">${esc(n.title)}</div>
${n.body ? `<div style="font-size:16px;line-height:1.7;color:#3b463f;margin-top:8px">${esc(n.body).replace(/\n/g, "<br>")}</div>` : ""}
<div style="margin-top:16px">${mailButton("查看詳情", siteUrl(n.link))}</div>`),
        )
        .join(""),
      foot,
    ),
  };
}
/** 每天一封：待辦提醒＋選了「每天一封」的通知。 */
export function digestMail(todo: Line | null, items: (Line & { n: number })[]): Mail {
  const times = (n: number) => (n > 1 ? `（${n} 次）` : "");
  return {
    subject: [todo?.title ?? "", items.length ? `${items.length} 則新通知` : ""].filter(Boolean).join("、"),
    text: [
      todo ? `【${todo.title}】\n${todo.body}\n打開待辦：${siteUrl(todo.link)}` : "",
      items.length ? `【新通知】\n${items.map((n) => `・${n.title}${times(n.n)}${n.body ? `\n  ${n.body.slice(0, 120)}` : ""}\n  ${siteUrl(n.link)}`).join("\n")}` : "",
      `——\n${MAIL_FOOTER}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    html: mailFrame(
      `${todo ? mailBox(`<div style="font-size:19px;font-weight:700">${esc(todo.title)}</div><div style="font-size:16px;color:#3b463f;margin:8px 0 16px">${esc(todo.body)}</div>${mailButton("打開待辦", siteUrl(todo.link))}`) : ""}
${
  items.length
    ? mailBox(
        `<div style="font-size:19px;font-weight:700;margin-bottom:10px">新通知</div>${items
          .map((n) => `<div style="padding:10px 0;border-top:1px solid #eeebe0"><a href="${esc(siteUrl(n.link))}" style="font-size:17px;font-weight:700;color:#0c603c;text-decoration:none">${esc(n.title)}</a><span style="color:#7a7f78">${times(n.n)}</span>${n.body ? `<div style="font-size:15px;line-height:1.6;color:#55605a;margin-top:2px">${esc(n.body.slice(0, 120))}</div>` : ""}</div>`)
          .join("")}`,
      )
    : ""
}`,
      foot,
    ),
  };
}
