/** 小樹長什麼樣子：App（packages/kit 的 skin/classic/tree.tsx）和伺服器先畫的首頁用同一份，換手時才看不出來。 */
export const TREE_BOX = "46 26 100 122";
/** 土堆：兩個橢圓。 */
export const TREE_SOIL = [{ cx: 96, cy: 132, rx: 34, ry: 9, fill: "#8A5A2B" }, { cx: 96, cy: 129, rx: 27, ry: 6, fill: "#A9713B" }] as const;
/** from＝長到第幾階才有；沒有 fill 的是樹幹。 */
const PARTS: readonly { from: number; d: string; fill?: string }[] = [
  { from: 0, d: "M96 128V84" },
  { from: 0, d: "M96 104C84 102 76 94 76 84c12 0 20 8 20 20z", fill: "#2F8A5B" },
  { from: 0, d: "M96 94c10-2 18-10 18-20-12 0-18 8-18 20z", fill: "#5DB383" },
  { from: 2, d: "M96 84C86 83 79 76 79 66c11 0 17 7 17 18z", fill: "#5DB383" },
  { from: 3, d: "M96 80c7-3 12-10 11-19-9 1-13 9-11 19z", fill: "#2F8A5B" },
  { from: 4, d: "M96 66c-8-2-12-8-11-16 8 1 12 7 11 16z", fill: "#2F8A5B" },
  { from: 5, d: "M96 62c6-3 9-9 8-16-8 1-10 8-8 16z", fill: "#F5C842" },
];
export const TREE_TRUNK = "#0C603C";
export const treeParts = (stage: number) => PARTS.filter((x) => stage >= x.from);
/** 越大越高：從土的位置往上長。 */
export const treeGrow = (stage: number): string => `translate(96 128) scale(${0.78 + Math.min(5, Math.max(0, stage)) * 0.06}) translate(-96 -128)`;
