import { TREE_BOX } from "../../shared/src/walk/tree-shape.ts";
import { XMAS_SNOW, xmasGrow, xmasTree } from "./paint.ts";

/** 伺服器先畫的首頁：小樹換成耶誕樹（App 裡的是 app/tree.tsx）。 */
export const homeTree = (stage: number): string =>
  `<svg class="xt" viewBox="${TREE_BOX}">${XMAS_SNOW.map((x) => `<ellipse cx="${x.cx}" cy="${x.cy}" rx="${x.rx}" ry="${x.ry}" fill="${x.fill}"/>`).join("")}<g transform="${xmasGrow(stage)}">${xmasTree(stage).map((x) => `<path d="${x.d}" fill="${x.fill ?? "none"}"${x.line ? ` stroke="${x.line}"` : ""}/>`).join("")}</g></svg>`;
