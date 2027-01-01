/**
 * 這張卡和別張不一樣的地方：全站只有這一份。編輯畫面第一行的亮橘色橫幅（@kit/ui 的 SpecialRules）會照著列出來，只能看。
 * 白話、一條一件事；沒有就回空陣列，橫幅不會出現。之後任何卡片有自己專用的規則，都加在這裡。
 */
import { HEAD_LABEL } from "./gate.ts";
import type { CourseFields } from "./studio.ts";
import { outerOf } from "./where.ts";

type CourseLike = Pick<CourseFields, "head" | "kind" | "guidance">;
export function courseSpecials(c: CourseLike, x: { /** 系列固定住的主辦、指導單位（名字）。 */ series?: { name: string; host?: string | null; guidance?: string | null } | null; /** 連到安麗行動大學的教材有幾份。 */ amway?: number }): string[] {
  const out: string[] = [];
  if (c.head === "brands") out.push(`${HEAD_LABEL.brands}的品牌卡：主辦單位一律是安麗公司（可以選哪一個中心），每個品牌只有一張。`);
  if (x.amway) out.push(`有 ${x.amway} 份教材連到「安麗行動大學」：按了會離開這裡，去安麗的網站看。`);
  if (x.series?.host) out.push(outerOf(x.series.host) === x.series.host ? `整個系列「${x.series.name}」固定由${x.series.host}主辦，這張卡自己選是哪一個中心（在「進階」）。` : `整個系列「${x.series.name}」固定由${x.series.host}主辦，這裡不能改，要改請到系列設定。`);
  if (x.series?.guidance) out.push(`整個系列「${x.series.name}」固定的指導單位是「${x.series.guidance}」，這裡不能改，要改請到系列設定。`);
  if (c.guidance === "寰宇總部") out.push(`指導單位是寰宇總部：也會列在寰宇總部的中心頁${c.kind === "list" ? "" : "，報名由總部審核"}。`);
  return out;
}
export const centerSpecials = (hq: boolean): string[] =>
  hq
    ? ["寰宇總部只有「交通方式」「EDM」「相簿」這幾個分頁，沒有課表；「交通方式」固定排第一個。", "列出的課程：總部主辦的，和指導單位是寰宇總部的。", "EDM 會放所有總部課程的海報，課程一放上海報就會出現。"]
    : [];
export function seriesSpecials(s: { host?: string | null; guidance?: string | null }): string[] {
  const out: string[] = [];
  if (s.host) out.push(outerOf(s.host) === s.host ? `整個系列固定由「${s.host}」主辦：底下打勾「繼承」的卡各自選是哪一個中心。` : `整個系列固定由「${s.host}」主辦：底下打勾「繼承」的卡都會跟著。`);
  if (s.guidance) out.push(`整個系列固定的指導單位是「${s.guidance}」：底下打勾「繼承」的卡都會跟著。`);
  return out;
}
