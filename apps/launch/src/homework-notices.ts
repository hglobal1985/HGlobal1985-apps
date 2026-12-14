/**
 * 通知頁「繳作業」分頁（杜杜龍 2026-11-28，做法 A）：即時向寰宇繳作業系統讀這位會員的通知，行動大學不存副本、已讀只有一份（在繳作業那邊）。
 * 走內部橋接（packages/server-shared/src/app-bridge.ts，Secret APP_BRIDGE_SECRET）；會員編號一律來自行動大學已驗證的登入，不收前端傳的。
 * 沒設密鑰、對方不可用或逾時：available=false，畫面顯示「暫時讀不到」，不影響其他通知。
 */
import { bridgePost } from "../../../packages/server-shared/src/app-bridge.ts";
import type { HomeworkNotices } from "./contract.ts";
import type { Env } from "./d1.ts";

export const HOMEWORK_ORIGIN = "https://homework.hglobal1985.com";
/** 有內部通道就走內部通道（同帳號 Worker 直連，少一趟公開網路），沒有（本機測試）就照舊走公開網址。 */
const via = (env: Env) => (env.HOMEWORK ? (u: string, i: RequestInit) => env.HOMEWORK!.fetch(u, i) : undefined);
type Remote = { notices?: { id: string; title: string; body: string; link: string; read: boolean; createdAt: string }[] };

export async function loadHomeworkNotices(env: Env, memberId: string): Promise<HomeworkNotices> {
  const r = await bridgePost<Remote>(env.APP_BRIDGE_SECRET, `${HOMEWORK_ORIGIN}/api/internal/notices`, { member_id: memberId, action: "list" }, via(env));
  if (!r || !Array.isArray(r.notices)) return { available: false, notices: [], origin: HOMEWORK_ORIGIN };
  return { available: true, origin: HOMEWORK_ORIGIN, notices: r.notices.slice(0, 100).map((n) => ({ id: String(n.id), title: String(n.title).slice(0, 80), body: String(n.body).slice(0, 300), link: String(n.link).startsWith("/") ? String(n.link) : "/", read: !!n.read, createdAt: String(n.createdAt) })) };
}

/** 標為已讀（id 省略＝全部）。回 false＝沒成功。 */
export async function readHomeworkNotices(env: Env, memberId: string, id?: string): Promise<boolean> {
  const r = await bridgePost<{ ok?: boolean }>(env.APP_BRIDGE_SECRET, `${HOMEWORK_ORIGIN}/api/internal/notices`, id ? { member_id: memberId, action: "read", id } : { member_id: memberId, action: "read_all" }, via(env));
  return !!r?.ok;
}

/** 繳作業全站作業總數（杜杜龍 2026-12-06，課程首頁「繳作業」色帶的數字）：向繳作業讀、記憶體快取 5 分鐘；讀不到回 null（畫面不顯示數字）。 */
let statsCache: { at: number; n: number | null } | null = null;
export async function homeworkTotal(env: Env): Promise<number | null> {
  if (statsCache && Date.now() - statsCache.at < 5 * 60_000) return statsCache.n;
  const r = await bridgePost<{ activities?: number }>(env.APP_BRIDGE_SECRET, `${HOMEWORK_ORIGIN}/api/internal/stats`, {}, via(env));
  const n = typeof r?.activities === "number" ? r.activities : null;
  if (n !== null) statsCache = { at: Date.now(), n };
  return n ?? statsCache?.n ?? null;
}
