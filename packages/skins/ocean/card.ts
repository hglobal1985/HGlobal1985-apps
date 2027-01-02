import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const OCEAN = {
  id: "ocean",
  name: "夏日海洋",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "海風", key: "clip/music/ocean-1-breeze.mp3" },
    { title: "海豚的華爾滋", key: "clip/music/ocean-2-dolphin.mp3" },
    { title: "燈塔的夜", key: "clip/music/ocean-3-lighthouse.mp3" },
  ],
} as const satisfies SkinCard;
