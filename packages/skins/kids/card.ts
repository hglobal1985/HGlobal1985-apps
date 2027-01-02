import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const KIDS = {
  id: "kids",
  name: "兒童節快樂",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "氣球飛高高", key: "clip/music/kids-1-balloon.mp3" },
    { title: "旋轉木馬", key: "clip/music/kids-2-carousel.mp3" },
    { title: "小小的夢", key: "clip/music/kids-3-dream.mp3" },
  ],
} as const satisfies SkinCard;
