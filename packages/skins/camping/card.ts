import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const CAMPING = {
  id: "camping",
  name: "爸爸節快樂",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "和爸爸看星星", key: "clip/music/camping-1-stars.mp3" },
    { title: "營火", key: "clip/music/camping-2-campfire.mp3" },
    { title: "爸爸的肩膀", key: "clip/music/camping-3-shoulder.mp3" },
  ],
} as const satisfies SkinCard;
