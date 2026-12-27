/** 有哪幾款佈景。每一款都是選到才下載。自己有做 App 畫面的寫在 SKINS；其他的自動套色（packages/skins/auto/app）。 */
import { isSkin } from "../../../shared/src/festival.ts";
import type { Skin } from "./types.ts";

const one = (load: () => Promise<{ default: Skin }>) => (): Promise<Skin> => load().then((m) => m.default);
/** 經典校園就在第一包裡，不用列。 */
const SKINS: Record<string, () => Promise<Skin>> = {
  xmas: one(() => import("../../../skins/xmas/app")),
};
const AUTO = { auto: () => import("../../../skins/auto/app/index.ts") };
export const skinLoader = (id: string): (() => Promise<Skin>) | undefined => SKINS[id] ?? (isSkin(id) && id !== "classic" ? () => AUTO.auto().then((m) => m.autoSkin(id)) : undefined);
