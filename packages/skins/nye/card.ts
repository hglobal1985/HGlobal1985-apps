import type { SkinCard } from "../cards.ts";

/** 四首古典曲，演奏和錄音都放棄版權（出處在 docs/rules/skins.md）；檔案放在檔案桶，不進程式庫。 */
export const NYE = {
  id: "nye",
  name: "台北 101 煙火夜",
  kind: "holiday",
  songs: {},
  tracks: [
    { title: "清晨", key: "clip/music/nye-1-morning.mp3" },
    { title: "夜曲", key: "clip/music/nye-2-nocturne.mp3" },
    { title: "詠嘆調", key: "clip/music/nye-3-aria.mp3" },
    { title: "義大利", key: "clip/music/nye-4-italian.mp3" },
  ],
} as const satisfies SkinCard;
