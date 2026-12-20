/** 前後端共用的資料格式：報名繳費方式、職務名稱、中央審核（杜杜龍 2026-11-27 從 contract.ts 依功能拆出；contract.ts 會全部轉出，舊的 import 不用改）。 */

export const PAYMENT_METHODS = [
  { key: "cash", label: "現金" },
  { key: "linepay", label: "LINE Pay" },
  { key: "transfer", label: "網銀轉帳" },
  { key: "friend", label: "託朋友代付" },
] as const;
export type PaymentMethodKey = (typeof PAYMENT_METHODS)[number]["key"];
/** amountTwd＝學員回報的金額（2026-12-06 起；之前的回報沒有）。 */
export type PaymentReport = { id: string; method: PaymentMethodKey; last5: string | null; friendName: string | null; paidAt: string | null; createdAt: string; amountTwd: number | null };

/**
 * 窗口確認收款時選的「收款方式」（杜杜龍 2026-12-06 第 5 題 C：學員沒回報繳費就開通時，一定要填實收金額與收款方式）。
 * online 沿用資料庫既有的值，畫面上叫「LINE Pay」（不串第三方金流，線上收款只有 LINE Pay）。
 */
export const CONFIRM_METHODS = [
  { key: "cash", label: "現金" },
  { key: "transfer", label: "轉帳" },
  { key: "online", label: "LINE Pay" },
] as const;
export type ConfirmMethod = (typeof CONFIRM_METHODS)[number]["key"];
/** 學員回報的方式 → 窗口確認時預設的收款方式（託朋友代付預設現金，窗口可改）。 */
export const REPORT_TO_CONFIRM: Record<PaymentMethodKey, ConfirmMethod> = { cash: "cash", transfer: "transfer", linepay: "online", friend: "cash" };

/** 繳費方式（杜杜龍 2026-12-06 第 3、4 題）：設在審核群組，每個中心可各設一份；centerKey＝''＝全部中心共用。 */
export type PayInfo = { bank: string; account: string; holder: string; note: string };
export type GroupPayInfo = PayInfo & { centerKey: string; centerLabel: string };

/** 對帳（杜杜龍 2026-12-06 第 4 題 B：各中心窗口各自收款，要依收款人小計）。 */
export type ReconcileRow = {
  id: string;
  memberName: string;
  legalName: string | null;
  centerLabel: string;
  title: string;
  totalTwd: number;
  paidTwd: number;
  payMethod: string;
  collector: string;
  paidAt: string | null;
  reconciledAt: string | null;
  /** 學員最後一次回報（方式、後五碼、金額…），沒有回報就是空字串。 */
  report: string;
};
export type ReconcileSum = { key: string; count: number; amount: number; open: number; openAmount: number };
export type ReconcileReport = { rows: ReconcileRow[]; byCollector: ReconcileSum[]; byMethod: ReconcileSum[]; total: ReconcileSum; truncated: boolean };

export type Duty = "register" | "collect" | "review";
export const DUTY_LABELS: Record<Duty, string> = { register: "報名窗口", collect: "收費窗口", review: "審核員" };
export type ReviewGroup = {
  id: string;
  name: string;
  /** null＝總部群組（只有秘書與超級管理員可管理）。 */
  ownerCenter: string | null;
  courses: { id: string; title: string }[];
  members: { centerKey: string; centerLabel: string; memberSub: string; memberName: string; duty: Duty }[];
  /** 繳費方式（每個中心一份；centerKey＝''＝全部中心共用）。 */
  pay: GroupPayInfo[];
  canManage: boolean;
};

/** 舊的通知分類：只剩繳作業系統橋接（bridge-notices）用來挑選要顯示哪幾類；通知頁改用 contract/notices.ts 的 NoticeType／NoticeGroup。 */
export type NoticeCategory = "review" | "subscribe" | "comment" | "achievement" | "other";
/** 通知頁「繳作業」分頁（向寰宇繳作業系統即時讀取，不存副本）。available＝false：沒設定或暫時讀不到。link 是繳作業系統內的路徑，前往時接在 origin 後面。 */
export type HomeworkNotices = { available: boolean; origin: string; notices: { id: string; title: string; body: string; link: string; read: boolean; createdAt: string }[] };

