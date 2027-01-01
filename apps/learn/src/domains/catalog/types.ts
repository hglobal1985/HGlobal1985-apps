/** 目錄：全站上架內容的樣子。都在記憶體裡、互相指得到（course.blocks、lesson.course…），讀它不花資料庫。不可以改它的內容。 */
import type { CourseHead, DownloadWho, SeriesRules, ViewScope } from "../../shared.ts";

export type Art = { edm: string | null; cover: string | null; /** 直式封面以外的海報。 */ posters: string[]; rect: Rect | null; viewY: number; ver: number };
export type Rect = { x: number; y: number; w: number };

export type Brand = { id: string; name: string; pos: number; cats: string[]; logo: string | null; bg: string | null; bgColor: string; /** 深色模式的底色；空白＝照 bgColor。 */ bgDark: string; ver: number; slug: string | null };
export type Series = {
  id: string;
  name: string;
  /** 清單上顯示的名稱。 */
  title: string;
  pos: number;
  listType: string;
  sheetTitle: string;
  sheetOrder: string;
  sheetStrip: string;
  urlMode: string;
  showInAll: boolean;
  guidanceUnit: string;
  host: { unit: string | null; name: string } | null;
  art: Art;
  slug: string | null;
  /** 往下帶給「繼承」的卡的設定。 */
  rules: SeriesRules;
  courses: Course[];
};
export type Host = { unit: string | null; name: string };
export type Course = {
  id: string;
  no: number;
  kind: "course" | "list";
  head: CourseHead;
  status: "draft" | "published" | "archived";
  title: string;
  about: string;
  cats: string[];
  series: Series | null;
  /** 系列頁上單獨藏起這一張。 */
  seriesHidden: boolean;
  /** 跟著系列的設定（勾了繼承，而且不是「未分類」）：下面的範圍、獎銜、下載、地點已經換成系列的。 */
  follows: boolean;
  /** 裡面的檔案和文件連結也列在「課程檔案下載」。 */
  inDepot: boolean;
  listType: string;
  pos: number;
  scope: ViewScope;
  /** 最低獎銜代碼；none＝不限。 */
  minRank: string;
  presidentOk: boolean;
  inviteOnly: boolean;
  /** 打開了邀請碼：報名時可以輸入，輸入對的當下開通。 */
  codeOn: boolean;
  /** 免費改成收費的那一天（那天以前加入的會員照樣直接看）；沒有＝null。 */
  freeTo: string | null;
  price: number;
  priceTba: boolean;
  early: { price: number; until: string } | null;
  diamondFree: boolean;
  /** 附件給誰預覽（空白＝看得到課就可以）。 */
  look: DownloadWho;
  /** 附件給誰下載（空白＝照全站預設）；報名通過的人是不是也可以。 */
  download: DownloadWho;
  downloadEnrolled: boolean;
  /** 要報名通過才打得開。 */
  needsEnroll: boolean;
  /** 有原價、費用待定：報名要審核。 */
  paid: boolean;
  starts: string | null;
  ends: string | null;
  location: string;
  noLocation: boolean;
  /** 給人看的地點：線上課（上課的連結報名後才給）、設定成不顯示地點的，是空白。 */
  place: string;
  online: boolean;
  guidanceUnit: string;
  chapterCovers: boolean;
  blockPhotos: boolean;
  showDates: boolean;
  sheetStrip: string;
  tint: string;
  art: Art;
  ver: number;
  by: string;
  createdAt: string;
  updatedAt: string;
  hosts: Host[];
  brands: Brand[];
  /** 唯一的網址（/013/5、/u40/12、/course/88）。 */
  path: string;
  blocks: Block[];
  /** 自己的教材（不含完整版影片），照順序。 */
  lessons: Lesson[];
  /** 頁面上看得到的全部教材：自己的，加上連結區塊帶進來的。 */
  items: Lesson[];
  /** 這一頁每筆教材的分享編號（課程網址?5）：教材 id → 號碼，連結區塊帶進來的也有。 */
  nos: Map<string, number>;
  /** 倒過來：分享網址後面的號碼 → 教材編號（合併過的教材會有兩個號碼）。 */
  byNo: Map<number, string>;
  /** 整堂課的完整版影片。 */
  full: Lesson[];
  /** 可以學習的教材（堂數、總時數、完課都用這一份）。 */
  learn: Lesson[];
  minutes: number;
  /** 卡片上寫的分享人那一筆。 */
  lead: Lesson | null;
};
export type Block = {
  id: string;
  course: Course;
  /** 分享編號（課程網址?b=2）。 */
  no: number | null;
  title: string;
  pos: number;
  inSheet: boolean;
  cats: string[];
  brands: Brand[];
  /** 內容來自別的清單的這個區塊。 */
  link: Block | null;
  cover: string | null;
  poster: string | null;
  ver: number;
  /** 這個區塊的教材（連結區塊＝來源那一塊的）。 */
  lessons: Lesson[];
};
export type Speaker = { person: Person; role: "speaker" | "host"; /** 上台當時的獎銜、傳統職業。 */ rank: string; title: string; face: boolean };
export type Attach = { id: string; main: boolean; name: string; kind: "file" | "link"; type: string; key: string | null; url: string | null; size: number; contentType: string; /** 什麼時候放進來的。 */ at: string; /** 自己另外設的（空白＝照課程）。 */ look: DownloadWho; save: DownloadWho };
export type Lesson = {
  id: string;
  course: Course;
  block: Block | null;
  /** 在自己課程頁上的分享編號。 */
  no: number | null;
  pos: number;
  title: string;
  /** 什麼時候加進來的；從舊網站搬來的沒有記，是空白。 */
  made: string;
  /** 播放編號：同一段影片放在好幾門課裡共用一個。 */
  play: string;
  media: Media | null;
  start: number | null;
  end: number | null;
  minutes: number;
  on: string | null;
  /** 完整版影片（標示的、放在完整版那一塊的都是）：排在課程最後那一塊，不算在堂數裡。 */
  isFull: boolean;
  /** 在編輯畫面標示「完整版」（還留在原本的區塊裡，所以知道是哪一塊的完整版）。 */
  fullMark: boolean;
  /** 只放在「附件」的影片：課程頁的列表、縮圖、堂數都不算它。 */
  asFile: boolean;
  /** 放在附件的影片：誰可以下載、打開原始影片；空白＝照這門課的。 */
  save: DownloadWho;
  /** 算不算「看完幾堂」：有分段的課，完整版不算（內容重複）；看到哪裡照樣記，也會算進分段（play/twins.ts）。 */
  counts: boolean;
  isLead: boolean;
  isTopic: boolean;
  isSummary: boolean;
  isShort: boolean;
  openNew: boolean | null;
  /** 自己上傳的封面。 */
  cover: string | null;
  still: string | null;
  thumbSec: number | null;
  aiSec: number | null;
  ver: number;
  people: Speaker[];
  files: Attach[];
  /** 關鍵字：AI 從標題和逐字稿讀出來的主題（domains/words）；不要的不在裡面，併過的是主要的寫法。 */
  words: string[];
};
export type Media = { id: string; type: "youtube" | "mux" | "gj" | "audio" | "clip"; ref: string; seconds: number; ratio: number | null; hls: string | null; poster: string | null; dead: boolean };
/** rank、title＝新增教材時預設帶出來的獎銜（代碼）、傳統職業。 */
export type Person = { id: string; name: string; code: string | null; member: string | null; rank: string; title: string; askOff: boolean; photos: { id: string; key: string; ver: number }[]; lessons: Lesson[] };
export type Editor = { unit: string; member: string; create: boolean; editOthers: boolean; deleteOthers: boolean };
export type Helper = { course: string; member: string; review: boolean; edit: boolean };

