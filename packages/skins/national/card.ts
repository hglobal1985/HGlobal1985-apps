import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const NATIONAL = {
  id: "national",
  name: "雙十國慶",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "彩旗飄飄", key: "clip/music/national-1-flags.mp3" },
    { title: "美麗的島", key: "clip/music/national-2-island.mp3" },
    { title: "氣球滿天", key: "clip/music/national-3-balloons.mp3" },
  ],
} as const satisfies SkinCard;
