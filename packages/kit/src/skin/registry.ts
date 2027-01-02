/** 有哪幾款佈景。每一款都是選到才下載。自己有做 App 畫面的寫在 SKINS；其他的自動套色（packages/skins/auto/app）。 */
import { isSkin } from "../../../shared/src/festival.ts";
import type { Skin } from "./types.ts";

type Make = Skin | ((id: string) => Skin);
const one = (load: () => Promise<{ default: Make }>) => (): Promise<Make> => load().then((m) => m.default);
/** 經典校園就在第一包裡，不用列。每一行的寫法要一樣：打包時照它找要先抓哪些檔（apps/app/scripts/pages-map.mjs）。 */
const SKINS: Record<string, () => Promise<Make>> = {
  auto: one(() => import("../../../skins/auto/app")),
  xmas: one(() => import("../../../skins/xmas/app")),
  nye: one(() => import("../../../skins/nye/app")),
  cny: one(() => import("../../../skins/cny/app")),
  sakura: one(() => import("../../../skins/sakura/app")),
  carnation: one(() => import("../../../skins/carnation/app")),
  kids: one(() => import("../../../skins/kids/app")),
  dragonboat: one(() => import("../../../skins/dragonboat/app")),
  ocean: one(() => import("../../../skins/ocean/app")),
  camping: one(() => import("../../../skins/camping/app")),
  moon: one(() => import("../../../skins/moon/app")),
  national: one(() => import("../../../skins/national/app")),
  maple: one(() => import("../../../skins/maple/app")),
};
export const skinLoader = (id: string): (() => Promise<Skin>) | undefined => {
  // 染色測試（apps/app/tests/live/dye.mjs）自己帶一組怪顏色進來時，不管排哪一款都用它套色；平常沒有 hgDye 這個東西。
  const load = "hgDye" in globalThis ? SKINS.auto : SKINS[id] ?? (isSkin(id) && id !== "classic" ? SKINS.auto : undefined);
  return load && (() => load().then((x) => (typeof x === "function" ? x(id) : x)));
};
