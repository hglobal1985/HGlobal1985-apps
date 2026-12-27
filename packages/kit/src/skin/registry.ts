/** 有哪幾款佈景。每一款都是選到才下載。加新的一款：做好 skin/<代號>/index.ts，再到這裡加一行。 */
import type { Skin } from "./types.ts";

const one = (load: () => Promise<{ default: Skin }>) => (): Promise<Skin> => load().then((m) => m.default);
/** 經典校園就在第一包裡，不用列。 */
export const SKINS: Record<string, () => Promise<Skin>> = {
  xmas: one(() => import("../../../skins/xmas/app")),
};
