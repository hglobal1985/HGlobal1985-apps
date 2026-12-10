// 用相對路徑直接讀共用常數：App 的單元測試（node 直接執行）看不懂 @/ 簡寫（杜杜龍 2026-12-09 CI 失敗）。
import { HQ_UNIT } from "../../../../launch/src/contract/media-misc.ts";

/**
 * 中心頁要列哪些卡（杜杜龍 2026-12-08 永久）：有勾「指導單位」的卡（課程卡、清單卡都一樣）不是中心自己的教材，
 * 不列進中心頁的「列表」「縮圖」「附件」；以後新增的也一樣（依卡片當下的 guidanceUnit 判斷，不另存名單）。
 * 2026-12-08 杜杜龍回報中山中心列表出現「第3屆海外旅遊特攻營」的 18 個音檔（那是有勾指導單位的課程卡），同日擴大到課程卡。
 */
export const isCenterOwnCard = (c: { guidanceUnit?: string | null }): boolean => !c.guidanceUnit;
/**
 * 「寰宇總部」中心卡（杜杜龍 2026-12-09）：內容＝所有「指導單位：寰宇總部」或「主辦單位含寰宇總部」的課程卡／清單卡
 * （其他中心則相反：有勾指導單位的卡不列）。判斷唯一一份在這裡，超派、至尊模式中心頁都用它。
 */
export const isHqCenter = (center: string | null | undefined): boolean => (center ?? "").trim() === HQ_UNIT;
const units = (s?: string | null) => (s ?? "").split(/[、,，]/).map((x) => x.trim()).filter(Boolean);
export const isHqCard = (c: { guidanceUnit?: string | null; hostUnit?: string | null }): boolean => c.guidanceUnit === HQ_UNIT || units(c.hostUnit).includes(HQ_UNIT);
/** 這張卡屬不屬於這個中心頁（norm＝中心名稱比對用的正規化）。 */
export const cardInCenter = (c: { guidanceUnit?: string | null; hostUnit?: string | null; hostCenter?: string | null }, center: string, norm: (s: string) => string): boolean =>
  isHqCenter(center) ? isHqCard(c) : norm(c.hostCenter ?? "") === norm(center) && isCenterOwnCard(c);
export const centerListIds = (cards: { id: string; guidanceUnit?: string | null }[], center?: string): string[] => (isHqCenter(center) ? cards : cards.filter(isCenterOwnCard)).map((c) => c.id);
