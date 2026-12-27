/** 下載我的資料：一份打開就看得懂的網頁檔（不是給工程師看的格式），內容是會員中心存的、關於他的全部資料。 */
import { light } from "../../../../packages/kit/src/theme/tokens.ts";
import { devices } from "../auth/session.ts";
import { myLogins } from "../auth/identity.ts";
import type { Login } from "../auth/logins.ts";
import type { Ctx } from "../env.ts";
import { rows } from "../lib/db.ts";
import { esc } from "../lib/page.ts";
import { taiwanDate, taiwanTime } from "../lib/when.ts";
import { ROLE_LABEL } from "../../../../packages/shared/src/member.ts";
import { SITES } from "../../../../packages/shared/src/sites.ts";
import { appsUsed } from "./apps.ts";
import { fieldBook, fits, IDENTITY_LABEL } from "./fields.ts";
import { mustPerson } from "./person.ts";
import { placeBook } from "./place.ts";
import { ASK_LABEL, askText } from "./review.ts";
import { numberText, profileView } from "./view.ts";

type Section = { title: string; rows: [string, string][] };
const STATE: Record<string, string> = { waiting: "等審核", approved: "通過", rejected: "沒有通過", replaced: "換成新的申請", withdrawn: "自己取消" };

export async function exportHtml(c: Ctx, id: string, login?: Login): Promise<{ name: string; html: string }> {
  const [x, b, f, apps, logins, asks, social, seen, here] = await Promise.all([
    mustPerson(c, id, { secret: true }), placeBook(c), fieldBook(c), appsUsed(c, id), myLogins(c, id),
    rows<{ field: "center" | "rank" | "consumer"; value: string | null; text: string | null; state: string; created_at: string; decided_at: string | null; why: string | null }>(c.roster, "SELECT field, value, text, state, created_at, decided_at, why FROM requests WHERE member_id = ? ORDER BY created_at DESC LIMIT 200", id),
    rows<{ name: string; url: string; label: string | null }>(c.roster, "SELECT s.name, l.url, l.label FROM social_links l LEFT JOIN social_platforms s ON s.key = l.platform WHERE l.member_id = ? ORDER BY l.pos", id),
    rows<{ doc: string; ver: string; at: string }>(c.vault, "SELECT doc, ver, at FROM consents WHERE member_id = ? ORDER BY at", id),
    login ? devices(c, login) : [],
  ]);
  const v = profileView(x, b, f);
  const url = v.code ? `${SITES.learn}/${v.code}` : null;
  const list: Section[] = [
    {
      title: "基本",
      rows: [["名字", v.name], ["身分", v.identity ? IDENTITY_LABEL[v.identity] : "還沒選"], ["會員編號", v.numbers.length ? v.numbers.map(numberText).join("、") : v.numberUnknown ? "不知道" : "沒有填"], ...(url ? [["個人頁網址", url] as [string, string]] : []), ["加入寰宇帳號", taiwanDate(v.since) ?? ""], ...(v.couple ? [["配偶", v.couple.name] as [string, string]] : []), ...v.roles.map((r): [string, string] => ["職務", `${ROLE_LABEL[r.role]}${r.unitName ? `（${r.unitName}）` : ""}`])],
    },
    { title: "填過的資料", rows: f.list.filter((d) => d.active && fits(d, v.identity) && v.fields[d.key]?.text).map((d) => [d.label, `${v.fields[d.key]!.text}${v.fields[d.key]!.waiting ? `（等審核：${v.fields[d.key]!.waiting!.text}）` : ""}${v.fields[d.key]!.shown ? "" : "（沒有公開）"}`]) },
    { title: "社群連結", rows: social.map((s) => [s.label ?? s.name ?? "連結", s.url]) },
    { title: "審核紀錄", rows: asks.map((a) => [`${taiwanDate(a.created_at)} ${ASK_LABEL[a.field]}`, `${askText(b, a.field, a)}：${STATE[a.state] ?? a.state}${a.decided_at ? `（${taiwanDate(a.decided_at)}）` : ""}`]) },
    { title: "登入方式", rows: logins.map((l) => [l.name, `${l.email ?? "沒有信箱"}，${taiwanDate(l.linkedAt)} 接上`]) },
    { title: "登入中的裝置", rows: here.map((d) => [d.name, `最後使用 ${taiwanTime(d.lastAt)}`]) },
    { title: "用過的 App", rows: apps.filter((a) => a.usedAt).map((a) => [a.name, `最後使用 ${taiwanDate(a.usedAt)}`]) },
    { title: "看過的說明", rows: seen.map((s) => [s.doc === "privacy" ? "個人資料說明" : s.doc, `${s.ver}（${taiwanTime(s.at)}）`]) },
  ];
  return { name: `寰宇會員資料-${v.name.replace(/[\\/:*?"<>|（）]/g, "")}.html`, html: html(v.name, taiwanTime(c.at)!, list.filter((s) => s.rows.length)) };
}
/** 下載回家自己留著的檔案：固定用平常的顏色，不跟著節日換。 */
const html = (name: string, at: string, list: Section[]): string => `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)}的寰宇會員資料</title>
<style>body{font:17px/1.7 system-ui,"PingFang TC","Microsoft JhengHei",sans-serif;color:${light.text};background:${light.background};margin:0;padding:24px 16px}main{max-width:720px;margin:auto}h1{font-size:24px;color:${light.accent}}h2{font-size:19px;color:${light.accent};margin:28px 0 8px}table{width:100%;border-collapse:collapse;background:${light.surface};border-radius:12px;overflow:hidden}td{padding:10px 14px;border-top:1px solid ${light.border};vertical-align:top;overflow-wrap:anywhere}td:first-child{width:34%;color:${light.textMuted};font-weight:600}</style></head>
<body><main><h1>${esc(name)}的寰宇會員資料</h1><p>${esc(at)}（台灣時間）從寰宇會員中心下載。這是會員中心存的、關於你的全部資料；看課紀錄、留言、報名在行動大學裡。</p>
${list.map((s) => `<h2>${esc(s.title)}</h2><table>${s.rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>`).join("\n")}</main></body></html>`;
