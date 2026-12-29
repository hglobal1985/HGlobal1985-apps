/** 元件的大小，伺服器先畫的畫面（apps/app/stage/view/real）也照這一份，換手時才不會跳。只放數字，不可以引用畫面的東西。 */

/** 進度大頭照（face-ring.tsx）在列表和縮圖的大小（還沒乘平板、簡單畫面的倍數）。 */
export const RING = { size: 60, stroke: 5, gap: 2, badge: 22 } as const;
/** 收合卡片（fold-card.tsx）標題那一列的高度、圖示大小。 */
export const FOLD = { height: 64, icon: 24 } as const;
