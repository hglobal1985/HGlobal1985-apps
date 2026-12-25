/**
 * 會員自己的收信設定（mail_prefs）。沒有這一列＝都收。
 * 每人一組亂數放在信裡的連結，不含會員編號：拿到連結的人只能開關這一種信，做不了別的事。
 */
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows, run, st } from "../../kernel/db.ts";
import { redirect } from "../../kernel/http.ts";

const TOKEN = /^[a-f0-9]{32}$/;
const IN = "(SELECT value FROM json_each(?1))";
export const newToken = (): string => crypto.randomUUID().replace(/-/g, "");

/** 每人一組亂數；沒有就產生。 */
export async function mailTokens(b: Base, members: string[]): Promise<Map<string, string>> {
  const list = JSON.stringify(members.map((m) => [m, newToken()]));
  const [, got] = await b.db.batch<{ m: string; t: string }>([
    st(b.db, "INSERT OR IGNORE INTO mail_prefs (member_id, token, updated_at) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), ?2 FROM json_each(?1)", list, b.now),
    st(b.db, `SELECT member_id AS m, token AS t FROM mail_prefs WHERE member_id IN ${IN}`, JSON.stringify(members)),
  ]);
  return new Map(got!.results.map((r) => [r.m, r.t]));
}
/** 關掉的人：important＝重要通知（關了就什麼信都不寄）、monthly＝每月學習報告。 */
export async function mailOff(b: Base, members: string[], monthly = false): Promise<Set<string>> {
  if (!members.length) return new Set();
  return new Set((await rows<{ m: string }>(b.db, `SELECT member_id AS m FROM mail_prefs WHERE member_id IN ${IN} AND (important = 0${monthly ? " OR monthly = 0" : ""})`, JSON.stringify(members))).map((r) => r.m));
}
export const setPrefs = (b: Base, member: string, v: { important?: boolean; monthly?: boolean }): Stmt =>
  st(
    b.db,
    `INSERT INTO mail_prefs (member_id, important, monthly, token, updated_at) VALUES (?1, COALESCE(?2, 1), COALESCE(?3, 1), ?4, ?5)
     ON CONFLICT(member_id) DO UPDATE SET important = COALESCE(?2, important), monthly = COALESCE(?3, monthly), updated_at = excluded.updated_at`,
    member, v.important === undefined ? null : +v.important, v.monthly === undefined ? null : +v.monthly, newToken(), b.now,
  );

/** 信裡的「按這裡取消」：打開只顯示按鈕，按了才取消（信箱服務會自動先點一次連結檢查安全，不可以一打開就退訂）。 */
export async function unsubPage(b: Base, token: string, press: "off" | "on" | null): Promise<Response> {
  const known = TOKEN.test(token) ? await st(b.db, "SELECT monthly FROM mail_prefs WHERE token = ?", token).first<{ monthly: number }>() : null;
  if (!known) return page("這個連結已經失效", "請登入行動大學，到「我的 → 設定」關閉。", "");
  if (press) await run(b.db, "UPDATE mail_prefs SET monthly = ?, updated_at = ? WHERE token = ?", press === "on" ? 1 : 0, b.now, token);
  const on = press ? press === "on" : known.monthly === 1;
  const act = `/api/v2/mail/unsub?t=${token}`;
  if (on) return page(press ? "已經恢復" : "取消每月學習報告", press ? "下個月會繼續寄給你。" : "按下面的按鈕，以後就不會再寄每月學習報告給你。", form(act, "取消每月學習報告"));
  return page("已經取消", "以後不會再寄每月學習報告給你。想再收到，按一下就恢復。", form(`${act}&on=1`, "恢復每月學習報告"));
}
const form = (action: string, label: string) => `<form method="post" action="${action}"><button>${label}</button></form>`;
const page = (title: string, text: string, more: string): Response =>
  new Response(
    `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}｜寰宇行動大學</title><style>body{margin:0;background:#f8f6ef;color:#1b2a22;font-family:-apple-system,'PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif}main{max-width:480px;margin:12vh auto 0;padding:24px 20px;text-align:center}h1{font-size:24px;margin:0 0 12px}p{font-size:17px;line-height:1.7;color:#3b463f;margin:0 0 22px}button,a{display:inline-block;border:0;background:#0c603c;color:#fff;font:700 18px/1.3 inherit;padding:15px 26px;border-radius:12px;text-decoration:none}a{background:none;color:#0c603c;margin-top:16px}</style></head><body><main><h1>${title}</h1><p>${text}</p>${more}<br><a href="/">回到行動大學</a></main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" } },
  );

/** 從信裡點回來：記下第一次的時間；只能轉到本站自己的網址。 */
export async function mailGo(b: Base, token: string, month: string, to: string): Promise<Response> {
  if (TOKEN.test(token) && /^\d{4}-\d{2}$/.test(month)) b.after(run(b.db, "UPDATE monthly_reports SET back_at = COALESCE(back_at, ?) WHERE month = ? AND member_id = (SELECT member_id FROM mail_prefs WHERE token = ?)", b.now, month, token), "信裡點回來");
  return redirect(/^\/(?![/\\])[^\s\\]*$/.test(to) ? to : "/");
}
