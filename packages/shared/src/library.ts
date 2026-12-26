/**
 * 後台「內容」：全站的課程、影片、檔案、相簿在同一個清單，勾很多個可以一次改（計劃書第 43 頁）。
 * GET /admin/content 清單、GET /admin/content/ids 照條件全選、POST /admin/content/look 勾起來的是什麼、POST /admin/content 一次改。
 */
import type { Pic } from "./content.ts";
import type { CourseHead, ViewScope } from "./gate.ts";
import type { MemberKind } from "./member.ts";

export const LIB_KINDS = [
  { key: "course", label: "課程" },
  { key: "video", label: "影片" },
  { key: "short", label: "短影音" },
  { key: "audio", label: "聲音" },
  { key: "file", label: "檔案" },
  { key: "album", label: "相簿" },
  { key: "event", label: "活動" },
] as const;
export type LibKind = (typeof LIB_KINDS)[number]["key"];
export const LIB_KIND = Object.fromEntries(LIB_KINDS.map((k) => [k.key, k.label])) as Record<LibKind, string>;

export type LibState = "published" | "draft" | "archived";
export const LIB_STATE: Record<LibState, string> = { published: "上架中", draft: "下架", archived: "封存" };

/** 「誰能看」的篩選。rank、invite 是另外加的限制，和範圍可以同時有。 */
export const LIB_WHO = [
  { key: "all", label: "所有人" },
  { key: "members", label: "登入會員" },
  { key: "hglobal", label: "寰宇夥伴" },
  { key: "center", label: "中心會員" },
  { key: "link", label: "私密連結" },
  { key: "rank", label: "有獎銜限制" },
  { key: "invite", label: "指定邀請" },
] as const;
export type LibWho = (typeof LIB_WHO)[number]["key"];
export const scopeKey = (s: ViewScope): LibWho => (s === "link_guest" || s === "link_login" ? "link" : s);

export const LIB_SORT = [
  { key: "at", label: "最近修改" },
  { key: "views", label: "最多人看" },
  { key: "on", label: "日期新的" },
  { key: "name", label: "名稱" },
] as const;
export type LibSort = (typeof LIB_SORT)[number]["key"];

/** 一次最多勾幾個；清單一次給幾列。 */
export const LIB_MAX = 3000;

export type LibRow = {
  /** c:課程、l:教材、b:相簿（區塊）。 */
  id: string;
  kind: LibKind;
  title: string;
  /** 8 堂、1:51:00、PDF、186 張、12/25。 */
  sub: string;
  /** 放在哪裡：系列，或哪一門課。 */
  at: string;
  state: LibState;
  /** 誰能看（影片、相簿照它那一門課的）。 */
  who: string;
  pic: Pic | null;
  /** 會員看到的那一頁／編輯畫面。 */
  path: string;
  edit: string;
  /** 看過幾次；要報名的課是幾個人報名。 */
  n: number;
  unit: "次" | "人報名";
};
export type LibPage = { items: LibRow[]; next?: string; total: number };

/** 勾起來的是什麼：幾門課、幾支影片、幾本相簿，現在有哪些標籤（n＝幾個有）。 */
export type LibTag = { key: string; label: string; n: number };
export type LibLook = {
  /** 勾了哪些（最多 300 個）。 */
  names: { id: string; title: string }[];
  courses: number;
  lessons: number;
  albums: number;
  /** cat:分類、brand:品牌編號（課程和相簿的）。 */
  tags: LibTag[];
  /** 影片自己的關鍵字。 */
  words: LibTag[];
  shorts: number;
  /** 換系列、換專區／三種身分、關鍵字，只有超級管理員可以。 */
  owner: boolean;
};

/** 三種身分：一定給看、不給看、照平常的規則。 */
export type LibShow = "show" | "hide" | "plain";
export type LibDo =
  | { do: "who"; scope?: ViewScope; minRank?: string; presidentOk?: boolean }
  | { do: "kinds"; kinds: Partial<Record<MemberKind, LibShow>> }
  | { do: "tags"; add: string[]; drop: string[] }
  | { do: "words"; add: string[]; drop: string[] }
  | { do: "short"; short: boolean | null }
  | { do: "series"; series: string }
  | { do: "head"; head: CourseHead }
  | { do: "to"; course: string; block: string; copy?: boolean }
  | { do: "state"; state: LibState }
  | { do: "drop" };
/** done 真的改了幾個、skip 哪幾個不能改、rest 還沒輪到的（再送一次）、undo 由新到舊。 */
export type LibDone = { done: number; skip: { title: string; why: string }[]; rest: string[]; undo: { id: string; label: string }[] };
