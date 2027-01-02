/**
 * 找課的「檔案下載」（檔案庫）：前台、後台、伺服器共用的格式。
 * 檔案有兩種來源，畫面上放在一起：
 * - course＝課程裡的：直接從課程讀，誰看得到跟著課程走；標籤自動帶那門課的品牌和分類。改名、換檔、刪掉在課程裡做。
 * - own＝直接放進來、不在課程裡的：和雲端檔案用同一套（/locker/… 帶 owner: "depot"），所以上傳、連結、改名、換內容、
 *   誰看得到、資料夾、回收桶、檔案頁、讚、留言全部一樣。
 */
import type { ChatPeer } from "./chat.ts";
import type { Pic } from "./content.ts";
import type { DownloadGate, DownloadWho } from "./gate-download.ts";
import { type GateWhy, HEAD_LABEL } from "./gate.ts";
import type { FileKind } from "./links.ts";
import type { LockerFolder, LockerLevel, LockerRule } from "./locker.ts";

/** 直接放進檔案庫的檔案和資料夾，「主人」寫這個字（不是任何一位會員）。 */
export const DEPOT = "depot";
export const DEPOT_NAME = HEAD_LABEL.files;

// ───────────── 種類與排序 ─────────────
export const DEPOT_TYPES = [
  { key: "all", label: "全部" },
  { key: "video", label: "影片" },
  { key: "ppt", label: "簡報" },
  { key: "doc", label: "文件" },
  { key: "image", label: "圖片" },
  { key: "other", label: "其他" },
] as const;
export type DepotType = (typeof DEPOT_TYPES)[number]["key"];
/** 影音和社群網站的連結算「影片」：大家是照「看影片」在找的。 */
const TYPE_OF: Partial<Record<FileKind, Exclude<DepotType, "all">>> = {
  video: "video", youtube: "video", ganjing: "video", vimeo: "video", facebook: "video", instagram: "video", wechat: "video",
  ppt: "ppt", google_slides: "ppt", canva: "ppt",
  pdf: "doc", word: "doc", excel: "doc", text: "doc", google_docs: "doc", google_sheets: "doc", google_forms: "doc", notion: "doc",
  image: "image",
};
export const depotType = (kind: FileKind): Exclude<DepotType, "all"> => TYPE_OF[kind] ?? "other";

export const DEPOT_SORTS = [
  { key: "new", label: "新到舊" },
  { key: "old", label: "舊到新" },
  { key: "name", label: "名稱" },
  { key: "size", label: "檔案大到小" },
  { key: "hot", label: "最多人看" },
] as const;
export type DepotSort = (typeof DEPOT_SORTS)[number]["key"];

// ───────────── 標籤 ─────────────
/** 一個標籤：品牌，或課程的分類。編號永遠不變，也不會給別的標籤用。 */
export type DepotTag = {
  no: number;
  kind: "brand" | "cat";
  /** 品牌編號，或分類的名稱。 */
  ref: string;
  name: string;
  emoji: string;
  /** 標籤頁的網址：/tag/opp（有短網址時）或 /tag/12。 */
  path: string;
  pic: Pic | null;
  /** 圖片後面的底色。 */
  bg: string;
  /** 有幾個檔案（每個人看到的數字一樣）。 */
  n: number;
};
/** 標籤的圖後面可以選的底色（Logo 多半是去背的：淡的放深色 Logo、深的放白色 Logo）。 */
export const TAG_COLORS = ["#FFFFFF", "#F1EDE3", "#E4F0E6", "#E3EDF9", "#FCE8E4", "#F1E6F6", "#FFF1CC", "#0F5B3E", "#123A63", "#7A2331", "#2B2B2B"] as const;
/** 短網址：英文小寫開頭，2～30 個小寫英文、數字、減號。 */
export const TAG_SLUG = /^[a-z][a-z0-9-]{1,29}$/;
export const tagPath = (t: { no: number; slug?: string | null }): string => `/tag/${t.slug || t.no}`;

// ───────────── 檔案 ─────────────
export type DepotFile = {
  /** 課程裡的＝教材檔案的編號（POST /materials/:id/open）；直接放進來的＝/f/編號。 */
  id: string;
  from: "course" | "own";
  name: string;
  kind: FileKind;
  size: number;
  seconds: number;
  /** 縮圖；還沒有的用課程的封面。 */
  pic: Pic | null;
  /** 簡報、文件有幾頁；不知道就沒有。 */
  pages?: number;
  at: string;
  tags: number[];
  /** 裡面哪幾個是課程帶來的（到課程裡才能改）：可以整理的人才有。 */
  auto?: number[];
  folder: string;
  /** 在哪一堂：點了去那裡（課程裡的才有）。 */
  lesson?: { id: string; title: string; course: string; path: string };
  /** 連結（直接放進來的，或課程清單裡的雲端文件）：打開是原本的網址。 */
  link?: string;
  /** 打不開的原因；可以打開就沒有。 */
  lock?: { why: GateWhy | "level"; text: string };
  /** 他不能下載：原因（可以下載的沒有這一欄；打開來看不受影響）。 */
  save?: DownloadGate;
  /** 直接放進來的：誰看得到。 */
  level?: LockerLevel;
  all?: true;
  /** 看過、下載過幾次。 */
  views: number;
  downloads: number;
  /** 備註：可以整理的人才看得到。 */
  note?: string;
  /** NAS 上的微信影片：可以改說明，改了 NAS 也會跟著改。可以整理的人才有。 */
  film?: true;
  /** 放在 NAS 上：只給超級管理員分辨用。 */
  nas?: true;
  /** 這個檔案自己設的「誰可以下載」；沒設就沒有這一欄。可以整理的人才有。 */
  saveWho?: DownloadWho;
  /** 搜尋時：檔名沒有寫到，但是裡面有（文件的字、影片講的話）；這是那一小段。 */
  inText?: string;
};

