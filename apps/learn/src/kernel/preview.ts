/**
 * 預覽版：同一支程式多放一個還沒上線的版本（流量 0%），只有打開過 /preview 的手機看得到，資料和正式版共用。
 * 帶著 hg_preview=1 的請求由 Cloudflare 的規則交給預覽版；目前的預覽版記在 KV「learn:preview」，都由部署腳本寫。
 */
import type { PreviewInfo } from "../shared.ts";
import type { Env } from "./env.ts";

const KV = "learn:preview";
const COOKIE = "hg_preview";
export type PreviewNow = { id: string; sha: string; branch: string; note: string; at: string };
export const previewNow = (env: Env): Promise<PreviewNow | null> => env.SHARED.get<PreviewNow>(KV, "json").then((r) => (r?.id ? r : null), () => null);
export const previewCookie = (on: boolean): string => `${COOKIE}=${on ? 1 : ""}; Path=/; Max-Age=${on ? 31_536_000 : 0}; Secure; SameSite=Lax`;

/** 部署腳本把沒有內容的變數寫成「-」（Cloudflare 不收空白的）。 */
export const said = (v: string | undefined): string => (v && v !== "-" ? v : "");
type Asked = { env: Env; req: Request; writes: boolean };
const inside = (req: Request): boolean => new RegExp(`(?:^|;\\s*)${COOKIE}=[^;\\s]`).test(req.headers.get("cookie") ?? "");
/**
 * 這個人正在看預覽版。一定要連 Cookie 一起看：Cloudflare 後台新增機密時會拿最後上傳的那一版當正式版，
 * 那一版剛好是預覽版的話，沒有 Cookie 的人還是要當成正式版。
 */
export function previewOf(c: Pick<Asked, "env" | "req">): PreviewInfo | null {
  if (c.env.PREVIEW !== "1" || !inside(c.req)) return null;
  return { branch: said(c.env.PREVIEW_BRANCH), note: said(c.env.PREVIEW_NOTE), changes: (c.env.PREVIEW_CHANGES ?? "").split("｜").map((x) => said(x.trim())).filter(Boolean) };
}
/** 預覽版正在換新的那幾秒，看預覽版的人會掉到正式版：正式版看不懂新的欄位，存檔會漏資料，先請他等一下再存。 */
export const switching = async (c: Asked): Promise<boolean> => c.writes && c.env.PREVIEW !== "1" && inside(c.req) && (await previewNow(c.env)) !== null;
