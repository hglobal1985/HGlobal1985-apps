/**
 * 創辦人（杜杜龍 2026-12-12，規則見 docs/rules/registration-access.md「創辦人」）：本站專屬的權限標籤，只有杜杜龍指定的會員（目前只有王儷凱一位）。
 * 名單存在 ui_settings 的 founders（JSON 陣列，會員 sub），程式庫裡不寫任何會員編號；記憶體記 60 秒。
 * 登入時在職務清單加上 "founder"（畫面顯示金黃色膠囊「寰宇創辦人」，放在會員資訊卡下方職務膠囊那一列的最前面，任何人都看得到）；特殊權限：所有課程免報名直接看、所有人的 Line儲存櫃都看得到、自己的 Line儲存櫃容量不限。
 */
import type { D1Database } from "../d1.ts";
import { FOUNDER_LOCKER_LEVEL, toLevel, type LockerLevel } from "../contract/locker.ts";

export const FOUNDER_ROLE = "founder";
/** 對外顯示的名稱（杜杜龍 2026-12-12 更名）：金黃色膠囊，任何人看他的資訊卡都看得到。 */
export const FOUNDER_TITLE = "寰宇創辦人";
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


/**
 * 新增到儲存櫃的檔案／連結用哪個權限（杜杜龍 2026-12-16 永久，不可誤改）：
 * 寰宇創辦人（王儷凱老師）的儲存櫃一律 FOUNDER_LOCKER_LEVEL（寰宇白金以上），不問、不能被前端送來的值蓋掉；
 * LINE、App 上傳、新增連結都一樣。其他人照前端選的（沒選＝預設「我的團隊」）。
 */
export async function lockerNewLevel(db: D1Database, owner: string, asked: unknown): Promise<LockerLevel> {
  return (await isFounder(db, owner)) ? FOUNDER_LOCKER_LEVEL : toLevel(asked);
}
