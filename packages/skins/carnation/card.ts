import type { SkinCard } from "../cards.ts";

/** 三首都是 AI 生成的演奏曲（做法在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const CARNATION = {
  id: "carnation",
  name: "溫馨五月",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "媽媽的花園", key: "clip/music/carnation-1-garden.mp3" },
    { title: "一杯熱茶", key: "clip/music/carnation-2-tea.mp3" },
    { title: "牽妳的手", key: "clip/music/carnation-3-hand.mp3" },
  ],
} as const satisfies SkinCard;
