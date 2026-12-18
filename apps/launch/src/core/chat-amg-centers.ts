import type { D1Database } from "../d1.ts";

/**
 * 聊天「會後會」優先的中心（杜杜龍 2026-12-18）：這些中心的會員打開聊天時，第三顆膠囊一開始就是「會後會」（再按一下切回「中心」）。
 * 名單存在 ui_settings 的 chat_amg_centers（JSON 陣列，中心名稱一律是會員中心的正式名稱）；後台「聊天：會後會優先的中心」可以新增、刪除。
 * 還沒存過＝預設三個中心：台中、高雄、民權（比對中心名稱裡有這幾個字）。記憶體 60 秒。
 */
export const AMG_KEY = "chat_amg_centers";
export const AMG_DEFAULT_WORDS = ["台中", "高雄", "民權"];
let memo: { at: number; list: string[] | null } | null = null;
export const clearAmgCenters = () => void (memo = null);

/** 存過的名單；還沒存過回 null（用預設）。 */
export async function storedAmgCenters(db: D1Database): Promise<string[] | null> {
  if (memo && Date.now() - memo.at < 60_000) return memo.list;
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(AMG_KEY).first<{ value: string }>().catch(() => null);
  let list: string[] | null = null;
  try {
    const v: unknown = row ? JSON.parse(row.value) : null;
    list = Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : null;
  } catch {
    list = null;
  }
  memo = { at: Date.now(), list };
  return list;
}
export async function saveAmgCenters(db: D1Database, list: string[]): Promise<void> {
  const clean = [...new Set(list.map((x) => x.trim()).filter(Boolean))].slice(0, 100);
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(AMG_KEY, JSON.stringify(clean)).run();
  memo = null;
}
/** 預設三個中心對應到會員中心的正式名稱（中心名稱裡有「台中」「高雄」「民權」）。 */
export const defaultAmgCenters = (central: string[]) => central.filter((c) => AMG_DEFAULT_WORDS.some((w) => c.includes(w)));
/** 我的中心是不是「會後會優先」。 */
export async function amgFirst(db: D1Database, centerLabel: string): Promise<boolean> {
  const label = centerLabel.trim();
  if (!label) return false;
  const list = await storedAmgCenters(db);
  return list ? list.includes(label) : AMG_DEFAULT_WORDS.some((w) => label.includes(w));
}
