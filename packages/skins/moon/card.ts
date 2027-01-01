import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const MOON = {
  id: "moon",
  name: "月圓中秋",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "月光", key: "clip/music/moon-1-light.mp3" },
    { title: "桂花香", key: "clip/music/moon-2-osmanthus.mp3" },
    { title: "嫦娥", key: "clip/music/moon-3-change.mp3" },
  ],
} as const satisfies SkinCard;
