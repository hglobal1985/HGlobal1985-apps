import type { SkinCard } from "../cards.ts";

/** 三首都是一百多年前的老歌，沒有版權。 */
export const XMAS = { id: "xmas", name: "雪夜耶誕", kind: "holiday", songs: { jingle: "耶誕鈴聲", deck: "佈置大廳", silent: "平安夜" } } as const satisfies SkinCard;
