import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const DRAGONBOAT = {
  id: "dragonboat",
  name: "龍舟端午",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "淡水河畔", key: "clip/music/dragonboat-1-river.mp3" },
    { title: "龍舟輕輕划", key: "clip/music/dragonboat-2-boat.mp3" },
    { title: "荷葉上的雨", key: "clip/music/dragonboat-3-lotus.mp3" },
  ],
} as const satisfies SkinCard;
