/** 管理中心的每一頁：在哪個房間、誰可以用。前台的選單、搜尋和伺服器的權限都讀這一份。 */
import type { RoleCode } from "../member.ts";

export const ROOMS = [
  { key: "today", label: "今天", hint: "要你決定的都在這" },
  { key: "content", label: "內容", hint: "課程、影片、檔案、相簿、標籤、逐字稿、封面、匯入" },
  { key: "people", label: "人", hint: "會員、三種身分看得到什麼、上台的人、夫妻、職務、每個人的空間" },
  { key: "places", label: "中心與活動", hint: "中心、課表、停車場、報名統計" },
  { key: "talk", label: "溝通", hint: "廣播、通知、LINE、分享文字" },
  { key: "look", label: "前台長相", hint: "首頁順序、開場短影音、三件小事、成就、佈景、音樂" },
  { key: "data", label: "數據", hint: "使用情形、短影音成效、空間" },
  { key: "system", label: "系統", hint: "每一款 App、花費、AI、備份、預覽版" },
] as const;
export type Room = (typeof ROOMS)[number]["key"];

export const SUPER: readonly RoleCode[] = ["super_admin"];
export const HQ: readonly RoleCode[] = ["super_admin", "secretary"];
export const REVIEWERS: readonly RoleCode[] = ["super_admin", "secretary", "reviewer", "president"];
export const CENTER_STAFF: readonly RoleCode[] = ["super_admin", "secretary", "reviewer", "president", "course", "sound", "ticket", "activity"];

export type AdminPage = {
  /** 代碼：伺服器的網址權限寫 `page:代碼`。 */
  code: string;
  room: Room;
  title: string;
  /** 前台網址。 */
  path: string;
  /** 哪些職務可以用（固定，不再有「功能權限」分配）。 */
  roles: readonly RoleCode[];
  /** 搜尋用的其他說法。 */
  words?: string;
  /** 一句話說明（選單的小字、右上角「？」）。 */
  hint?: string;
  /** 圖示名稱（packages/kit 的 Icon，例 "ph-tag"）；沒給就用那個房間的。 */
  icon?: string;
  /** 舊網站的後台網址（例 "/admin/usage"，可以寫 "/admin/orders/:id"）：會自動轉到這一頁，上線前也用它核對有沒有漏掉。 */
  old?: readonly string[];
};
