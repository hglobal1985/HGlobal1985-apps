/**
 * LINE／社群分享的預覽卡（杜杜龍 2026-12-02）：加入與邀請連結（/join/…、/lead/…、/teach/…、/admin/…）打開時，伺服器先把網頁標題與說明換成固定格式：
 * 標題：寰宇行動大學回家作業（旁邊是 App 圖示）；說明：課程名稱 | 日期 | 主辦單位（沒填的部分省略）。
 * 只放課程名稱、日期、主辦單位這些本來就寫在分享文字裡的資料，不含任何會員資料；找不到就用預設標題。
 */
import type { Env } from "./env.ts";

export const OG_TITLE = "寰宇行動大學回家作業";
const ymd = (d: string | null) => (d ? d.slice(0, 10).split("-").map(Number).join("/") : "");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Row = Record<string, unknown>;
/** 由網址找出課程的說明文字；不是加入／邀請網址或查不到回 null。 */
export async function ogDescription(env: Env, path: string): Promise<string | null> {
  const m = /^\/(join|lead|teach|admin)\/([^/]+(?:\/[^/]+)?)\/?$/.exec(path);
  if (!m) return null;
  let code: string;
  try {
    code = decodeURIComponent(m[2]!);
  } catch {
    return null;
  }
  const db = env.DB;
  let a: Row | null = null;
  if (m[1] === "join") {
    a = await db.prepare("SELECT title, starts_on, ends_on, host FROM activities WHERE join_code = ?").bind(code).first<Row>();
    if (!a) a = await db.prepare("SELECT a.title, a.starts_on, a.ends_on, a.host FROM groups g JOIN activities a ON a.id = g.activity_id WHERE g.join_code = ?").bind(code).first<Row>();
  } else {
    a = await db.prepare("SELECT a.title, a.starts_on, a.ends_on, a.host FROM invites i JOIN activities a ON a.id = i.activity_id WHERE i.code = ?").bind(`${m[1]}/${code}`).first<Row>();
  }
  if (!a) return null;
  const range = a.starts_on || a.ends_on ? `${ymd(a.starts_on as string | null)}~${ymd(a.ends_on as string | null)}` : "";
  return [String(a.title), range, (a.host as string) || ""].filter(Boolean).join(" | ");
}

/** 把網頁 HTML 的標題與預覽卡標籤換掉。 */
export function injectOg(html: string, origin: string, url: string, description: string | null): string {
  const tags = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(OG_TITLE)}">`,
    `<meta property="og:title" content="${esc(OG_TITLE)}">`,
    ...(description ? [`<meta property="og:description" content="${esc(description)}">`, `<meta name="description" content="${esc(description)}">`] : []),
    `<meta property="og:image" content="${origin}/icon-512.png">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta name="twitter:card" content="summary">`,
  ].join("");
  return html.replace(/<title>[^<]*<\/title>/, `<title>${esc(OG_TITLE)}</title>`).replace("</head>", `${tags}</head>`);
}
