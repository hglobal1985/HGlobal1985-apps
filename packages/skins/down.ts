/** 升級中、沒有網路的整頁（apps/learn/src/shell/down.ts，佈景第㉒樣）：那一頁早就存在手機裡，所以每一款都帶著。 */
import { autoDown } from "./auto/down.ts";
import { COLORS, type OtherSkin } from "./colors.ts";
import { stripOf } from "./strip.ts";
import { down as cny } from "./cny/down.ts";
import { down as nye } from "./nye/down.ts";
import { down as xmas } from "./xmas/down.ts";
import { down as sakura } from "./sakura/down.ts";
import { down as carnation } from "./carnation/down.ts";
import { down as kids } from "./kids/down.ts";
import { down as dragonboat } from "./dragonboat/down.ts";
import { down as ocean } from "./ocean/down.ts";
import { down as camping } from "./camping/down.ts";
import { down as moon } from "./moon/down.ts";
import { down as national } from "./national/down.ts";
import { down as maple } from "./maple/down.ts";

const OWN: Partial<Record<OtherSkin, (s: string) => string>> = { xmas, nye, cny, sakura, kids, carnation, dragonboat, ocean, camping, moon, national, maple };
export const DOWN_CSS = (Object.keys(COLORS) as OtherSkin[]).map((id) => {
  const s = `[data-skin="${id}"]`;
  return (OWN[id]?.(s) ?? autoDown(s, COLORS[id])) + `${s}{--strip:${stripOf(id).light}}@media(prefers-color-scheme:dark){${s}{--strip:${stripOf(id).dark}}}`;
}).join("\n");
