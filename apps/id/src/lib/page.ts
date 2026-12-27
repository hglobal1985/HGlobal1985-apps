/** 會員中心自己的網頁（大門走到一半的那幾頁、緊急頁）。一頁只問一件事，字大、按鈕大，不用網頁程式也能按。 */
import { type Colors, dark, light } from "../../../../packages/kit/src/theme/tokens.ts";
import { stripMeta } from "../../../../packages/skins/strip.ts";
import { randomToken } from "./crypto.ts";

export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** 顏色和行動大學同一份（淺色、深色各一組）；過節時由 dress.ts 換成那一款的。 */
const paint = (c: Colors): string => `--bg:${c.background};--card:${c.surface};--soft:${c.surfaceMuted};--line:${c.border};--text:${c.text};--dim:${c.textMuted};--main:${c.accent};--on:${c.textOnAccent};--link:${c.accentText};--red:${c.danger}`;
const CSS = `
:root{color-scheme:light dark;${paint(light)}}
@media (prefers-color-scheme:dark){:root{${paint(dark)}}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:400 18px/1.7 system-ui,-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;-webkit-text-size-adjust:100%}
main{max-width:440px;margin:0 auto;padding:max(28px,env(safe-area-inset-top)) 20px max(28px,env(safe-area-inset-bottom));min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;justify-content:center;gap:16px}
main.wide{max-width:760px;justify-content:flex-start}
h1{font-size:26px;line-height:1.35;margin:0;text-align:center;text-wrap:balance}
h2{font-size:20px;line-height:1.4;margin:16px 0 0}
p{margin:0;text-align:center;text-wrap:pretty}
main.wide p{text-align:left}
.dim{color:var(--dim);font-size:16px}
.err{color:var(--red);font-weight:600}
.who{display:flex;align-items:center;justify-content:center;gap:12px;font-size:20px;font-weight:600}
.who img,.who span{width:56px;height:56px;border-radius:50%;object-fit:cover;flex:none}
.who span{display:grid;place-items:center;background:var(--main);color:var(--on);font-size:24px}
form{margin:0;display:grid;gap:14px}
.btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:58px;padding:12px 18px;border-radius:16px;border:2px solid var(--main);background:var(--main);color:var(--on);font-family:inherit;font-size:19px;font-weight:600;line-height:1.35;text-align:center;text-decoration:none;cursor:pointer}
.btn.plain{background:var(--card);color:var(--text);border-color:var(--line)}
.btn.line{background:#06C755;border-color:#06C755;color:#fff}
.btn.apple{background:#000;border-color:#000;color:#fff}
.btn.google{background:#fff;border-color:#747775;color:#1F1F1F}
.btn.red{background:var(--red);border-color:var(--red);color:#fff}
.btn svg{flex:none}
.link{color:var(--link);text-align:center;font-size:17px;padding:10px;display:block;background:none;border:0;font-family:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer;width:100%}
label{display:grid;gap:6px;font-weight:600}
input,textarea{width:100%;min-height:56px;padding:12px 14px;border:2px solid var(--line);border-radius:14px;background:var(--card);color:var(--text);font-family:inherit;font-size:18px;font-weight:400;line-height:1.5}
textarea{min-height:104px;resize:vertical}
:focus-visible{outline:3px solid var(--main);outline-offset:3px}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px;display:grid;gap:12px}
`;

export type PageOptions = { title: string; body: string; status?: number; /** 要存進瀏覽器的記號。 */ cookies?: string[]; /** 這一頁自己的小程式（只有自動轉頁用得到）。 */ script?: string; wide?: boolean; headers?: Record<string, string> };

export function page(o: PageOptions): Response {
  const nonce = randomToken(12);
  const headers = new Headers({
    // same-origin：按鈕送出時瀏覽器才會寫明是從這一頁送的（no-referrer 會變成 null，分不出真假）
    "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "same-origin", "x-content-type-options": "nosniff",
    // 只准用這一頁自己帶的樣式和程式；不能被放進別人的網頁裡（防止騙人按）。
    // 不限制 form-action：按完要轉回各款 App 的網址，限制了 Chrome 會連轉址一起擋掉
    "content-security-policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src 'self' https: data:; frame-ancestors 'none'; base-uri 'none'`,
    ...o.headers,
  });
  for (const x of o.cookies ?? []) headers.append("set-cookie", x);
  return new Response(
    `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex">${stripMeta("classic")}<title>${esc(o.title)}</title><style nonce="${nonce}">${CSS}</style></head><body><main${o.wide ? ' class="wide"' : ""}>${o.body}</main>${o.script ? `<script nonce="${nonce}">${o.script}</script>` : ""}</body></html>`,
    { status: o.status ?? 200, headers },
  );
}
/** 轉到另一個網址。 */
export function redirect(to: string, cookies: string[] = [], status = 302): Response {
  const headers = new Headers({ location: to, "cache-control": "no-store", "referrer-policy": "no-referrer" });
  for (const x of cookies) headers.append("set-cookie", x);
  return new Response(null, { status, headers });
}
/** 在網址後面接上參數（空的不接）。 */
export function withQuery(url: string, q: Record<string, string | null | undefined>): string {
  const p = new URLSearchParams(Object.entries(q).filter((x): x is [string, string] => typeof x[1] === "string"));
  return `${url}${url.includes("?") ? "&" : "?"}${p}`;
}

