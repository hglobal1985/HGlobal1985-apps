/** 會員中心自己的登入頁（佈景第⑱樣，apps/id/src/lib/dress.ts）。經典校園就是平常的樣子。 */
import type { SkinId } from "../shared/src/festival.ts";
import { autoDoor } from "./auto/door.ts";
import { COLORS, type OtherSkin } from "./colors.ts";
import { DOOR as xmas } from "./xmas/door.ts";

export type Door = { html: string; css: string };
const OWN: Partial<Record<OtherSkin, Door>> = { xmas };
export const doorOf = (id: SkinId): Door | null => (id === "classic" ? null : (OWN[id] ?? autoDoor(COLORS[id])));
