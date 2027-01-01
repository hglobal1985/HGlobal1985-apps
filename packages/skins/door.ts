/** 會員中心自己的登入頁（佈景第⑱樣，apps/id/src/lib/dress.ts）。經典校園就是平常的樣子。 */
import type { SkinId } from "../shared/src/festival.ts";
import { autoDoor } from "./auto/door.ts";
import { colorsOf, COLORS, type OtherSkin, type SkinColors } from "./colors.ts";
import { DOOR as cny } from "./cny/door.ts";
import { DOOR as nye } from "./nye/door.ts";
import { DOOR as xmas } from "./xmas/door.ts";
import { DOOR as sakura } from "./sakura/door.ts";
import { DOOR as carnation } from "./carnation/door.ts";
import { DOOR as kids } from "./kids/door.ts";
import { DOOR as dragonboat } from "./dragonboat/door.ts";
import { DOOR as ocean } from "./ocean/door.ts";
import { DOOR as camping } from "./camping/door.ts";
import { DOOR as moon } from "./moon/door.ts";
import { DOOR as national } from "./national/door.ts";
import { DOOR as maple } from "./maple/door.ts";

export type Door = { html: string; css: string };
const OWN: Partial<Record<OtherSkin, Door>> = { xmas, nye, cny, sakura, kids, carnation, dragonboat, ocean, camping, moon, national, maple };
/** 主色是紅的那一款：「確定登出」這種紅按鈕改成白底紅框加驚嘆號，和主要按鈕一眼分得出來（和 App 裡 look.alarm 同一條規則）。 */
const ALARM = (({ danger, surface }) => `.btn.red{background:${surface};border-color:${danger};color:${danger}}.btn.red:before{content:"!";flex:none;width:24px;height:24px;border-radius:50%;background:${danger};color:${surface};font-size:18px;line-height:24px}`)(colorsOf("classic").light);
export function doorOf(id: SkinId): Door | null {
  if (id === "classic") return null;
  return withAlarm(OWN[id] ?? autoDoor(COLORS[id]), COLORS[id]);
}
const withAlarm = (door: Door, x: SkinColors): Door => (x.alarm === "line" ? { ...door, css: door.css + ALARM } : door);
