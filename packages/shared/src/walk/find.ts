/** 找課頁、系列頁、品牌頁的資料。 */
import type { CourseCard, LessonRow, Pic } from "../content.ts";
import { HEADS, HEAD_LABEL, type HeadKey } from "../gate.ts";
import type { Badge } from "../member.ts";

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
/** 找課頁的一列標題。tiles 空的＝按了直接打開 href。 */
export type FindHead = { key: HeadKey; title: string; count: number | null; href: string | null; tiles: BigTile[] };
export type FindPage = { heads: FindHead[]; /** 搜尋框下面的一鍵標籤。 */ tags: string[]; /** 離開以後，剛剛打的字留幾分鐘。 */ minutes: number };

/** 依分類、品牌、獎銜、職稱挑：每一種有哪些選項、各有幾筆。 */
export const PICK_KINDS = { cat: "分類", brand: "品牌", rank: "獎銜", title: "職稱" } as const;
export type PickKind = keyof typeof PICK_KINDS;
export type PickGroup = { kind: PickKind; items: { value: string; label: string; n: number }[] };
/** GET /find/pick?cat=…：那一種的課和教材，新的在上面。 */
export type PickPage = { kind: PickKind; value: string; label: string; courses: CourseCard[]; items: LessonRow[]; total: number; next: string | null };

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

export type HeadsSetting = { list: { key: HeadKey; title: string }[] };
export function cleanHeads(v: unknown): HeadsSetting {
  const had = (Array.isArray((v as HeadsSetting | null)?.list) ? (v as HeadsSetting).list : []).filter((x) => x && HEADS.includes(x.key));
  const seen = had.filter((x, i) => had.findIndex((y) => y.key === x.key) === i).map((x) => ({ key: x.key, title: (typeof x.title === "string" ? x.title.trim() : "").slice(0, 12) || HEAD_LABEL[x.key] }));
  return { list: [...seen, ...HEADS.filter((k) => !seen.some((x) => x.key === k)).map((key) => ({ key, title: HEAD_LABEL[key] }))] };
}