/** 中央的一筆「獎銜、中心」新申請（只即時顯示，不保存）。 */
export type CentralReview = { id: string; /** 申請人（只在審核者本人開啟時即時讀取，不保存）。 */ member_id?: string; display_name: string | null; /** 申請人本名與上手（中央即時提供，不保存；讀不到就沒有）。 */ legal_name?: string | null; upline_platinum?: string | null; upline_diamond?: string | null; field_key: string; field_label: string; /** 夫妻獎銜同步（2026-12-11.3）：有值＝通過後夫妻二人同步生效。 */ award_synced_with?: string | null; center: string | null; current_value: unknown; requested_value: unknown; created_at: string };
/** available＝false：這位會員沒有審核權限、或中央暫時不可用（畫面直接不顯示審核區）。 */
/** App 內指派職務（杜杜龍 2026-11-21，中央串接指令 2026-11-21.1）：職務選項一律用中央回傳的 assignable_roles，不寫死。 */
export type CoverMediaKind = "center" | "series" | "course";
/** 儲存區（杜杜龍 2026-11-23）：cover＝封面編輯上傳的封面輪播照片；edm＝中心「EDM」分頁的照片。兩邊各自獨立，張數不設上限（杜杜龍 2026-11-25）；系列、課程只有 cover。 */
export type CoverScope = "cover" | "edm";
/** 「相簿」專區（杜杜龍 2026-11-25）：自動彙整全站所有用到相簿上傳功能的照片，依來源分成「資料夾」。 */
export type AlbumFolder = { /** 唯一識別：來源類型＋鍵值（＋儲存區）。 */ id: string; /** center＝中心；series＝系列；course＝課程封面；block＝課程區塊相簿（點開前往該課程的相簿分頁）；person＝人物封面照（一位分享者一個資料夾，只能看）；schedule＝中心每月課表（一個中心一個資料夾，只能看，杜杜龍 2026-12-09）。 */ kind: "center" | "series" | "course" | "block" | "person" | "schedule" | "album" | /** Line儲存櫃裡某位會員的資料夾（key＝會員編號；內容用 /locker/view 讀，杜杜龍 2026-12-11）。 */ "locker"; /** center／series／course 用 /cover-media 讀；block 用課程編號＋區塊編號前往課程頁。 */ key: string; scope?: CoverScope; title: string; subtitle?: string; count: number; thumb: string | null; /** 資料夾預覽用的前 4 張縮圖。 */ thumbs: string[]; courseId?: string; /** 沒有權限進入（鎖定的課程、區塊相簿）：禁止進入，點了只顯示原因。 */ locked: boolean; lockReason?: string; /** 所屬大類別代碼（edm／cover／series／course／block／treasure）。 */ groupId: string; /** 看的人可不可以在這個資料夾上傳照片（伺服器上傳時仍會再檢查）。 */ canEdit: boolean; /** 看的人可不可以在這裡「新增相簿」（杜杜龍 2026-12-09：超級管理員；中心資料夾＝該中心有中心相片權限的人）。 */ canAddAlbum?: boolean; /** 自建相簿（kind album）放在哪裡：''＝相簿首頁、group:類別代碼、或上層資料夾的 id。 */ parent?: string; /** 網址路徑（/album/ 後面的部分；繼承上一層，杜杜龍 2026-12-11）。 */ path?: string; /** 預設的網址名稱（沒給＝用 title；會員的儲存櫃用 lockers.slug）。 */ urlName?: string; /** 只有超級管理員看得到（人物封面照的「非寰宇」，杜杜龍 2026-12-15）：卡片上顯示鎖頭「超級管理員專屬」。 */ superOnly?: boolean; /** 不列在相簿裡（Line儲存櫃，杜杜龍 2026-12-20「隱藏相簿裡面的 Line儲存櫃」）：首頁、類別、搜尋都不顯示；網址直接打開仍可用（儲存櫃頁靠它）。 */ hidden?: boolean };
