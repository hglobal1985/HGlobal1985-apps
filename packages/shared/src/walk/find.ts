/** 找課頁、系列頁、品牌頁的資料。 */
import type { CourseCard, LessonRow, Pic } from "../content.ts";
import { HEADS, HEAD_LABEL, type HeadKey } from "../gate.ts";
import type { Badge } from "../member.ts";
import { type Ribbons, RIBBONS } from "../settings/ribbons.ts";
import type { Tile } from "./tile.ts";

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
  /** 最近幾天（後台「找課的標題列」設的）新加進來的教材有幾個。 */
  fresh?: number;
  /** 這個人看過裡面幾門課；沒登入的沒有。 */
  seen?: number;
};
/** 找課頁的一區。tiles 空的＝按了直接打開 href；fresh＝新加的教材，peeks＝抽屜上面露出來的最新封面。 */
export type FindHead = { key: HeadKey; title: string; count: number | null; href: string | null; tiles: BigTile[]; fresh?: number; peeks?: Pic[] };
/** GET /find/mine：每一區學過百分之幾（看完的教材）；沒登入是空的。 */
export type FindMine = { learned: Partial<Record<HeadKey, number>> };
/** GET /find/peek?kind=&id=：按住卡片先看一眼。label＝「最新三門」。 */
export type PeekRow = { path: string; title: string; pic: Pic | null; tint: string; /** 右邊的小字：多久、哪一天。 */ note: string; lock: boolean };
export type FindPeek = { title: string; label: string; rows: PeekRow[] };
/** GET /find/gift?not=：幫我挑一門。只挑現在就能播、還沒看過的。why：seen 全都看過了、none 沒有能直接看的。 */
export type FindGift = { tile: Tile | null; course: string; why: "" | "seen" | "none" };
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
export type FindPage = { heads: FindHead[]; /** 搜尋框下面的一鍵標籤。 */ tags: string[]; /** 離開以後，剛剛打的字留幾分鐘。 */ minutes: number };

/** 依分類、品牌、獎銜、職稱、哪裡辦的挑：每一種有哪些選項、各有幾筆（哪裡辦的算課程，其他的算教材）。place 的值：hq 總部、centers 全部教育中心、其他＝中心編號。 */
export const PICK_KINDS = { cat: "分類", brand: "品牌", rank: "獎銜", title: "職稱", place: "哪裡辦的" } as const;
export type PickKind = keyof typeof PICK_KINDS;
export const pickHref = (kind: PickKind, value: string): string => `/find?by=${kind}&value=${encodeURIComponent(value)}`;
export type PickGroup = { kind: PickKind; items: { value: string; label: string; n: number }[] };
/** GET /find/pick?cat=…：那一種的課和教材，新的在上面。 */
/** path＝分享出去的網址：分類有短網址就用短的。 */
export type PickPage = { kind: PickKind; value: string; label: string; path: string; courses: CourseCard[]; items: LessonRow[]; total: number; next: string | null };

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

/** 找課頁標題列的名稱和順序（誰看得到在「三種身分看得到什麼」）。 */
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
};

/** newDays＝幾天以內加進來的算「新」；0＝不標。 */
export type HeadsSetting = { list: { key: HeadKey; title: string }[]; newDays: number };
export const NEW_DAYS = { usual: 14, max: 90 } as const;
export function cleanHeads(v: unknown): HeadsSetting {
  const had = (Array.isArray((v as HeadsSetting | null)?.list) ? (v as HeadsSetting).list : []).filter((x) => x && HEADS.includes(x.key));
  const seen = had.filter((x, i) => had.findIndex((y) => y.key === x.key) === i).map((x) => ({ key: x.key, title: (typeof x.title === "string" ? x.title.trim() : "").slice(0, 12) || HEAD_LABEL[x.key] }));
  const days = (v as Partial<HeadsSetting> | null)?.newDays;
  const newDays = typeof days === "number" && Number.isFinite(days) ? Math.min(NEW_DAYS.max, Math.max(0, Math.round(days))) : NEW_DAYS.usual;
  return { list: [...seen, ...HEADS.filter((k) => !seen.some((x) => x.key === k)).map((key) => ({ key, title: HEAD_LABEL[key] }))], newDays };
}