/** 一份課程清單變成的資料夾。id＝「c:課程編號」，打開 /depot/files?folder=c:編號。 */
export type DepotList = { id: string; name: string; n: number; /** 那份清單的網址。 */ path: string };
export const listFolder = (course: string): string => `c:${course}`;
/** GET /depot */
export type DepotHome = {
  total: number;
  /** 有檔案的品牌、分類。 */
  tags: DepotTag[];
  folders: LockerFolder[];
  /** 跟著課程清單走的資料夾（清單「進階」打開「也放進檔案下載」）：裡面放什麼、誰看得到都跟著那份清單。 */
  lists: DepotList[];
  /** 可以整理。 */
  edit: boolean;
  /** 一個標籤都沒有的檔案有幾個（可以整理的人才有）。 */
  loose?: number;
};
/** GET /depot/files?tag=&folder=&type=&sort=&q=&after= */
export type DepotFiles = {
  items: DepotFile[];
  next: string | null;
  total: number;
  /** 每一種類型有幾個（不管現在選哪一種）。 */
  types: Partial<Record<DepotType, number>>;
  /** 裡面有幾個放在 NAS：只有超級管理員拿得到。 */
  nas?: number;
  /** 打開標籤頁時：這個標籤，和我有沒有訂閱。 */
  tag?: DepotTag & { slug: string | null; follow: { on: boolean; n: number }; /** 訂閱時送給 POST /follow 的。 */ sub: { kind: "brand" | "tag"; id: string } };
  /** 打開資料夾時：從最外層走到這裡。 */
  way?: { id: string; name: string }[];
  /** near＝沒有完全符合的，這些是相近的。 */
  how?: "exact" | "near" | "none";
};
/** 「未分類」：一個標籤都沒有的（可以整理的人才能看）。 */
export const LOOSE = "none";

/** GET /depot/files/:id：紀錄、哪裡在用、以前的版本（可以整理的人才能看）。 */
export type DepotAbout = {
  file: DepotFile;
  by: ChatPeer | null;
  /** 用到它的每一筆教材。 */
  uses: { title: string; course: string; path: string }[];
  versions: { v: number; name: string; size: number; at: string; by: string }[];
  log: DepotLog[];
};
export type DepotLog = { id: number; at: string; by: string; say: string; detail: string; /** 哪一個檔案；已經刪掉的是空白。 */ file: string; name: string };

/** 新增、上傳時可以一起給的。 */
export type DepotPlace = { folder?: string; level?: LockerLevel; rule?: LockerRule; tags?: number[]; note?: string };
/** 以前就有一樣的，沒有再存一次。where＝在哪裡（課名，或「檔案庫」）。 */
export type DepotHad = { id: string; name: string; where: string };
export type DepotAdded = { items: DepotFile[]; had: DepotHad[] };

// ───────────── 後台 ─────────────
/** GET /admin/depot */
export type DepotAdmin = {
  types: { key: Exclude<DepotType, "all">; label: string; n: number; bytes: number; views: number; downloads: number }[];
  tags: (DepotTag & { bytes: number; downloads: number; subs: number })[];
  total: { n: number; own: number; bytes: number; loose: number; bin: number; /** 還沒有封面圖。 */ bare: number; /** 還在等決定的標籤申請。 */ asks: number };
  /** 最近 30 天下載最多的十個。 */
  top: { file: DepotFile; n: number }[];
  twins: DepotTwins[];
};
/** 可能重複的一組：檔名一樣，或影片一樣長。只提醒，不會自動刪；POST /admin/depot/fine { key } ＝不是重複，以後不列。 */
export type DepotTwins = { key: string; why: "name" | "long"; files: DepotFile[] };
/** GET /admin/depot/tags：每一個標籤的圖示、短網址、圖片（沒有檔案在用的分類也列，可以先設好）。 */
export type DepotTagEdit = DepotTag & { slug: string | null; logo: string | null; cover: string | null };
export type DepotAsk = { id: string; kind: "brand" | "cat"; name: string; by: ChatPeer; file: { id: string; name: string } | null; at: string; state: "wait" | "ok" | "no" };

/** 檔名裡有品牌的名字（中文兩個字以上、英文三個字母以上的詞）就算：上傳時預設替他選好。 */
export function brandsIn(name: string, brands: readonly { no: number; name: string }[]): number[] {
  const text = name.normalize("NFKC").toLowerCase();
  return brands.filter((b) => (b.name.normalize("NFKC").toLowerCase().match(/[\p{Script=Han}]{2,}|[a-z0-9]{3,}/gu) ?? []).some((w) => text.includes(w))).map((b) => b.no);
}
