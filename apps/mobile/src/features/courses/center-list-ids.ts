/**
 * 中心頁要列哪些卡（杜杜龍 2026-12-08 永久）：有勾「指導單位」的卡（課程卡、清單卡都一樣）不是中心自己的教材，
 * 不列進中心頁的「列表」「縮圖」「檔案」；以後新增的也一樣（依卡片當下的 guidanceUnit 判斷，不另存名單）。
 * 2026-12-08 杜杜龍回報中山中心列表出現「第3屆海外旅遊特攻營」的 18 個音檔（那是有勾指導單位的課程卡），同日擴大到課程卡。
 */
export const isCenterOwnCard = (c: { guidanceUnit?: string | null }): boolean => !c.guidanceUnit;
export const centerListIds = (cards: { id: string; guidanceUnit?: string | null }[]): string[] => cards.filter(isCenterOwnCard).map((c) => c.id);
