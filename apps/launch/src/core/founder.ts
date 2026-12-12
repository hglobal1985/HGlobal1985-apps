/**
 * 創辦人（杜杜龍 2026-12-12，規則見 docs/rules/registration-access.md「創辦人」）：本站專屬的權限標籤，只有杜杜龍指定的會員（目前只有王儷凱一位）。
 * 名單存在 ui_settings 的 founders（JSON 陣列，會員 sub），程式庫裡不寫任何會員編號；記憶體記 60 秒。
 * 登入時在職務清單加上 "founder"（畫面顯示「創辦人」）；特殊權限：所有課程免報名直接看、所有人的 Line儲存櫃都看得到、自己的 Line儲存櫃容量不限。
 */
import type { D1Database } from "../d1.ts";

export const FOUNDER_ROLE = "founder";
const KEY = "founders";
let memo: { at: number; set: Set<string> } | null = null;
export const clearFounderMemo = () => void (memo = null);

export async function founderSubs(db: D1Database): Promise<Set<string>> {
  if (memo && Date.now() - memo.at < 60_000) return memo.set;
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>().catch(() => null);
  let list: unknown = [];
  try {
    list = JSON.parse(row?.value ?? "[]");
  } catch {
    list = [];
  }
  const set = new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && !!x) : []);
  memo = { at: Date.now(), set };
  return set;
}
export const isFounder = async (db: D1Database, sub: string | undefined | null): Promise<boolean> => !!sub && (await founderSubs(db)).has(sub);
