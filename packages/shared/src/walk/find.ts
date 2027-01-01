/** 找課頁、系列頁、品牌頁的資料。 */
import type { AskRank } from "../asks.ts";
import type { CourseCard, LessonRow, Pic } from "../content.ts";
import { HEADS, HEAD_LABEL, type HeadKey } from "../gate.ts";
import type { Badge } from "../member.ts";
import { type Ribbons, RIBBONS } from "../settings/ribbons.ts";
import type { ArtReel } from "./center.ts";
import type { OpenKind } from "./opens.ts";
import type { Tile } from "./tile.ts";

export { isAlone, OPENS, opens, type OpenKind } from "./opens.ts";

/** 大卡：系列、只有一張卡的課、品牌、中心。長相只有一種。 */
export type BigTile = {
  kind: "series" | "course" | "brand" | "center";
  id: string;
  path: string;
  title: string;
  pic: Pic | null;
  /** 圖是標誌（品牌）：整個放進框裡，不裁切；color＝標誌後面的底色。 */
  logo: boolean;
  tint: string;
  /** 幾門課、幾支教材、總共幾分鐘。 */
  courses: number;
  lessons: number;
  minutes: number;
  /** 最近一場的日期；沒有日期的是 null。還沒到的，畫面寫「倒數 N 天」。 */
  on: string | null;
  follows: number;
  views: number;
  followed: boolean;
};
/** 找課的一格封面：在原地打開（OPENS）；whole＝後台把這一區設成直接進整頁（path）。 */
export type MenuTile = Pick<BigTile, "id" | "path" | "title" | "pic" | "logo" | "tint" | "on"> & {
  kind: OpenKind;
  whole?: true;
  /** 名稱下面的一行小字：「3 門課」「12 張」。 */
  note: string;
  /** 打不開的原因（LINE頻道的檔案）：照樣列出來，加鎖。 */
  lock?: string;
  /** 寰宇明星才有。 */
  who?: StarSays;
  /** 教育中心才有：相簿裡的橫式照片（手機從裡面任選三張輪流放）。 */
  pics?: Pic[];
  /** 自己的中心，永遠排第一個。 */
  mine?: true;
  /** 檔案下載的分類是安麗品牌：名稱和品牌一樣分兩行。 */
  brand?: true;
} & Partial<Pick<BigTile, "courses" | "lessons" | "follows" | "views" | "followed">>;
/** 一位寰宇明星：獎銜只給獎章圖和讀螢幕的人用，畫面上不寫字；jobs＝傳統職業；first＝創辦人，永遠排第一個。 */
export type StarSays = { badge: Badge | null; rank: string; jobs: string[]; first?: true };
/** 「問 AI」：id＝上台的人的編號；why＝現在不能問的原因，空的就是可以問。 */
export type StarAsk = { id: string; why: string };
/** 找課的一區。count＝首頁捷徑上的數字，null＝沒有數字（找課自己不寫數量）；href＝標題右邊的「全部」打開的完整頁面（HEAD_PAGE）。 */
export type FindHead = { key: HeadKey; title: string; count: number | null; href: string; tiles: MenuTile[] };
/** GET /find/in?kind=&id=&after=：打開一格，裡面有什麼（課、教材、相簿、檔案）。按住先看一眼用的也是這一份的前三筆。 */
export type FindInside = {
  kind: OpenKind;
  id: string;
  title: string;
  /** 它自己的完整頁面。 */
  path: string;
  pic: Pic | null;
  /** 課程、系列的海報有兩張以上：封面一起輪播。 */
  reel?: ArtReel;
  logo: boolean;
  tint: string;
  /** 人物才有。ask＝null：本人不讓人問，不放按鈕。 */
  who?: StarSays & { ask: StarAsk | null };
  /** 名稱下面的小字：課程的日期、人物的中心、食譜的分類。訂閱、點閱、幾門課一律不寫（杜杜龍 2026-12-28、2026-12-31）。 */
  say: string[];
  /** 不能訂閱的是 null；kind、id＝送給 POST /follow 的（channel＝人）。 */
  follow: (Follow & { kind: "series" | "brand" | "center" | "channel" | "tag"; id: string }) | null;
  /** 可以改它的人才有：去哪裡改。 */
  edit: string | null;
  items: Tile[];
  total: number;
  next: string | null;
};
/** GET /find/gift?not=：幫我挑一個。head＝在哪一區；why：seen 都看過了（給的是看過的）、none 現在沒有可以播的。 */
export type FindGift = { tile: Tile | null; head: HeadKey | null; why: "" | "seen" | "none" };
/** 課程活動、安麗產品這兩列的大卡照什麼順序：系列編號或課程編號；沒列到的（新增的系列）接在後面。 */
export type TileOrder = { list: string[] };
export function cleanTileOrder(v: unknown): TileOrder {
  const list = (v as Partial<TileOrder> | null)?.list;
  return { list: [...new Set((Array.isArray(list) ? list : []).filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 60))].slice(0, 500) };
}
export function inOrder<T extends { id: string }>(tiles: readonly T[], list: readonly string[]): T[] {
  const at = new Map(list.map((id, i) => [id, i]));
  return tiles.map((x, i) => [x, at.get(x.id) ?? list.length + i] as const).sort((a, b) => a[1] - b[1]).map(([x]) => x);
}
/** 其中一列重新排過：這一列放最前面，另一列和暫時看不到的（下架的系列）照原本的順序留著。 */
export const reordered = (list: readonly string[], band: readonly string[]): string[] => [...band, ...list.filter((x) => !band.includes(x))];
/** 後台「課程卡的標記和順序」：兩項設定一起存。 */
export type CardsDoc = { ribbons: Ribbons; tiles: TileOrder };
export type CardsVer = Record<keyof CardsDoc, number>;
export type TileLine = Pick<BigTile, "id" | "title" | "pic" | "logo" | "tint" | "courses">;
/** GET /admin/cards/tiles：三列現在有哪些大卡。 */
export type CardsTiles = { /** 這三列現在叫什麼名字。 */ names: Record<"courses" | "amway" | "brands", string>; courses: TileLine[]; amway: TileLine[]; brands: TileLine[] };
export function badCards(v: CardsDoc): string {
  const bad = (Object.keys(RIBBONS) as (keyof Ribbons)[]).find((k) => v.ribbons[k].on && !v.ribbons[k].text.trim());
  if (bad) return `「${RIBBONS[bad].text}」要寫字，不想顯示就關掉`;
  return v.ribbons.soon.on && !v.ribbons.soon.text.includes("{n}") ? "倒數的文字要有 {n}，會換成還有幾天" : "";
}
export type FindPage = { heads: FindHead[]; /** 一律空的，只給還沒更新的舊畫面讀（熱門關鍵字那一排 2026-12-28 拿掉了）。 */ tags: string[]; /** 離開以後，剛剛打的字留幾分鐘。 */ minutes: number };

