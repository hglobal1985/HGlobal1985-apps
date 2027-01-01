/** 內容的卡片和列：清單、搜尋、首頁、中心頁、系列頁都用同一種格式（伺服器的 domains/catalog/cards.ts 做出來）。 */
import type { CourseHead, GateResult, ViewScope } from "./gate.ts";
import type { DownloadGate } from "./gate-download.ts";

/** 一張圖。src 已經帶版本號，可以放心長期快取；要小圖時 Img 自己加寬度。 */
export type Pic = {
  src: string;
  /** 寬÷高；不知道就不寫。 */
  ratio?: number;
  /** 只顯示這一塊（0～1，x、y＝左上角，w＝寬度佔整張的幾成）。 */
  rect?: { x: number; y: number; w: number };
  /** 直式 EDM 放進橫框時，從上面多少開始看（0～1）。 */
  y?: number;
  /** 極小的預覽圖（data:），大圖還沒來先用它。 */
  tiny?: string;
  /** 這張圖是標誌：整個放進框裡不裁切，後面是這個底色；dark＝深色模式的底色（空白＝一樣）。 */
  logo?: { color: string; dark: string };
};
export type Who = { id: string; name: string; /** 上台當時的獎銜、傳統職業。 */ rank: string; title: string; role: "speaker" | "host" };

export type CourseCard = {
  id: string;
  /** course＝要上的課；list＝一整份教材。 */
  kind: "course" | "list";
  head: CourseHead;
  status: "draft" | "published" | "archived";
  /** 這一堂唯一的網址（/013/5、/u40/12、/course/88）。 */
  path: string;
  title: string;
  /** 封面圖；null＝用文字封面（顏色看 tint）。 */
  pic: Pic | null;
  /** 直式海報（報名用的 EDM）。 */
  edm: Pic | null;
  tint: string;
  /** 還沒歸到系列的是 null；中心辦的另外寫在 place。 */
  series: { id: string; name: string } | null;
  /** 沒有系列、中心辦的：「教育中心・○○中心」和那個中心的頁。 */
  place?: { name: string; path: string };
  brands: { id: string; name: string }[];
  cats: string[];
  hosts: { unit: string | null; name: string }[];
  /** 封面上寫的分享人。 */
  who: Who | null;
  starts: string | null;
  ends: string | null;
  location: string;
  online: boolean;
  /** 幾支可以學習的教材、總共幾分鐘。 */
  lessons: number;
  minutes: number;
  /** 原價（只拿來顯示；手機 App 裡一律 null）；0＝沒有原價。 */
  price: number | null;
  priceTba: boolean;
  /** 要報名通過才打得開／報名後還要審核。 */
  needsEnroll: boolean;
  needsReview: boolean;
  inviteOnly: boolean;
  /** 有開邀請碼：報名按鈕旁邊多一顆「輸入邀請碼」。 */
  codeOn?: boolean;
  scope: ViewScope;
  /** 獎銜限制；null＝不限。 */
  rank: { code: string; name: string } | null;
  presidentOk: boolean;
  /** 我的報名：null 沒報名／pending 審核中／ok 可以上課。 */
  mine: "pending" | "ok" | null;
  /** 我能不能打開；鎖住時 text 是給人看的原因。 */
  gate: GateResult;
  createdAt: string;
  updatedAt: string;
};

export type LessonFile = { id: string; name: string; kind: "file" | "link"; type: string; size: number; url?: string; /** 第一頁、照片的縮圖（打得開的人才有）。 */ pic?: string; /** 他不能在網站上打開：原因（可以打開的沒有這一欄；連結也不給網址）。 */ look?: DownloadGate; /** 他不能下載：原因（可以下載的沒有這一欄；打開來看不受影響）。 */ save?: DownloadGate };
export type LessonRow = {
  id: string;
  /** 播放編號：讚、留言、進度都記在它上面。 */
  play: string;
  /** 分享網址用的編號。 */
  no: number | null;
  title: string;
  course: { id: string; title: string; path: string };
  block: { id: string; title: string } | null;
  on: string | null;
  people: Who[];
  pic: Pic | null;
  /** 影音的種類；null＝只有檔案或連結。 */
  media: "youtube" | "mux" | "gj" | "audio" | "clip" | null;
  /** 這一段多長（秒）；0＝不知道。 */
  seconds: number;
  marks: { lead: boolean; topic: boolean; summary: boolean; full: boolean; short: boolean };
  /** url＝連結的網址，打得開的人才有；上傳的檔案要另外問伺服器拿（POST /materials/:id/open）。 */
  files: LessonFile[];
  gate: GateResult;
};
