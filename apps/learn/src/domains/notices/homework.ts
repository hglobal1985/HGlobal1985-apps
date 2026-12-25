/** 寰宇繳作業系統的通知：即時去問，這裡不存副本，看過了也只記在那一邊。讀不到只影響那一小塊。 */
import { bridgePost } from "../../../../../packages/server-shared/src/app-bridge.ts";
import type { Base } from "../../kernel/base.ts";
import { net } from "../../kernel/net.ts";
import type { HomeworkNotices } from "../../shared.ts";

export const HOMEWORK = "https://homework.hglobal1985.com";
/** 同一個帳號的兩支程式有內部通道就走內部通道，沒有就走公開網址；兩種都帶共用密鑰。 */
const ask = <T>(b: Base, path: string, body: object): Promise<T | null> =>
  bridgePost<T>(b.env.APP_BRIDGE_SECRET, `${HOMEWORK}/api/internal/${path}`, body, (u, i) => (b.env.HOMEWORK ? b.env.HOMEWORK.fetch(u, i) : net.fetch(u, i)));

export async function homeworkNotices(b: Base, member: string): Promise<HomeworkNotices> {
  const r = await ask<{ notices?: { id: string; title: string; body: string; link: string; read: boolean; createdAt: string }[] }>(b, "notices", { member_id: member, action: "list" });
  if (!Array.isArray(r?.notices)) return { ok: false, origin: HOMEWORK, items: [] };
  return { ok: true, origin: HOMEWORK, items: r.notices.slice(0, 100).map((n) => ({ id: String(n.id), title: String(n.title).slice(0, 80), body: String(n.body).slice(0, 300), link: String(n.link).startsWith("/") ? String(n.link) : "/", read: !!n.read, at: String(n.createdAt) })) };
}
/** 看過了；id 沒給＝全部。 */
export const readHomework = async (b: Base, member: string, id?: string): Promise<{ ok: boolean }> => ({ ok: !!(await ask<{ ok?: boolean }>(b, "notices", id ? { member_id: member, action: "read", id } : { member_id: member, action: "read_all" }))?.ok });
/** 全站一共交了幾份作業（公開的數字，記 5 分鐘）；讀不到＝null，畫面就不寫數字。 */
export async function homeworkTotal(b: Base): Promise<{ total: number | null }> {
  const had = b.mem.note<number>("homework:total");
  if (had !== undefined) return { total: had };
  const r = await ask<{ activities?: number }>(b, "stats", {});
  if (typeof r?.activities !== "number") return { total: null };
  b.mem.keep("homework:total", r.activities, 5 * 60_000);
  return { total: r.activities };
}
