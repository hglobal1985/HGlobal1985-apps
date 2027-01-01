/**
 * 一門課算在哪裡（杜杜龍 2026-12-27）：有系列看系列；沒有系列、但主辦單位裡有名冊上的中心，就自動算「教育中心・○○中心」。
 * 只是「怎麼歸類」，不改資料、不建系列，也不管誰看得到（那個只有 catalog/access.ts 一個判斷）。全站都用這一支，不要另外寫。
 */
import { type CourseHead, HEAD_LABEL, type HeadKey } from "./gate.ts";
import { centerTitle } from "./walk/center.ts";

/** 沒有選系列的卡放這裡；畫面上不直接寫這三個字，用下面的 belongText。 */
export const UNSORTED = "未分類";
/** 會員中心把安麗公司也登記成一個單位，但它不是教育中心。 */
export const AMWAY = "安麗公司";
/** 找課「哪裡辦的」裡面，代表總部、代表全部教育中心的兩個值；其他的值是單位編號。 */
export const HQ_UNIT = "hq";
export const ALL_CENTERS = "centers";

/** 指導單位寫的總部。 */
export const HQ_GUIDANCE = "寰宇總部";

/** 別的系統的中心寫成「安麗公司･台灣」（杜杜龍 2027-01-01：系統和中心中間用點，不用大於符號）：名冊讀進來就是這個寫法，存在主辦單位裡的也是。寰宇的中心平常只寫中心。 */
export const UNIT_SEP = "･";
/** 換寫法以前存下來的是「安麗公司>台灣」：讀資料庫的地方先過這一支，後面就只有一種寫法。 */
export const unitText = (name: string): string => name.replace(">", UNIT_SEP);
export const underName = (system: string, name: string): string => `${system}${UNIT_SEP}${name}`;
/** 主辦單位是哪一個別的系統；寰宇的中心、總部是空白。 */
export const outerOf = (name: string): string => (name === AMWAY ? AMWAY : name.includes(UNIT_SEP) ? name.slice(0, name.indexOf(UNIT_SEP)) : "");
/** 安麗公司辦的：整個安麗公司，或它底下任何一個中心。 */
export const isAmway = (h: { name: string }): boolean => outerOf(h.name) === AMWAY;
/** 這個主辦單位是不是在 system 這個系統底下（系列固定整個系統時，每張卡可以自己選是哪一個中心）。 */
export const hostUnder = (h: { name: string }, system: string): boolean => h.name === system || h.name.startsWith(system + UNIT_SEP);

/** 選主辦單位的清單：一個系統一組，底下是它的中心（杜杜龍 2027-01-01：要列出所有系統＋中心，名稱寫「系統･中心」）。 */
export type HostUnit = { id: string; name: string; /** 哪一個系統。 */ group?: string; /** 這一筆就是系統自己。 */ whole?: true };
export const hostLabel = (u: HostUnit): string => (u.whole || !u.group || u.name.includes(UNIT_SEP) ? u.name : underName(u.group, u.name));

export type HostName = { unit: string | null; name: string };
/** 主辦單位裡真的是教育中心的（名冊上有的、不是總部、不是安麗公司這種別的系統）。 */
export const centersIn = <T extends HostName>(hosts: readonly T[]): T[] => hosts.filter((h) => h.unit && h.unit !== HQ_UNIT && !outerOf(h.name));
/** 總部辦的：主辦單位是總部；或主辦單位空白、指導單位寫寰宇總部（銅章會議都是這樣填的）。 */
export const byHq = (hosts: readonly HostName[], guidance: string): boolean => hosts.some((h) => h.unit === HQ_UNIT) || (!hosts.length && guidance === HQ_GUIDANCE);
/** 「教育中心・民權中心」；兩個中心一起辦的都寫，三個以上寫「等 3 個中心」。不是中心辦的＝空白。 */
export function centerBelong(hosts: readonly HostName[]): string {
  const names = [...new Set(centersIn(hosts).map((h) => centerTitle(h.name)))];
  if (!names.length) return "";
  return `教育中心・${names.length > 2 ? `${names[0]}等 ${names.length} 個中心` : names.join("、")}`;
}

/** 選找課的哪一區時問「這是誰辦的？」（杜杜龍 2026-12-27：「放在哪一區」看不懂）。每個可以選的地方都用這一份。 */
export const HEAD_ASK = "這是誰辦的？";
export const HEAD_WHO: Record<CourseHead, { label: string; sub: string }> = {
  courses: { label: "寰宇自己辦的", sub: `放在${HEAD_LABEL.courses}，例如銅章會議、海外旅遊特攻營` },
  amway: { label: "安麗公司提供的", sub: `放在${HEAD_LABEL.amway}，例如安麗表揚大會、總裁開講` },
  brands: { label: "某一個產品品牌", sub: `放在${HEAD_LABEL.brands}，例如紐崔萊` },
};

export type PathOf = {
  title: string;
  head: CourseHead;
  /** 選了哪個系列；沒選、「未分類」是空白。 */
  series: string;
  hosts: readonly HostName[];
  brands: readonly string[];
  inDepot: boolean;
  /** 上架中。 */
  on: boolean;
  /** 不公開（知道連結才看得到）、在系列頁藏起來。 */
  link: boolean;
  hidden: boolean;
};
/** 編輯時選了系列、分類，馬上看得到「發布後會在哪裡」（杜杜龍 2026-12-27）：每一條是一層一層的路；note＝找課看不到的原因。 */
export function pathsOf(x: PathOf): { paths: string[][]; note: string } {
  if (!x.on) return { paths: [], note: "現在是下架，會員還看不到" };
  if (x.link) return { paths: [], note: "只有拿到連結的人看得到，找課不會出現" };
  const name = x.title.replace(/\s+/g, " ").trim() || "（還沒取名稱）";
  const at = (head: HeadKey, ...more: string[]) => ["找課", HEAD_LABEL[head], ...more, name];
  const paths = [
    ...(x.head !== "brands" && x.series && !x.hidden ? [at(x.head, x.series)] : []),
    ...[...new Set(centersIn(x.hosts).map((h) => centerTitle(h.name)))].map((c) => at("centers", c)),
    ...x.brands.map((b) => at("brands", b)),
  ];
  const note = paths.length ? "" : x.head === "brands" ? `還沒選品牌：選了才會出現在${HEAD_LABEL.brands}` : x.hidden && x.series ? "在系列頁藏起來了，有網址的人才看得到" : "還沒選系列：找課看不到，選了才會出現";
  return { paths: x.inDepot ? [...paths, at("files")] : paths, note };
}
