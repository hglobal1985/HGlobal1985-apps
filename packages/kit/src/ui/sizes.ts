/** 元件的大小，伺服器先畫的畫面（apps/app/stage/view/real）也照這一份，換手時才不會跳。只放數字，不可以引用畫面的東西。 */

/** 進度大頭照（face-ring.tsx）在列表和縮圖的大小（還沒乘平板、簡單畫面的倍數）。 */
export const RING = { size: 60, stroke: 5, gap: 2, badge: 22, play: 26 } as const;
/** 收合卡片（fold-card.tsx）標題那一列的高度、圖示大小。 */
export const FOLD = { height: 64, icon: 24 } as const;
/** 一列最右邊那顆按鈕：左右的空白各往外推多少（row-end.tsx、先畫的那一份 stage/view/real/css.ts）。 */
export const TAIL = { left: 10, right: 14 } as const;
/** 列表每一列標題下面的小字（上台的人、分鐘數）：比一般小字再小一點，獎銜和傳統職業才寫得完（杜杜龍 2026-12-30）。 */
export const ROW_NOTE = { fontSize: 12.5, lineHeight: 17 } as const;
