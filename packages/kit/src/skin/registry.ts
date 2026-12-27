/** 有哪幾款佈景。每一款都是選到才下載。自己有做 App 畫面的寫在 SKINS；其他的自動套色（packages/skins/auto/app）。 */
import { isSkin } from "../../../shared/src/festival.ts";
import type { Skin } from "./types.ts";

type Make = Skin | ((id: string) => Skin);
const one = (load: () => Promise<{ default: Make }>) => (): Promise<Make> => load().then((m) => m.default);
/** 經典校園就在第一包裡，不用列。每一行的寫法要一樣：打包時照它找要先抓哪些檔（apps/app/scripts/pages-map.mjs）。 */
const SKINS: Record<string, () => Promise<Make>> = {
  auto: one(() => import("../../../skins/auto/app")),
  xmas: one(() => import("../../../skins/xmas/app")),
};
export const skinLoader = (id: string): (() => Promise<Skin>) | undefined => {
  const load = SKINS[id] ?? (isSkin(id) && id !== "classic" ? SKINS.auto : undefined);
  return load && (() => load().then((x) => (typeof x === "function" ? x(id) : x)));
};
