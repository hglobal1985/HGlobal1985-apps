/** 前後端共用的資料格式：統計分析、關鍵字管理、我的書櫃（杜杜龍 2026-11-27 從 contract.ts 依功能拆出；contract.ts 會全部轉出，舊的 import 不用改）。 */
import type { AttachmentType } from "./media-misc.ts";

// ---------- 統計分析（Mux）----------
export type StatBlock = {
  id: string;
  title: string;
  /** core＝最常用、more＝次要、advanced＝進階（排在最後）。 */
  level: "core" | "more" | "advanced";
  note?: string;
  /** 讀不到時的原因（其他區塊不受影響）。 */
  error?: string;
  stats?: { label: string; value: string; sub?: string }[];
  bars?: { label: string; value: number; max: number; text: string }[];
  head?: string[];
  rows?: string[][];
};
export type MuxStats = { generatedAt: string; freeMinutes: number; blocks: StatBlock[] };

// ---------- 關鍵字管理（超級管理員）----------
export type KeywordKind = "category" | "series" | "location";
export type KeywordItem = { value: string; count: number; preset: boolean; edmUrl?: string | null };
export type KeywordLists = Record<KeywordKind, KeywordItem[]>;
export const KEYWORD_INFO: Record<KeywordKind, { title: string; hint: string }> = {
  category: { title: "分類", hint: "課程的分類，例如：達標班、會議" },
  series: { title: "系列", hint: "同系列的課，全部課程清單只顯示最近的一場" },
  location: { title: "場地", hint: "課程的上課地點" },
};

// ---------- 我的書櫃（杜杜龍 2026-11-17） ----------
export type LibraryItemType = "shelf" | "book";
/** 書櫃裡的一格：shelf＝書架（分類標題，可收合）、book＝一本書（影片、簡報、PDF、連結）。locked＝這本書有密碼且尚未解鎖（沒有 url）。 */
export type LibraryItem = {
  id: string;
  kind: LibraryItemType;
  title: string;
  url: string | null;
  type: AttachmentType | null;
  eventDate: string | null;
  start: number | null;
  end: number | null;
  locked: boolean;
  /** 只有擁有者看得到：這本書有沒有設密碼、幾時失效。 */
  pwSet?: boolean;
  pwExpiresAt?: string | null;
  pwExpired?: boolean;
};
/** 集滿這麼多枚徽章就自動解鎖書櫃鑰匙（杜杜龍 2026-11-17）。 */
export const LIBRARY_KEY_BADGES = 100;
export type LibraryMine = { keys?: { have: number; need: number; blocked?: string }; library: null | { number: string; title: string; ownerName: string; views: number; pwSet: boolean; pwExpiresAt: string | null; pwExpired: boolean }; items: LibraryItem[] };
/** 公開檢視：locked＝整座書櫃要先輸入密碼（items 是空的）；owner＝正在看自己的書櫃。 */
export type LibraryView = { number: string; title: string; ownerName: string; locked: boolean; lockExpired: boolean; owner: boolean; items: LibraryItem[] };
export type LibraryUnlock = { token: string; until: number };

/**
 * 我的清單封面的漸層底色（杜杜龍 2026-11-22：會員不能上傳封面圖，只能選管理員的底圖或下面這些漸層）。
 * 10 種不同風格、白色粗體字疊上去都清楚；`hex`（起始色）是儲存用的代號（沿用舊的單色代號），`to` 是漸層終點色，由左上往右下 135 度。
 * 第一個是網站深綠（預設）。要增減或調色只改這一張表（前後端共用）。
 */
export const LIST_COVER_COLORS: { hex: string; to: string; name: string }[] = [
  { hex: "#0C603C", to: "#3FA66B", name: "森林綠" },
  { hex: "#1F4E79", to: "#4A90C2", name: "深海藍" },
  { hex: "#8E2A3A", to: "#D4586A", name: "酒紅" },
  { hex: "#B7791F", to: "#E0A62E", name: "琥珀金" },
  { hex: "#6B4FA0", to: "#B08CE0", name: "薰衣草紫" },
  { hex: "#6B4A2F", to: "#B5835A", name: "咖啡棕" },
  { hex: "#D4623A", to: "#F28C4E", name: "珊瑚橘" },
  { hex: "#2B2B2E", to: "#6B6F78", name: "墨黑" },
  { hex: "#C2517A", to: "#E57AA0", name: "玫瑰粉" },
  { hex: "#137C83", to: "#3FB5AE", name: "湖水青" },
];

/** 網站暫時無法服務（部署更新、系統錯誤、會員中心連不上、維護中…）時，全站統一顯示的白話提示：「網站正在升級中，請3分鐘後再試」（杜杜龍 2026-12-07 定稿）。
 *  唯一一份文字在 packages/server-shared/src/upgrading.ts（繳作業系統也用同一份），這裡只是轉出給後端與 App。 */
export { UPGRADING_MSG, UPGRADING_TITLE, UPGRADING_HINT, OFFLINE_MSG, isUpgradingMessage, networkFailMessage } from "../../../../packages/server-shared/src/upgrading.ts";