/** 依分類、品牌、獎銜、傳統職業、哪裡辦的挑：每一種有哪些選項、各有幾筆（哪裡辦的算課程，其他的算教材）。place 的值：hq 總部、centers 全部教育中心、其他＝中心編號。 */
export const PICK_KINDS = { cat: "分類", brand: "品牌", rank: "獎銜", title: "傳統職業", place: "哪裡辦的" } as const;
export type PickKind = keyof typeof PICK_KINDS;
/** 還有一種不在「依類別」的面板裡：找課的一整區（那一區標題右邊的「全部」）。 */
export type PickBy = PickKind | "head";
export const isPickKind = (v: string | null | undefined): v is PickKind => !!v && Object.hasOwn(PICK_KINDS, v);
export const isPickBy = (v: string | null | undefined): v is PickBy => v === "head" || isPickKind(v);
export const pickHref = (kind: PickBy, value: string): string => `/find?by=${kind}&value=${encodeURIComponent(value)}`;
/** 每一區自己的完整頁面：每一區標題右邊的「全部」都打得開，動作才會一樣。課程這幾區是「依類別」的那種頁，新的在上面。 */
export const HEAD_PAGE: Record<HeadKey, string> = {
  courses: pickHref("head", "courses"), centers: pickHref("head", "centers"), people: "/find?tab=people", files: "/files", cloud: "/channel",
  amway: pickHref("head", "amway"), brands: pickHref("head", "brands"), recipes: "/recipes", albums: "/album",
};
export type PickGroup = { kind: PickKind; items: { value: string; label: string; n: number }[] };
/** GET /find/pick?cat=…：那一種的課和教材，新的在上面。 */
/** path＝分享出去的網址：分類有短網址就用短的。 */
export type PickPage = { kind: PickBy; value: string; label: string; path: string; courses: CourseCard[]; items: LessonRow[]; total: number; next: string | null; /** 一整區（kind＝head）才有：那一頁是一面牆，courses 和 items 是空的。 */ wall?: Wall };
/** 一整區的牆：每一格一張；tags＝可以挑的標籤，照這個順序（課程用系列、品牌用分類、教育中心用地區）。 */
export type WallTile = Pick<BigTile, "id" | "path" | "title" | "pic" | "logo" | "tint" | "on"> & { kind: BigTile["kind"]; /** 名稱下面的一行小字。 */ note: string; tags: string[]; /** 找的時候也比對這些字，畫面上不寫。 */ words: string; mine?: true; gate?: CourseCard["gate"] };
export type Wall = { tags: string[]; tiles: WallTile[] };

