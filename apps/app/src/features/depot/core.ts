/** 檔案庫的純計算：點下去要做什麼、哪些不能做的原因、標籤怎麼找。沒有畫面，可以直接測試。 */
import { brandsIn, type DepotFile, type DepotTag } from "@shared/depot.ts";
import { norm } from "@shared/text.ts";
import { pathOf } from "../admin/files/part.ts";

/**
 * 點一個檔案：影片去那一筆教材播、直接放進來的去它的檔案頁；圖片和文件就在 App 裡打開。
 * 打不開的不給網址，點了說原因。
 */
export function goOf(f: Pick<DepotFile, "from" | "kind" | "lock" | "id" | "lesson">): string | null {
  if (f.lock) return null;
  return f.from === "own" || f.kind === "video" || f.kind === "youtube" ? pathOf(f as DepotFile) : null;
}

export type DeskKey = "level" | "save" | "rename" | "replace" | "delete";
/** 課程裡的檔案，這四件事要到那一堂去做（那裡一改，這裡自己跟著變）。 */
const IN_COURSE: Record<DeskKey, string> = {
  level: "課程的檔案跟著課程的權限走，請到那一堂改",
  save: "課程的檔案到那一堂設定誰可以下載",
  rename: "課程的檔案請到那一堂改名稱",
  replace: "課程的檔案請到那一堂更換",
  delete: "課程的檔案請到那一堂刪除",
};
export const deskWhy = (key: DeskKey, files: readonly Pick<DepotFile, "from" | "level">[]): string | undefined => {
  if (files.some((f) => f.from === "own")) return undefined;
  return IN_COURSE[key];
};
/** 好幾個裡面，這件事真的動得到的（課程的檔案跳過，另外說一聲）。 */
export const ownOnly = <T extends Pick<DepotFile, "from">>(files: readonly T[]): { own: T[]; skip: number } => {
  const own = files.filter((f) => f.from === "own");
  return { own, skip: files.length - own.length };
};

/** 找標籤：名稱開頭就符合的排前面，再來是檔案多的。沒有打字時先列建議的，再列最常用的。 */
export function findTags(tags: readonly DepotTag[], text: string, hints: readonly number[] = []): DepotTag[] {
  const q = norm(text);
  const hint = new Set(hints);
  const rank = (t: DepotTag): number => (q ? (norm(t.name) === q ? 0 : norm(t.name).startsWith(q) ? 1 : 2) : hint.has(t.no) ? 0 : 1);
  return tags.filter((t) => !q || norm(t.name).includes(q)).sort((a, z) => rank(a) - rank(z) || z.n - a.n || a.name.localeCompare(z.name, "zh-Hant"));
}
/** 有沒有一模一樣的名稱（品牌、分類分開算）。 */
export const sameTag = (tags: readonly DepotTag[], kind: DepotTag["kind"], text: string): boolean => tags.some((t) => t.kind === kind && norm(t.name) === norm(text));
/** 檔名裡寫到的品牌。 */
export const hintsOf = (names: readonly string[], tags: readonly DepotTag[]): number[] => {
  const brands = tags.filter((t) => t.kind === "brand");
  return [...new Set(names.flatMap((n) => brandsIn(n, brands)))];
};
/** 好幾個檔案一起改標籤：每一個都有的＝勾起來；存的時候只送「多了哪些、少了哪些」。 */
export const commonTags = (files: readonly Pick<DepotFile, "tags">[]): number[] => (files[0]?.tags ?? []).filter((no) => files.every((f) => f.tags.includes(no)));
export const diffTags = (was: readonly number[], now: readonly number[]): { add: number[]; drop: number[] } => ({ add: now.filter((n) => !was.includes(n)), drop: was.filter((n) => !now.includes(n)) });

/** 選檔案時一次最多整理幾個（伺服器的上限）。 */
export const MANY = 200;
