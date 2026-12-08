/**
 * 中心頁「列表」要列哪些卡（杜杜龍 2026-12-08 永久）：有勾「指導單位」的清單卡不是中心自己的教材，不列進中心頁的列表、縮圖、檔案（2026-12-08 同日擴大）；
 * 以後新增的也一樣（依卡片當下的 guidanceUnit 判斷，不另存名單）。課程卡、沒勾指導單位的清單卡照常列。
 */
export const centerListIds = (cards: { id: string; isList?: boolean; guidanceUnit?: string }[]): string[] => cards.filter((c) => !(c.isList && c.guidanceUnit)).map((c) => c.id);
