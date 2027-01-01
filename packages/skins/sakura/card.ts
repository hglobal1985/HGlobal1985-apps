import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const SAKURA = {
  id: "sakura",
  name: "櫻花春遊",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "櫻花小火車", key: "clip/music/sakura-1-train.mp3" },
    { title: "花瓣雨", key: "clip/music/sakura-2-petals.mp3" },
    { title: "阿里山的春天", key: "clip/music/sakura-3-alishan.mp3" },
  ],
} as const satisfies SkinCard;