/** 三家的標誌（各家規定的樣子）。 */
export const LOGO: Record<string, string> = {
  google: `<svg width="22" height="22" viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"/><path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.97 10.71a5.4 5.4 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3.01-2.33z"/><path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/></svg>`,
  line: `<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 3C6.5 3 2 6.6 2 11c0 4 3.6 7.300 8.400 7.900.3.1.8.200.9.500.1.300.1.700 0 1l-.1.900c0 .300-.200 1 .900.600 1.100-.5 5.900-3.500 8-6C21.500 14.300 22 12.700 22 11c0-4.400-4.500-8-10-8z"/><path fill="#06C755" d="M8.300 13.300H6.200c-.2 0-.4-.2-.4-.4V9.100c0-.2.2-.4.4-.4h.3c.2 0 .4.200.4.400v3.100h1.400c.2 0 .4.200.4.400v.3c0 .2-.2.400-.4.400zm1.800-.4c0 .2-.2.400-.4.400h-.3c-.2 0-.4-.2-.4-.4V9.100c0-.2.2-.4.4-.4h.3c.2 0 .4.200.4.400v3.800zm4.500 0c0 .2-.2.400-.4.400H14c-.1 0-.3-.1-.4-.2l-1.500-2.100v1.900c0 .2-.2.400-.4.400h-.3c-.2 0-.4-.2-.4-.4V9.100c0-.2.2-.4.4-.4h.3c.1 0 .200.1.300.200l1.500 2.100V9.100c0-.2.200-.4.400-.4h.3c.2 0 .4.200.4.400v3.800zm3.400-3.500c0 .2-.2.400-.4.400h-1.400v.6h1.400c.2 0 .4.200.4.400v.3c0 .2-.2.400-.4.400h-1.400v.6h1.400c.2 0 .4.200.4.400v.3c0 .2-.2.400-.4.400h-2.100c-.2 0-.4-.2-.4-.4V9.100c0-.2.2-.4.4-.4h2.100c.2 0 .4.200.4.400v.300z"/></svg>`,
  apple: `<svg width="20" height="24" viewBox="0 0 170 200" aria-hidden="true"><path fill="#fff" d="M150.400 154.700c-2.600 6-5.700 11.600-9.300 16.700-4.900 7-8.900 11.800-12 14.500-4.800 4.400-9.900 6.700-15.400 6.800-3.900 0-8.700-1.100-14.200-3.400-5.500-2.300-10.600-3.400-15.200-3.400-4.900 0-10.100 1.100-15.700 3.400-5.600 2.300-10.200 3.500-13.600 3.600-5.200.2-10.400-2.100-15.600-7-3.300-2.900-7.500-7.900-12.500-15-5.400-7.500-9.800-16.300-13.200-26.300-3.700-10.800-5.500-21.200-5.500-31.300 0-11.600 2.500-21.600 7.500-30 3.900-6.700 9.200-12 15.700-15.900 6.600-3.900 13.600-5.900 21.200-6 4.200 0 9.600 1.300 16.400 3.800 6.800 2.600 11.100 3.900 13 3.900 1.400 0 6.200-1.500 14.400-4.500 7.700-2.800 14.200-3.900 19.500-3.500 14.400 1.200 25.300 6.900 32.500 17.100-12.900 7.800-19.300 18.800-19.200 32.800.1 11 4.100 20.100 11.900 27.300 3.500 3.400 7.500 6 11.900 7.800-1 2.800-2 5.500-3 8zM119 10c0 8.600-3.100 16.600-9.400 24-7.500 8.800-16.700 13.900-26.600 13.100-.1-1-.2-2.100-.2-3.300 0-8.200 3.600-17.100 10-24.300 3.200-3.700 7.200-6.700 12.100-9.100 4.900-2.400 9.500-3.700 13.900-3.900.1 1.200.2 2.300.2 3.500z"/></svg>`,
};
