/** 有哪幾款佈景。每一款都是選到才下載。加新的一款：做好 skin/<代號>/index.ts，再到這裡加一行。 */
import type { Skin } from "./types.ts";

export const SKINS: Record<string, () => Promise<Skin>> = {
  classic: () => import("./classic/index.ts").then((m) => m.classic),
};