/** 夫妻名單（中央，串接指令 2026-12-11.2，三、21；管理頁「夫妻管理」）。display＝實際顯示的文字（有簡稱用簡稱，否則「排前面&排後面」）。 */
/** short＝這個人在夫妻裡的顯示名稱（null＝用名字；2026-12-11.5）；rank／rankLabel＝各自維持獎銜時這個人的獎銜（2026-12-11.6）。 */
export type CouplePerson = { name: string; memberId: string | null; /** 連到中央「非會員人名簿」的哪一個人（2026-12-11.7；已註冊會員或沒連到＝null）。 */ personId: string | null; short: string | null; rank: string | null; rankLabel: string | null };
export type Couple = { id: string; a: CouplePerson; b: CouplePerson; first: "a" | "b"; shortName: string | null; display: string; source: "member_number" | "manual"; updatedAt: string | null; /** 夫妻共同的獎銜（中央回傳）。 */ rank: string | null; rankLabel: string | null; /** shared＝夫妻共用獎銜；separate＝各自維持（2026-12-11.6）。 */ rankMode: "shared" | "separate"; /** 要顯示的文字：共用＝display；各自維持＝名字後面括弧獎銜（中央組好，App 不自己組）。 */ label: string };
/** 新增夫妻或連結會員時兩人獎銜不同（中央 409 award_mismatch）：讓超級管理員選一個再帶 award 重送。 */
export type CoupleAwardMismatch = { members: { memberId: string; rank: string | null; rankLabel: string }[]; coupleRank: string | null; coupleRankLabel: string | null };
/** 夫妻名字關聯詞的一列（中央 GET /v1/eligibility/assist/couples/people，串接指令 2026-12-11.4）：member＝已註冊會員；guest＝未註冊（夫妻名單上的或各 App 的上台者）。couple 有值＝已經在某對夫妻裡（顯示文字）。 */
export type CouplePeopleItem = { name: string; memberId: string | null; /** 人名簿上的人（source_label「人名簿」，2026-12-11.7）：選了就帶 person_id（不和 member_id 一起送）。 */ personId: string | null; kind: "member" | "guest"; source: string; sourceLabel: string; rankLabel: string; center: string; avatarUrl: string | null; note: string; couple: string | null };
export type CoupleSaveResult = { ok: true; couple: Couple | null } | { ok: false; awardMismatch: CoupleAwardMismatch };
/** 夫妻自動配對建議（杜杜龍 2026-12-13）：只掃 /Award 系列的上台者名單，相鄰兩位列入可能配對。 */
export type CoupleSuggestionSide = { name: string; memberId: string | null; personId: string | null };
export type CoupleSuggestion = { key: string; a: CoupleSuggestionSide; b: CoupleSuggestionSide; /** 幾則教材相鄰出現。 */ lessons: number; courseId: string; courseTitle: string; lessonTitle: string };
export type CoupleSuggestionsPage = { series: string; items: CoupleSuggestion[]; rejected: { key: string; a: string; b: string; at: string; /** 還沒綁定成夫妻的人（落單的；畫面只顯示他們）。 */ singles: string[] }[]; /** 標成「單身」的人（不再列入配對；只有超級管理員看得到、不寫入中央）。 */ singleList: { key: string; name: string; at: string }[] };
export type CouplesPage = { items: Couple[]; next: string | null; /** 獎銜下拉的選項（中央 field-definitions 的 rank.options）。 */ rankOptions: { value: string; label: string }[] };

/** YouTube 同步清單的自動同步週期（杜杜龍 2026-12-11）：每張清單自己選；天數＝距離上次同步幾天後自動再同步。 */
export const SYNC_DAY_OPTIONS = [
  { days: 1, label: "每天" },
  { days: 3, label: "每 3 天" },
  { days: 7, label: "每週" },
  { days: 14, label: "每 2 週" },
  { days: 30, label: "每月" },
] as const;
/** 不在選項裡的一律當成每週。 */
export const asSyncDays = (v: unknown): number => (SYNC_DAY_OPTIONS.some((o) => o.days === v) ? (v as number) : 7);
export const syncDaysLabel = (days: number): string => SYNC_DAY_OPTIONS.find((o) => o.days === days)?.label ?? `每 ${days} 天`;

/** 報名人數統計（杜杜龍 2026-12-13，取代報名與營收報表；GET /admin/reg-stats）。只有人數、沒有金額。 */
export type RegStats = {
  totals: { orders: number; members: number; opened: number; pending: number; rejected: number; reviewed: number };
  /** 最近 12 個月（台灣時間），每月報名數與其中已開通數。 */
  months: { month: string; n: number; opened: number }[];
  status: { label: string; n: number }[];
  /** 報名方式：免費自動通過、原價要審核、邀請碼、指定邀請制申請。 */
  kinds: { label: string; n: number }[];
  centers: { label: string; n: number; members: number }[];
  courses: { id: string; title: string; series: string; n: number; opened: number; pending: number }[];
  series: { label: string; n: number }[];
  /** 0＝星期日。 */
  weekdays: { day: number; n: number }[];
  hours: { hour: number; n: number }[];
};

/** 審核人員規則（杜杜龍 2026-12-13，GET/POST /admin/reviewer-rules）。 */
export type ReviewerRuleKind = "center" | "after_meeting_group" | "upline_platinum" | "upline_diamond";
export type ReviewerRules = { kinds: { kind: ReviewerRuleKind; label: string }[]; groups: { kind: ReviewerRuleKind; value: string; reviewers: { sub: string; name: string }[] }[] };

/** 名字不同寫法的合併建議（杜杜龍 2026-12-13 選 C）：keep＝建議保留的（人數多的），drop＝要併進去的。 */
export type NameMergeSide = { name: string; count: number; aliases: string[] };
export type NameMergeSuggestion = { key: string; keep: NameMergeSide; drop: NameMergeSide };
export type NameMergePage = { items: NameMergeSuggestion[]; rejected: { key: string; a: string; b: string; at: string }[] };
