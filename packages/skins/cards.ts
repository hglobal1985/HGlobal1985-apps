/**
 * 有哪幾款佈景：每一款一個資料夾，名片在 <代號>/card.ts。加新的一款照 README.md 的步驟，這裡加一行。
 * 名片會跟著每一頁下載，只放名字和歌；顏色在 <代號>/colors.ts，圖和程式在那一款自己的資料夾，用到才下載。
 */
import { CLASSIC } from "./classic/card.ts";
import { CNY } from "./cny/card.ts";
import { NYE } from "./nye/card.ts";
import { XMAS } from "./xmas/card.ts";
import { SAKURA } from "./sakura/card.ts";
import { CARNATION } from "./carnation/card.ts";
import { KIDS } from "./kids/card.ts";
import { DRAGONBOAT } from "./dragonboat/card.ts";
import { OCEAN } from "./ocean/card.ts";
import { CAMPING } from "./camping/card.ts";
import { MOON } from "./moon/card.ts";
import { NATIONAL } from "./national/card.ts";
import { MAPLE } from "./maple/card.ts";

export type SkinCard = {
  id: string;
  name: string;
  /** default 大家都能選、learn 學習解鎖、holiday 節日專用。 */
  kind: "default" | "learn" | "holiday";
  /** 網站自己合成的歌：代號 → 歌名，照這個順序。譜在 <代號>/songs.ts；空的就放經典校園的。 */
  songs: Record<string, string>;
  /** 放在檔案桶的錄音（只用沒有版權的）：歌名、檔案的鑰匙（clip/music/…），照這個順序。 */
  tracks?: readonly { title: string; key: string }[];
};
export const CARDS = [CLASSIC, XMAS, NYE, CNY, SAKURA, KIDS, CARNATION, DRAGONBOAT, OCEAN, CAMPING, MOON, NATIONAL, MAPLE] as const satisfies readonly SkinCard[];
