/** 雲端檔案後台頁的計算和說法（純計算，測試在 tests/admin-talk.test.ts）。 */
import { fileMonthUsd, twdText } from "@shared/cost.ts";
import type { LockerAdmin, LockerStat, LockerTier } from "@shared/locker.ts";

export const UNITS = [{ key: "MB", label: "MB" }, { key: "GB", label: "GB" }, { key: "TB", label: "TB" }] as const;
export type SizeUnit = (typeof UNITS)[number]["key"];
/** 0.5 → 512 MB、10 → 10 GB、2048 → 2 TB：填的時候用最好懂的單位。 */
export function splitGb(gb: number): { n: number; unit: SizeUnit } {
  const cut = (x: number) => Math.round(x * 100) / 100;
  return gb < 1 ? { n: Math.round(gb * 1024), unit: "MB" } : gb >= 1024 ? { n: cut(gb / 1024), unit: "TB" } : { n: cut(gb), unit: "GB" };
}
/** 打進去的字變成 GB；看不懂、不是正的＝null。 */
export function joinGb(text: string, unit: SizeUnit): number | null {
  const n = Number(text.replace(/[,，\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? (unit === "MB" ? n / 1024 : unit === "TB" ? n * 1024 : n) : null;
}
/** 用滿的話，一個人一個月多少錢（不算免費的 10 GB：全站早就用掉了）。 */
export function fullCost(gb: number): string {
  if (!(gb > 0)) return "";
  const t = twdText(fileMonthUsd(gb + 10));
  return t.startsWith("不到") ? `用滿一個月${t}` : `用滿一個月約 ${t}`;
}

type Ranks = LockerAdmin["ranks"];
export const tierRows = (tiers: readonly LockerTier[], ranks: Ranks): { rank: string; name: string; gb: number; level: number }[] =>
  tiers.flatMap((t) => {
    const r = ranks.find((x) => x.code === t.rank);
    return r ? [{ rank: t.rank, name: r.name, gb: t.gb, level: r.level }] : [];
  }).sort((a, b) => a.level - b.level);
/** 改一級、加一級；gb＝null 就是拿掉（照前一級）。 */
export const withTier = (tiers: readonly LockerTier[], rank: string, gb: number | null): LockerTier[] => {
  const rest = tiers.filter((t) => t.rank !== rank);
  return gb === null ? rest : [...rest, { rank, gb }];
};
/** 第 from 年到第 to 年，每年多送 gb。 */
export function withBonus(bonus: readonly number[], from: number, to: number, gb: number): number[] {
  const out = Array.from({ length: Math.max(60, bonus.length) }, (_, i) => bonus[i] ?? 0);
  for (let i = from - 1; i < Math.min(to, out.length); i++) out[i] = gb;
  return out;
}

// ───────────── 誰用了多少 ─────────────
export const SORTS = [
  { key: "bytes", label: "用最多的" },
  { key: "full", label: "快滿的" },
  { key: "n", label: "檔案最多" },
  { key: "last", label: "最近有放" },
] as const;
export type SortKey = (typeof SORTS)[number]["key"];
/** 用掉幾成；不限、不知道的是 null。 */
export const shareOf = (x: LockerStat): number | null => (x.quota.gb ? x.bytes / (x.quota.gb * 1024 ** 3) : null);
export function sorted(list: readonly LockerStat[], by: SortKey): LockerStat[] {
  const v = (x: LockerStat): number | string => (by === "bytes" ? x.bytes : by === "n" ? x.n : by === "full" ? (shareOf(x) ?? -1) : (x.last ?? ""));
  return [...list].sort((a, b) => (v(b) > v(a) ? 1 : v(b) < v(a) ? -1 : 0));
}
export const partsText = (x: LockerStat): string => [x.photos && `照片 ${x.photos}`, x.videos && `影片 ${x.videos}`, x.links && `連結 ${x.links}`, x.files && `文件 ${x.files}`].filter(Boolean).join("・");
