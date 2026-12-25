/** 首頁的資料：一次全部拿到，打開不會一塊一塊跳出來。 */
import type { CourseCard } from "../content.ts";
import type { HeadKey } from "../gate.ts";
import type { TaskDo } from "./task.ts";
import type { Tile } from "./tile.ts";

/** 小樹：minutes＝今天看了幾分鐘；stage 0～5＝看課時數越多長得越大。 */
export type HomeTree = {
  minutes: number;
  goal: number;
  /** 連續幾天有來學習（看過課或澆過水）；中斷只是重新算，累計的天數和果實不會少。 */
  streak: number;
  days: number;
  /** 三件小事都做完的日子，結一顆果實。 */
  fruits: number;
  watered: boolean;
  stage: number;
  /** 這七天（最後一個是今天）哪幾天有來。 */
  week: boolean[];
};
/** sub＝做到多少（「還差 12 分鐘」）；做完就打勾，不用自己按。 */
export type HomeTask = { id: string; do: TaskDo; icon: string; title: string; now: number; n: number; unit: string; done: boolean; href: string };
/** 接著看：上次停在幾秒、看了百分之幾。 */
export type HomeResume = { tile: Tile; pos: number; pct: number };
/** 新會員三步上手；全部做完（或加入滿一個月）就不再出現。 */
export type HomeStep = { key: "profile" | "video" | "friend"; title: string; href: string; done: boolean };
/** 中心一起種的樹：這個月大家一共看了幾秒、幾個人一起；next＝長到下一階還差幾秒（長滿是 0）；grown＝以前種成的有幾棵。 */
export type HomeGrove = { unit: string; name: string; path: string; seconds: number; people: number; stage: number; next: number; grown: number };
/** GET /home：沒登入的人沒有小樹、三件小事、接著看。 */
export type HomePage = {
  /** 台灣的今天。 */
  today: string;
  tree: HomeTree | null;
  tasks: HomeTask[];
  resume: HomeResume[];
  steps: HomeStep[];
  grove: HomeGrove | null;
  quote: string;
  /** 快要開始的活動；沒有就放最新的課。 */
  soon: CourseCard[];
  fresh: CourseCard[];
  /** 分色的捷徑：看得到的標題列。 */
  heads: { key: HeadKey; title: string; count: number | null; href: string }[];
  /** 排行榜有沒有開。 */
  rank: boolean;
};

/** 看幾小時長到第幾階：自己的樹看累計，中心的樹看這個月大家加起來。 */
export const TREE_HOURS = [0, 0.2, 1, 5, 10, 20] as const;
export const GROVE_HOURS = [0, 1, 5, 20, 50, 100] as const;
export const treeStage = (seconds: number, steps: readonly number[] = TREE_HOURS): number => steps.filter((h, i) => i > 0 && seconds >= h * 3600).length;
/** 有來的日子 → 連續幾天（到今天；今天還沒來就算到昨天）。 */
export function streakOf(days: ReadonlySet<string>, today: string): number {
  const back = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  let n = 0;
  for (let d = days.has(today) ? today : back(today); days.has(d); d = back(d)) n += 1;
  return n;
}
