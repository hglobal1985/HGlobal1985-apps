import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const MAPLE = {
  id: "maple",
  name: "楓紅時節",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "楓葉小路", key: "clip/music/maple-1-path.mp3" },
    { title: "溪邊小屋", key: "clip/music/maple-2-cabin.mp3" },
    { title: "秋天的風", key: "clip/music/maple-3-wind.mp3" },
  ],
} as const satisfies SkinCard;
