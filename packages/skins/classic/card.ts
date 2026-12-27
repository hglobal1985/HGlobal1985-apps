import type { SkinCard } from "../cards.ts";

/** 平常的樣子，也是每一款佈景的底。它的長相就是網站本身（packages/kit/src/skin/classic、apps/app/stage/view/css.ts…）。 */
export const CLASSIC = { id: "classic", name: "經典校園", kind: "default", songs: { corridor: "晨光走廊", breeze: "操場微風", bell: "放學鐘聲" } } as const satisfies SkinCard;
