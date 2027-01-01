import type { SkinCard } from "../cards.ts";

/** 三首賀新年的老歌，AI 重新演奏（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const CNY = {
  id: "cny",
  name: "賀新年",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "賀新年", key: "clip/music/cny-1-newyear.mp3" },
    { title: "望春風", key: "clip/music/cny-2-breeze.mp3" },
    { title: "恭喜恭喜", key: "clip/music/cny-3-gongxi.mp3" },
  ],
} as const satisfies SkinCard;
