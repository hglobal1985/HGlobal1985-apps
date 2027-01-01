/** 編輯工作室各個網址回什麼（伺服器和畫面共用；一張卡的內容在 studio.ts）。 */
import type { SeriesRules } from "./inherit.ts";
import type { CourseHead, KindState } from "./gate.ts";
import type { WatchKind } from "./member.ts";
import type { Pic } from "./content.ts";
import type { HostUnit } from "./where.ts";
import type { CourseFields, FileDoc, HostDoc, MediaInfo, PersonDoc, RectDoc, StudioCourse, StudioDoc } from "./studio.ts";

/** 發布、恢復、搬移之後回最新的這張卡；undo＝畫面下方五秒內的「復原」。 */
export type Published = { course: StudioCourse; undo: { id: string; label: string } | null };

/** POST /studio/probe：貼上網址，自動帶出標題、長度、日期、像是誰分享的。 */
export type Probe = {
  /** 影片或聲音，放進 lesson.media；不是影片的是 null。 */
  media: MediaInfo | null;
  /** 網頁、雲端文件：放進 lesson.files。 */
  file: FileDoc | null;
  /** 整份播放清單：請他用「匯入」。 */
  list: { type: "youtube-list" | "gj-list"; ref: string } | null;
  title: string;
  on: string | null;
  minutes: number;
  people: PersonDoc[];
  /** 這支影片已經放在哪幾張卡（照樣可以放，只是讓他知道）。 */
  same: { title: string; path: string }[];
};

export type PersonPick = PersonDoc & { /** 頭像或照片。 */ pic: string | null; center: string; /** 上台分享過幾次；0＝名冊上還沒分享過的會員。 */ count: number; /** 會員中心認得這個人（獎銜照會員中心）。 */ linked: boolean; /** 他的會員編號；不是會員＝null。 */ who: string | null; /** 會員資料現在的傳統職業。 */ jobs: string[] };
/** GET /studio/options：編輯畫面的選單，一次拿齊，打字馬上篩。 */
export type StudioOptions = {
  series: { id: string; name: string; title: string; /** 系列的英文網址；還沒有取的是空白。 */ slug: string; head: CourseHead; lists: boolean; count: number; /** 最近一次放新課是哪一天（排「常用的」）。 */ last: string | null; /** 系列自己的封面：課程沒有自己的封面時，網站上顯示的就是它。 */ pic: Pic | null; /** 往下帶給「繼承」的卡的設定。 */ rules: SeriesRules }[];
  brands: { id: string; name: string; cats: string[] }[];
  /** 用過的分類、地點，常用的在前。 */
  cats: string[];
  locations: string[];
  /** 主辦單位可以選的：一個系統一組。 */
  units: HostUnit[];
  ranks: { code: string; name: string; level: number }[];
  /** 檔案預設給誰下載：「白金以上」（後台「開關和數字」）。 */
  download: string;
  people: PersonPick[];
};
/** 從別張卡挑區塊（連過來、搬過去）用。 */
export type CardPick = { id: string; title: string; path: string; series: string; starts: string | null; blocks: { id: string; title: string; count: number; linked: boolean }[] };

/** GET、POST /studio/courses/:id/kinds：這一門課給哪幾種身分看。kinds 是 null＝還沒發布過；can＝他能不能改（超級管理員）。 */
export type CourseKinds = { kinds: Record<WatchKind, KindState> | null; ver: number; can: boolean };
/** GET /studio/courses/:id/impact：刪除之前先看會影響什麼。 */
export type DeleteImpact = { ok: number; pending: number; comments: number; lessons: number; usedBy: { title: string; path: string }[] };
export type TrashRow = { id: string; title: string; at: string; /** 哪一天會永久刪除。 */ until: string; lessons: number; canDelete: boolean };
export type Version = { ver: number; at: string; by: string; note: string; lines: string[]; /** 現在的樣子。 */ now: boolean };
export type OldVersion = { ver: number; doc: StudioDoc; media: Record<string, MediaInfo>; /** 有幾個圖片或檔案已經永久刪除。 */ missing: number };