export type Catalog = {
  courses: Map<string, Course>;
  /** 照順序排好的全部課程（含還沒上架和封存的，拿來用之前要過 gate）。 */
  list: Course[];
  blocks: Map<string, Block>;
  lessons: Map<string, Lesson>;
  plays: Map<string, Lesson[]>;
  /** Google 雲端的檔案編號 → 真正多大；問不到的、線上文件不在裡面。 */
  sizes: Map<string, number>;
  series: Map<string, Series>;
  brands: Map<string, Brand>;
  people: Map<string, Person>;
  /** 名字（整理過的）→ 人。 */
  names: Map<string, Person>;
  /** 會員編號 → 他上台分享的那個人。 */
  speakers: Map<string, Person[]>;
  editors: Editor[];
  helpers: Helper[];
  /** 網址第一段 → 中心或系列；moved＝舊名稱。 */
  slugs: Map<string, { kind: string; id: string; moved: boolean }>;
  /** `中心或系列編號/名稱` → 課程。 */
  courseSlugs: Map<string, { course: Course; moved: boolean }>;
  /** 回收桶裡的卡還占著的（30 天內救得回來，不能給別張卡用）。 */
  heldSlugs: Set<string>;
  /** `center:編號`、`series:編號` → 現在的網址名稱。 */
  slugOf: Map<string, string>;
};