/** 內容照種類分：品牌頁、課程頁的標籤。 */
export const ROW_KINDS = { video: "影片", audio: "聲音", pdf: "PDF", image: "圖片", file: "檔案", link: "連結" } as const;
export type RowKind = keyof typeof ROW_KINDS;
export function rowKind(r: Pick<LessonRow, "media" | "files">): RowKind {
  if (r.media) return r.media === "audio" ? "audio" : "video";
  const f = r.files[0];
  if (!f || f.kind === "link") return "link";
  if (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name)) return "pdf";
  return /^image|^(jpe?g|png|webp|gif|heic)$/i.test(f.type) || /\.(jpe?g|png|webp|gif|heic)$/i.test(f.name) ? "image" : "file";
}

export type Follow = { on: boolean; n: number };
export type SeriesPage = {
  id: string;
  name: string;
  title: string;
  path: string;
  pic: Pic | null;
  edm: Pic | null;
  /** 海報有兩張以上：封面一起輪播。 */
  reel?: ArtReel;
  host: string;
  follow: Follow;
  views: number;
  lessons: number;
  minutes: number;
  /** 照系列設定排好；row＝那一列顯示的名稱（日期、幾月，或拿掉重複字的課名）。 */
  courses: (CourseCard & { row: string; hidden: boolean })[];
  /** 能不能改這個系列的設定、在裡面新增課程。 */
  edit: boolean;
};
export type BrandPage = {
  id: string;
  name: string;
  path: string;
  logo: Pic | null;
  pic: Pic | null;
  color: string;
  follow: Follow;
  views: number;
  courses: CourseCard[];
  items: LessonRow[];
  /** 教材超過一次能給的量，往下捲再拿：?after=。 */
  next: string | null;
  kinds: { kind: RowKind; n: number }[];
  edit: boolean;
};

/** GET /find/people 的一位。 */
export type FindPerson = {
  id: string;
  name: string;
  path: string;
  pic: Pic | null;
  rank: string;
  badge: Badge | null;
  center: string;
  titles: string[];
  lessons: number;
  /** 我訂閱他的頻道。 */
  followed: boolean;
  /** 和我同一個中心。 */
  near: boolean;
  /** 不是寰宇的人：只有超級管理員看得到。 */
  outside: boolean;
  /** 可以問 AI：我看得到的分享裡有整段逐字稿，本人也沒有關掉。 */
  ask: boolean;
} & AskRank;

/** 找課每一區的名稱和順序（誰看得到在「四種身分看得到什麼」）。albums＝相簿要不要放進找課：平常關著，看使用率再決定（杜杜龍 2026-12-27）；cloud＝LINE頻道要不要放進找課，也是平常關著（杜杜龍 2026-12-31）。 */
/** whole＝按這一區的封面直接進整頁；沒有就是在原地打開（杜杜龍 2026-12-31：每一區都可以自己選）。 */
export type HeadsSetting = { list: { key: HeadKey; title: string; whole?: true }[]; albums: boolean; cloud: boolean };
/** 這一區現在有沒有放進找課（左邊的選單、右邊、搜尋、首頁的捷徑）。 */
export const headOn = (set: HeadsSetting, key: HeadKey): boolean => (key === "albums" || key === "cloud" ? set[key] : true);
export function cleanHeads(v: unknown): HeadsSetting {
  const s = v as Partial<HeadsSetting> | null | undefined;
  const list = (Array.isArray(s?.list) ? s.list : []).filter((x) => x && HEADS.includes(x.key));
  // 沒有「寰宇明星」的是 2026-12-27 改版以前存的：名稱和順序整份換成新的，不用到後台一格一格改。
  const had = list.some((x) => x.key === "people") ? list : [];
  const seen = had.filter((x, i) => had.findIndex((y) => y.key === x.key) === i).map((x) => ({ key: x.key, title: (typeof x.title === "string" ? x.title.trim() : "").slice(0, 12) || HEAD_LABEL[x.key], ...(x.whole === true ? { whole: true as const } : {}) }));
  return { list: [...seen, ...HEADS.filter((k) => !seen.some((x) => x.key === k)).map((key) => ({ key, title: HEAD_LABEL[key] }))], albums: s?.albums === true, cloud: s?.cloud === true };
}
