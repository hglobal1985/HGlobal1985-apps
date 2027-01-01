/** 從 LINE 等內建瀏覽器進來看到的引導頁（佈景第⑯樣）：後台預覽用，用到才下載。正式的是打包時一款一支小程式（apps/app/stage/build.mjs）。 */
import type { GuideSkin } from "../../apps/app/stage/guide/guide.ts";
import { skinName } from "../shared/src/festival.ts";
import { COLORS, type OtherSkin } from "./colors.ts";

const OWN: Partial<Record<OtherSkin, () => Promise<GuideSkin>>> = { xmas: () => import("./xmas/guide.ts").then((m) => m.GUIDE), nye: () => import("./nye/guide.ts").then((m) => m.GUIDE), cny: () => import("./cny/guide.ts").then((m) => m.GUIDE), sakura: () => import("./sakura/guide.ts").then((m) => m.GUIDE), carnation: () => import("./carnation/guide.ts").then((m) => m.GUIDE), kids: () => import("./kids/guide.ts").then((m) => m.GUIDE), dragonboat: () => import("./dragonboat/guide.ts").then((m) => m.GUIDE), ocean: () => import("./ocean/guide.ts").then((m) => m.GUIDE), camping: () => import("./camping/guide.ts").then((m) => m.GUIDE), moon: () => import("./moon/guide.ts").then((m) => m.GUIDE), national: () => import("./national/guide.ts").then((m) => m.GUIDE), maple: () => import("./maple/guide.ts").then((m) => m.GUIDE) };
/** 不是佈景（平常的三種花園）就回 undefined。 */
export function guideOf(id: string): Promise<GuideSkin> | undefined {
  const x = COLORS[id as OtherSkin];
  return OWN[id as OtherSkin]?.() ?? (x && import("./auto/guide.ts").then((m) => m.autoGuide(id, skinName(id), x)));
}
