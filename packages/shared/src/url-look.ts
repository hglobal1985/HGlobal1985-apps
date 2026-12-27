/** 編輯課程時，網址打一個字就看得到完整的網址（杜杜龍 2026-12-27）。伺服器給「這一區已經用掉哪些」，畫面自己接起來，不用每打一個字就問一次。 */
import { readNewSeries, slugWhy } from "./new-series.ts";
import { urlNames } from "./slug.ts";
import { URL_KEPT, URL_RE } from "./studio.ts";

/** GET /studio/urls?id=&series=&unit=&starts=&title= */
export type UrlInfo = {
  /** 有主辦中心的：主要的網址在中心底下（/013/5）。 */
  center: { name: string; path: string } | null;
  /** 系列的網址名稱；系列還沒有取英文名稱的是 null。 */
  series: { slug: string; /** 不自己取的話會自動給什麼。 */ auto: string; /** 同系列別張卡用過的（含以前的）。 */ used: string[] } | null;
  /** 中心、系列都沒有網址名稱時用的（/course/88）。 */
  plain: string;
  /** 還沒發布過：自動給的號碼是預估的，別人先發布一張就會往後一號。 */
  fresh: boolean;
  /** 這一份是照哪一個系列算的。 */
  asked: string;
  /** 新系列的英文名稱不能用的原因。 */
  slugWhy: string;
};
export type UrlLook = {
  /** 別人點的網址（不含網域）。 */
  main: string;
  /** 自己取的那一個；和 main 不一樣時，兩個都打得開。 */
  also: string | null;
  tone: "ok" | "auto" | "bad" | "off";
  say: string;
};
const same = (a: string, b: string): boolean => {
  const all = new Set(urlNames(a.toLowerCase()));
  return urlNames(b.toLowerCase()).some((x) => all.has(x));
};
/** 前段（新系列的英文名稱）正在打：不等伺服器回答，先接起來給他看；有沒有人用過，等伺服器說。 */
export function typing(i: UrlInfo, series: string): UrlInfo {
  const born = readNewSeries(series);
  if (!born || i.asked === series) return i;
  const why = slugWhy(born.slug);
  return { ...i, slugWhy: why, series: born.slug && !why ? { slug: born.slug, auto: "1", used: [] } : null };
}
export function lookAt(own: string, i: UrlInfo): UrlLook {
  const auto = i.center?.path ?? (i.series ? `/${i.series.slug}/${i.series.auto}` : i.plain);
  if (i.slugWhy) return { main: auto, also: null, tone: "bad", say: `前段${i.slugWhy}` };
  if (!own) return { main: auto, also: null, tone: "auto", say: i.fresh ? "後面的號碼自動給，發布那一刻才確定" : "號碼是自動給的" };
  if (!i.series) return { main: auto, also: null, tone: "off", say: `後段「${own}」還用不到：前段要先有名稱，兩段接起來才是網址` };
  const mine = `/${i.series.slug}/${own}`;
  const bad = !URL_RE.test(own) ? "只能用小寫英文、數字和「-」，頭尾不能是「-」" : URL_KEPT.has(own) ? "這個字網站自己要用，請換一個" : i.series.used.some((x) => same(x, own)) ? "同系列的另一張卡已經用了，請換一個" : "";
  if (bad) return { main: mine, also: null, tone: "bad", say: bad };
  return i.center ? { main: i.center.path, also: mine, tone: "ok", say: `主辦是${i.center.name}，分享時用中心的網址；自己取的這個也打得開` } : { main: mine, also: null, tone: "ok", say: "可以用" };
}