// ───────────── 系列、品牌 ─────────────
export type SeriesDoc = {
  name: string;
  /** 清單上顯示的名稱；空白＝用原本的名稱。 */
  shown: string;
  listType: CourseFields["listType"];
  /** 系列清單每一列寫什麼、怎麼排。 */
  sheetTitle: "date" | "number" | "year" | "month" | "name";
  sheetOrder: "desc" | "asc" | "manual";
  sheetStrip: string;
  urlMode: "number" | "year" | "month" | "day";
  showInAll: boolean;
  guidance: string;
  host: HostDoc | null;
  edm: string | null;
  cover: string | null;
  posters: string[];
  rect: RectDoc | null;
  viewY: number;
  slug: string;
  /** 底下打勾「繼承」的卡都照這些；沒寫的那一組＝每張卡自己設。 */
  rules: SeriesRules;
};
export type SeriesCard = { id: string; title: string; /** 系列清單上這一列寫的字。 */ row: string; path: string; status: CourseFields["status"]; starts: string | null; hidden: boolean; enrolled: number; /** 繼承系列卡的設定。 */ inherit: boolean };
export type SeriesEdit = { id: string; path: string; head: CourseHead; ver: string; doc: SeriesDoc; template: Partial<CourseFields>; courses: SeriesCard[] };
export type SeriesRow = { id: string; name: string; title: string; count: number; head: CourseHead; slug: string; pic: Pic | null };
/** 可以一次套用的欄位（名稱、日期、上台的人是每一張自己的，不在裡面）。誰能看、獎銜、下載、地點、主辦單位不在這裡：放在系列的設定，打勾繼承的卡自動跟著（inherit.ts）。 */
export const APPLY_GROUPS = [
  { key: "basics", label: "基本資料", fields: ["cats", "brands"] },
  { key: "price", label: "費用", fields: ["price", "priceTba", "diamondFree", "payNote"] },
  { key: "enroll", label: "怎麼報名", fields: ["inviteOnly", "enrollOn", "codeOn", "inviteCode"] },
  { key: "status", label: "上架", fields: ["status"] },
] as const;
/** 一次套用到整個系列：先看每一張會改什麼（dry），再真的改。 */
export type ApplyPlan = { fields: string[]; courses: { id: string; title: string; change: string[]; skip: string }[]; done: number; undo: { id: string; label: string } | null };
/** 把一門課已開通的學員加進同系列其他課：先看每一門會加幾位（dry），再真的加。had＝本來就有的。 */
export type RosterPlan = { from: { id: string; title: string; members: number }; to: { id: string; title: string; add: number; had: number; skip: string }[]; done: number; undo: { id: string; label: string } | null };

/** 短片規則：改成 max 分鐘以內時，哪些會變成短片（on）、不再是短片（off）、人指定過所以不動（manual）。 */
export type ShortRow = { id: string; title: string; course: string; path: string };
export type ShortsPage = {
  /** 現在用的分鐘數和版本。 */
  max: number;
  ver: number;
  /** 現在一共幾支短片，其中幾支是人指定的。 */
  now: number;
  byHand: number;
  on: ShortRow[];
  off: ShortRow[];
  manual: ShortRow[];
  /** 整張卡都算短片、都算主題的。 */
  kinds: { id: string; title: string; series: string; type: "shorts" | "theme" }[];
};

export type BrandDoc = { name: string; cats: string[]; logo: string | null; bg: string | null; bgColor: string; bgColorDark: string };
export type BrandEdit = { id: string; ver: string; doc: BrandDoc; lessons: number; /** 找課上那張品牌卡。 */ card: { id: string; path: string } | null };

// ───────────── 誰可以編 ─────────────
export type EditorRow = { member: string; name: string; avatar: string | null; rank: string; unit: string; center: string; create: boolean; editOthers: boolean; deleteOthers: boolean; /** 已經換中心：權限自動失效。 */ moved: boolean };
/** GET /studio/editors：units＝這個人可以管的中心（總部是全部）。 */
export type EditorsPage = { items: EditorRow[]; units: { id: string; name: string }[] };
export type HelperRow = { member: string; name: string; avatar: string | null; review: boolean; edit: boolean };
/** 短網址：網址第一段（系列、中心、分類）。分類沒有編號，id 就是它的名字。old＝以前的名稱，永遠轉到現在的。 */
export type SlugRow = { kind: "series" | "center" | "cat"; id: string; name: string; slug: string; old: string[] };

// ───────────── 把 Google 雲端的原始檔案搬進來 ─────────────
/** POST /studio/originals { urls }：搬之前先看有幾個、多大、每個月多少錢。 */
export type OriginalsGuess = {
  /** 可以搬的有幾個。 */
  n: number;
  /** 知道大小的加起來。 */
  bytes: number;
  /** 裡面有幾個是 Google 自己的簡報、文件：搬的時候才變成檔案，現在不知道多大。 */
  native: number;
  /** 沒有開放、不能下載、影片…搬不動的，會維持連結。 */
  no: number;
  /** 每個月最多多花幾美元。 */
  usd: number;
};
/** GET /studio/courses/:id/originals：搬到哪裡了。 */
export type OriginalsState = { done: number; bytes: number; left: number; stuck: { name: string; why: string }[]; /** 在預覽版選的：背景工作由正式版做，要等這一版上線才會開始搬。 */ later?: boolean };
