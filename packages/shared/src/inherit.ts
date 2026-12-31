/**
 * 系列的設定往下帶（杜杜龍 2026-12-30）：底下的卡預設都勾「繼承系列卡的設定」，不用一張一張改；取消打勾就照自己的。
 * 只在讀的時候換成系列的，每張卡自己原本填的一直留在自己那一筆，所以取消打勾馬上回到原本的樣子。
 * 費用、邀請碼、日期、封面是每一張自己的，不在裡面。四種身分（後台「四種身分看得到什麼」）也一樣：打勾的只看系列的開關。
 */
import type { CourseFields } from "./studio.ts";
import { UNSORTED } from "./where.ts";

/** 可以往下帶的設定，一組一組開關。沒有寫在系列裡的＝不固定，每一張卡自己設。 */
export const RULE_GROUPS = [
  { key: "scope", label: "誰可以看", fields: ["scope"] },
  { key: "rank", label: "最低獎銜", fields: ["minRank", "presidentOk"] },
  { key: "look", label: "誰可以打開附件", fields: ["look"] },
  { key: "download", label: "誰可以下載附件", fields: ["download", "downloadEnrolled"] },
  { key: "place", label: "地點", fields: ["location", "noLocation", "online"] },
  { key: "dates", label: "教材顯示日期", fields: ["showDates"] },
] as const satisfies readonly { key: string; label: string; fields: readonly (keyof CourseFields)[] }[];
export type RuleGroup = (typeof RULE_GROUPS)[number]["key"];
export type RuleField = (typeof RULE_GROUPS)[number]["fields"][number];
export type SeriesRules = Partial<Pick<CourseFields, RuleField>>;
export const RULE_FIELDS: ReadonlySet<string> = new Set(RULE_GROUPS.flatMap((g) => [...g.fields]));
/** 新系列一開始往下帶的：和新的一張卡一樣，每個人都可以看、下載照全站。 */
export const FIRST_RULES: SeriesRules = { scope: "all", minRank: "none", presidentOk: true, look: "", download: "", downloadEnrolled: false };

/** 這張卡是不是跟著系列。「未分類」只是放還沒歸類的卡，沒有東西可以繼承。 */
export const followsSeries = (inherit: boolean, series: { name: string } | null | undefined): boolean => inherit && !!series && series.name !== UNSORTED;
/** 把系列往下帶的設定蓋上去。 */
export const withRules = <T extends object>(own: T, rules: SeriesRules | null | undefined): T => (rules ? { ...own, ...rules } : own);
/** 一組不完整就當作沒有固定（不可以只帶一半，例如有獎銜卻不知道會長算不算）。 */
export const cleanRules = (v: Record<string, unknown>): SeriesRules => Object.fromEntries(RULE_GROUPS.filter((g) => g.fields.every((f) => v[f] !== undefined && v[f] !== null)).flatMap((g) => g.fields.map((f) => [f, v[f]])));
export const FOLLOWS_WHY = "這張卡跟著系列的設定。要單獨改，先到它的「誰能看」把「繼承系列卡的設定」取消打勾；要整個系列一起改，請到系列設定";
export const ruleWhy = (series: string): string => `跟著系列「${series}」的設定。要單獨改，先把上面的「繼承系列卡的設定」取消打勾`;
