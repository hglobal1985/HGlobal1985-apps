/** 前後端共用的資料格式：會員身分、課程、專區、誰能瀏覽、課程頁、系列套用（杜杜龍 2026-11-27 從 contract.ts 依功能拆出；contract.ts 會全部轉出，舊的 import 不用改）。 */
import type { PayInfo, PaymentReport } from "./orders-central.ts";
import type { Attachment, AttachmentType, BrandCover, CoverMediaItem, ProfileForm } from "./media-misc.ts";

/**
 * API 契約（/api/v2）。App 端以 `import type` 取用，兩邊共用同一份型別。
 * 這個檔案只能放型別與常數，不能引用 Worker 專用的東西。
 */
export type Role = "student" | "admin";
export type ClientPlatform = "web" | "ios" | "android";

export type Rank = { code: string; name: string; order: number };

export type Member = {
  sub: string;
  name: string;
  /** 只有模擬會員有示範獎銜；中央會員的獎銜屬 Amway 資料，App 不取得（null）。 */
  rank: Rank | null;
  role: Role;
  demo: boolean;
  /** 「檢視身份」模式：超級管理員正在用這位會員的身份看畫面（只能看、不能改）。 */
  viewAs?: boolean;
  /** 不是寰宇夥伴（超級管理員除外）：只能使用「非寰宇可瀏覽內容」（杜杜龍 2026-12-16）。 */
  nonHglobal?: boolean;
  /** 檢視身份時被檢視者的全部職稱（「、」隔開，杜杜龍 2026-12-15）；本人登入時前端另外讀 /me/central-profile，這一欄不用。 */
  jobTitle?: string | null;
  /** 會員中心的頭像網址（公開；沒有頭像或模擬會員為 null）。 */
  avatarUrl?: string | null;
  /** 對外獎銜（取自會員中心；獎銜為「無」顯示「安麗寶寶」）。只放記憶體，不存資料庫。 */
  rankLabel?: string | null;
  /** 獎銜徽章圖網址（沒有徽章的獎銜為 null）。取自會員中心（完整網址）；只放記憶體，不存資料庫。 */
  rankBadge?: string | null;
  /** 徽章圖的寬高與圖案範圍（畫布 width×height 內的上下緣，供閃光特效定位）；ref＝同一獎章版本最高那張圖的高度（顯示高度＝92×height÷ref）。沒有徽章為 null。 */
  rankBadgeArt?: RankBadgeArt | null;
  /** 本名（中央 legal_name，只給本人、只放記憶體不存資料庫；個人資訊卡顯示用，杜杜龍 2026-12-09）。沒填為 null。 */
  legalName?: string | null;
  /** 會員中心資料還有哪些空白（例如「Email」「Amway 會員資料」）；空陣列表示完整。 */
  profileMissing?: string[];
  /** 選過身份三選一了沒（杜杜龍 2026-12-14：所有會員都要重選一次；false＝打開面板先選身份）。 */
  identityConfirmed?: boolean;
  /** 資料不完整時一併帶回的「完善資料」視窗內容（即時取自會員中心，不保存）。 */
  profileForm?: ProfileForm;
  /** 職務名稱（中央職務＋本 App 的窗口身分），顯示用。 */
  titles: string[];
  /** 是否有任何報名審核權限。 */
  reviewer: boolean;
  /** 已核准的中心名稱（沒有則 null）。 */
  center: string | null;
  /** 頭像資訊卡第二行用（杜杜龍 2026-12-07，只給本人、只放記憶體不存資料庫）：會員編號（第一組、不含國碼；非 Amway 會員或還沒填為空）。 */
  memberNo?: string | null;
  /** 加入日期 "YYYY-MM-DD"（中央 join_date；用來算年資「xx年」）；沒填為空。 */
  joinDate?: string | null;
  /** 系統（中央 education_system；資訊卡第二行「系統＋中心」，杜杜龍 2026-12-11，只給本人、只放記憶體）。 */
  system?: string | null;
  /** 是否已在行動大學成功換過一次大頭照（換過後頭像右下角的相機小圖示不再出現，功能照常）。 */
  avatarChanged?: boolean;
  /** 可以使用「統計分析」頁（超級管理員、總部秘書，或被超級管理員指定的職務）。 */
  canViewStats?: boolean;
  /** 課程管理權限（總部、該中心的會長與音控、小編）。沒有任何課程權限為 undefined。 */
  courseRights?: CourseRights;
  /** 功能權限模組（contract/perm.ts）：超級管理員分配給這個人的設定頁權限；沒有任何設定、或本人是超級管理員為 undefined。 */
  perm?: import("./perm.ts").MemberPerm;
};

/** 登入者的課程管理權限摘要（前端用來決定要不要顯示「＋新增」「編輯」「小編管理」等入口；後端每個請求仍會再檢查）。 */
export type CourseRights = {
  /** 總部（超級管理員、總部秘書）：所有中心。 */
  all: boolean;
  /** 可以新增課程。 */
  create: boolean;
  /** 可以管理小編（總部、會長、音控）。 */
  manageEditors: boolean;
  /** 所屬中心（總部可能為 null）。 */
  center: string | null;
  /** 小編身分（不是小編為 null）。 */
  editor: { create: boolean; editOthers: boolean; deleteOthers: boolean } | null;
};

/** 這位管理者對某門課能做什麼（只有管理者拿得到）。 */
export type CourseCan = {
  /** 修改內容、章節、上架／下架。 */
  edit: boolean;
  /** 刪除（沒人報名）或下架封存（有人報名）。 */
  remove: boolean;
  /** 把「下架封存」的課程還原。 */
  restore: boolean;
};

/** 小編（各中心自己的編輯人員，只存在行動大學）。 */
export type CourseEditor = {
  memberId: string;
  name: string;
  center: string;
  canCreate: boolean;
  canEditOthers: boolean;
  canDeleteOthers: boolean;
  createdAt: string;
};
/** 指派小編時從會員中心取得的同中心會員（不保存）。 */
export type EditorCandidate = { memberId: string; name: string; avatarUrl: string | null; signedIn: boolean; already: boolean };

/** 中心 EDM（全部課程頁選了中心才顯示）。 */
/** 中心 EDM：edmUrl 整張海報；coverUrl 裁切後的 16:9 封面（中心卡縮圖）；coverRect／edmViewY＝裁切框與預設停留位置（同步）。 */
export type CenterArt = { centerKey: string; center: string; edmUrl: string; coverUrl: string | null; coverRect: { x: number; y: number; w: number } | null; edmViewY: number };

/** 系列頁上方的照片（與中心的 CenterArt 同一套：EDM＋16:9 封面＋裁切框＋預設停留位置）。 */
export type SeriesArt = { series: string; edmUrl: string; coverUrl: string | null; coverRect: { x: number; y: number; w: number } | null; edmViewY: number };

/** 沒有系列的課程卡一律放進這個系列：只有超級管理員看得到（杜杜龍 2026-11-19）。清單卡沒有系列照舊直接在第一層。 */
export const UNCATEGORIZED = "未分類";
/** 系列的設定（標題只改顯示，不動識別名稱 series）。 */
/** 課程清單類型（杜杜龍 2026-12-07）：shorts 短片類、mixed 混合類（預設）、theme 主題類。 */
export type ListType = "mixed" | "shorts" | "theme";
export type SeriesSetting = { series: string; title: string; showInAll: boolean; /** 上拉選單的標題（杜杜龍 2026-12-09 和子課程網址共用命名規則）：number＝依序數字（第N梯）、year＝活動年份、month＝活動年月、date＝活動年月日（預設）、name＝教材名稱。 */ sheetTitle: "number" | "year" | "month" | "date" | "name"; /** 梯次排序：desc＝由上至下遞減（最新在上，預設）、asc＝遞增。 */ sheetOrder: "desc" | "asc" | /** 手動排序（杜杜龍 2026-12-11：依 seriesOrder，系列頁編輯模式用 ▲▼ 排）。 */ "manual"; /** 上拉選單的名稱要移除的文字（多個用「、」分開；空白＝不移除）。 */ sheetStrip: string; /** 子課程頁網址最末端：number＝依序數字（預設）、year＝活動年份、month＝活動年月（202611）、day＝活動年月日（20261115）（杜杜龍 2026-12-07／12-08）。 */ childUrl: "number" | "year" | "month" | "day"; /** 系列的指導單位（空字串＝沒設定；有設定時同系列所有課程強制一致，杜杜龍 2026-12-07）。 */ guidanceUnit: string; /** 系列的主辦單位（「、」分隔；空字串＝沒設定，教材卡各自設定；杜杜龍 2026-12-08）。 */ hostUnit: string; };

export type EnrollmentState = "opened" | "pending" | null;

/**
 * 固定格式的文字封面（杜杜龍 2026-11-19）：名稱以這些字開頭的課程，封面一律只有文字＋咖啡色系底，且固定「名稱（換行）X年X月」兩行，
 * 不用 YouTube 縮圖當封面（後端 courseArt）。例：「銅章會議2026年10月」→ ["銅章會議", "2026年10月"]。要新增別的固定格式封面只改這張表。
 */
export const TEXT_COVER_PREFIXES = ["銅章會議"] as const;
export function textCoverLines(title: string | null | undefined): string[] | null {
  const t = (title ?? "").trim();
  const head = TEXT_COVER_PREFIXES.find((p) => t.startsWith(p));
  if (!head) return null;
  const rest = t.slice(head.length).trim();
  return rest ? [head, rest] : [head];
}

/** 誰可以瀏覽：所有人含訪客／所有會員／寰宇夥伴／中心會員。 */
/** 寰宇大學「所有系列」檢視的三個專區（杜杜龍 2026-11-18）。空字串＝沒指定：課程放 hglobal、清單放 amway_material。 */
export type Zone = "hglobal" | "amway_material" | "amway_brand";
export const ZONES: { id: Zone; label: string }[] = [
  { id: "hglobal", label: "寰宇課程" },
  { id: "amway_material", label: "安麗官方資源" },
  { id: "amway_brand", label: "安麗品牌館" },
];
export const zoneOf = (raw: string | null | undefined, isList: boolean): Zone => (ZONES.some((z) => z.id === raw) ? (raw as Zone) : isList ? "amway_material" : "hglobal");

export type ViewScope = "all" | "members" | "hglobal" | "center" | "link_login" | "link_guest";
export const VIEW_SCOPES: ViewScope[] = ["all", "members", "hglobal", "center", "link_login", "link_guest"];
export const VIEW_SCOPE_LABEL: Record<ViewScope, string> = { all: "所有人含訪客", members: "所有會員", hglobal: "寰宇夥伴", center: "中心會員", link_login: "私密連結（需登入）", link_guest: "私密連結（訪客可）" };

export type CourseSummary = {
  id: string;
  title: string;
  subtitle: string;
  /** 主講人（唯讀）：第一個有填主講人的教材的主講人、職稱、獎銜名稱；沒有就是空字串。
   *  課程卡自己的「主講人、獎銜、職稱」欄位已刪除（杜杜龍 2026-12-07：一律在教材編輯逐一個別設定）。 */
  speaker: string;
  speakerTitle: string;
  speakerRankName: string;
  /** 套裝課程（杜杜龍 2026-11-19）：只是分類篩選用途，不改變版面與功能；日期區間 7 天以上時編輯畫面會自動勾選。 */
  isPackage: boolean;
  category: string;
  /** iOS/Android 請求時一律為 null（商店規範：App 內不顯示價格）。 */
  priceTwd: number | null;
  free: boolean;
  minRank: Rank;
  theme: string;
  status: "draft" | "published" | "archived";
  lessonCount: number;
  /** 有上傳教材：任何一堂（章節或其他教材）設了影音來源，或有附件。「寰宇教育中心」清單的排序只算這樣的課程。 */
  hasMaterial: boolean;
  /** 品牌（杜杜龍 2026-11-18，獨立於分類）：brand_logos 的 id 與名稱。 */
  /** 第一個品牌（封面 logo 用）；完整的複選清單在 brandIds／brandNames（杜杜龍 2026-12-07 品牌改可複選）。 */
  brandId: string | null;
  brandName: string | null;
  brandIds: string[];
  brandNames: string[];
  /** 所屬專區（杜杜龍 2026-11-18）。 */
  zone: Zone;
  /** 選了品牌、且沒有手動上傳封面時才有：logo 圖、底色、底圖。 */
  brand: BrandCover | null;
  /** 清單類別：勾了「顯示在上拉選單」的區塊（杜杜龍 2026-11-18）；課程類別永遠是空陣列。 */
  blocks: { id: string; title: string; coverUrl: string | null; brand: BrandCover | null; count: number; categories: string; brandId: string | null; brandIds: string[] }[];
  /** 系列內的手動順序（0＝還沒排過；沒排過的新卡自動排最前面）。 */
  seriesOrder: number;
  /** 在系列頁隱藏（杜杜龍 2026-11-19）：只是不在系列頁顯示，仍可用網址、搜尋、單元找到。 */
  seriesHidden: boolean;
  /** 素材（教材）數量：有影音來源或外部連結的項目數（清單卡的上拉選單標籤用）。 */
  materialCount: number;
  totalMinutes: number;
  eligible: boolean;
  /** 會員中心這次沒有回答、還不知道獎銜資格：這時 eligible 是 false，但畫面不可以說「獎銜不符」（串接指令 2026-12-23.1）。 */
  eligibleUnsure?: boolean;
  /** 會長不受獎銜限制也可報名。 */
  allowPresident: boolean;
  /** 指定邀請制（杜杜龍 2026-11-20）：不看獎銜、一律人工審核；inviteHasCode＝有設邀請碼（輸入正確免審核）。邀請碼本身只給課程管理者（GET /admin/courses/:id/invite）。 */
  inviteOnly: boolean;
  inviteHasCode: boolean;
  /** 這位登入者能不能看這門課的報名名單（管理者、有審核權限的人；杜杜龍 2026-11-20）。 */
  canRoster: boolean;
  /** 名單種類（杜杜龍 2026-12-08）：enroll＝要報名的課程顯示「報名名單」；subscribe＝不需要報名的課程（清單卡、免費教材）改顯示「訂閱名單」。 */
  rosterKind: "enroll" | "subscribe";
  /** 指導單位、主辦單位（空字串表示未設定）。 */
  guidanceUnit: string;
  hostUnit: string;
  /** 活動日期（YYYY-MM-DD）；eventEnd 只有連續多天的活動才有（天數不設上限）。 */
  eventStart: string | null;
  eventEnd: string | null;
  /** 完全公開：未登入的訪客也能瀏覽介紹與章節、觀看（只限免費課程）。 */
  isPublic: boolean;
  /** 誰可以瀏覽（杜杜龍 2026-11-17）。 */
  viewScope: ViewScope;
  /** 這位會員審核中的報名編號（沒有為 null）；點「報名審核中」彈出上拉選單（課程原價、審核窗口人員；報名明細頁已永久移除，杜杜龍 2026-12-14）。 */
  pendingOrderId: string | null;
  /** 費用尚未公布：顯示「費用尚未公布」、暫不開放報名。 */
  priceTba: boolean;
  hideFromHome: boolean;
  /** 這門課「鑽石免費」（鑽石以上獎銜的會員報名免費）；diamondFreeNow＝對目前登入的這位會員已生效。 */
  /** 系列名稱（空字串＝不合併）：同系列的課，全部課程清單只顯示最近的一場。 */
  series: string;
  /** 系列專屬 EDM 網址（沒上傳為 null）。 */
  seriesEdmUrl: string | null;
  /** 系列封面（管理員裁切好的 16:9 版本，沒裁切為 null）；全部課程的系列小卡優先用它。 */
  seriesCoverUrl: string | null;
  /** 設定免費、而且這位會員符合資格：不用報名就能收看。 */
  watchFree: boolean;
  /** 非寰宇可用內容（杜杜龍 2026-12-16）：有值＝這個人不能播放／下載／放大看圖，值是原因（「請先註冊登入」／「本內容只限寰宇夥伴瀏覽」）。 */
  gateLines?: string[];
  /** 學員把這門免費課程從「學習中」隱藏了（再打開課程頁會恢復）。 */
  hiddenFromLearning: boolean;
  /** 播放過這門課超過 1%（或已有完成章節）：即使沒有報名紀錄也會列入「學習中」。 */
  started: boolean;
  /** 課程勾選「章節各自設定封面」：章節編輯時才會出現封面設定。 */
  chapterCovers: boolean;
  /** 課程開放「區塊新增照片」（杜杜龍 2026-11-24）：編輯模式每個區塊多一個「新增照片」，學員在區塊裡看照片格。 */
  blockPhotos: boolean;
  /** 中心課程：只在「寰宇教育中心」頁出現，不在「全部課程」出現。 */
  centerCourse: boolean;
  /** 課程清單類型是「短片類」（舊欄位相容；新程式看 listType）。 */
  isShorts: boolean;
  /** 課程清單類型（杜杜龍 2026-12-07）：只在教材卡「基本資料」設定（系列卡不再有這個設定）。 */
  listType: ListType;
  /** 清單卡（杜杜龍 2026-11-16）：只有「其他教材」，沒有章節、時間地點、費用、主講人；影片教材在 App 內播放並計入學習進度。 */
  isList: boolean;
  /** 課程唯一網址路徑（系列縮寫/編號 或 中心縮寫/編號）；沒有時為 null，用 /course/流水號。 */
  shortPath: string | null;
  /** 這一堂課唯一的網址（系列縮寫/編號 或 中心縮寫/編號）；網址列與章節分享連結用，才不會跳到系列頁或中心頁。 */
  pagePath?: string | null;
  /** 系列只有這一門課時，邀請／分享用的系列短網址（略過最末端）；否則 null。 */
  invitePath?: string | null;
  /** 課程流水號：沒有系列／中心網址的課程網址是 /course/流水號（全站從 1 起）。 */
  no?: number | null;
  /** 素材的第二層網址名稱（/系列縮寫/這個名稱）；沒設定為 null。 */
  matUrl: string | null;
  /** 課程建立時間（ISO）；「分類」選單的「新」標籤用。 */
  createdAt: string;
  /** 付費課程（原價大於 0；限時免費、早鳥、鑽石免費仍算）。學習中的課程卡用來顯示「付費課程」標籤（不寫金額）。 */
  paid: boolean;
  /** 最近一次學習（播放、完成章節）的時間（ISO）；從沒學習過是 null。「學習中」依這個由新到舊排序。 */
  lastLearnedAt: string | null;
  diamondFree: boolean;
  diamondFreeNow: boolean;
  /** 早鳥優惠（null＝沒有設定）：until 為截止日（含當天，台灣時間）；active＝現在還在優惠期間。priceTwd 在 App 為 null。 */
  earlyBird: { priceTwd: number | null; until: string; active: boolean } | null;
  /** 上課地點；locationNone 為 true 時公開卡片不顯示。 */
  location: string;
  locationNone: boolean;
  /** 教材列是否顯示活動日期（預設不顯示；設定頁「時間與地點」可打開）。 */
  showLessonDates: boolean;
  /** 上拉選單要移除的文字（例如課程名稱；多個用「、」分開；空白＝不移除）。 */
  sheetStrip: string;
  /** 線上課程：地點顯示為「線上課程」。 */
  isOnline: boolean;
  /** 目前是否在限時免費期間；originalPriceTwd 為原價（App 為 null）。 */
  freeNow: boolean;
  originalPriceTwd: number | null;
  freeUntil: string | null;
  enrollment: EnrollmentState;
  completedLessons: number;
  /** 學習進度百分比（0～100）：每堂都有長度就依長度算，否則依章節數算。 */
  progressPercent: number;
  /** 課程海報 EDM（直式）的公開網址；沒有上傳時為 null。 */
  edmUrl: string | null;
  /** 從 EDM 裁切出來的 16:9 橫式封面（課程清單縮圖）；沒有時畫面改用色塊。 */
  coverUrl: string | null;
  /** EDM 預設停留位置（原圖高度的比例 0～1）。 */
  edmViewY: number;
  /** 封面裁切框（占 EDM 圖寬高的比例，高由 16:9 算出）；課程介紹頁的預設停留位置＝它的上緣（永遠同步）。null＝未知（舊資料）。 */
  coverRect: { x: number; y: number; w: number } | null;
  /** 主辦中心（第一個非總部的主辦單位）與其正規化代碼；全部課程頁「中心」篩選用。沒有為空字串／null。 */
  hostCenter: string;
  hostCenterKey: string | null;
  /** 只有管理清單（/admin/courses）與管理者看課程頁時才有：這位管理者能做什麼。 */
  can?: CourseCan;
  /** 這張卡有「開新視窗下載」的檔案／連結教材（公開清單 /courses 才有；杜杜龍 2026-12-09「檔案的分類標籤要延遲一秒鐘才會顯示」：中心頁、系列頁一開始就知道要不要顯示「檔案」分頁）。 */
  hasFiles?: boolean;
};

/** ganjing＝乾淨世界（資料庫存成 mux＋乾淨世界的影片編號，見 contract/ganjing.ts 的 mediaKind）。 */
export type MediaType = "demo" | "youtube" | "mux" | "audio" | "ganjing";
export type Lesson = {
  id: string;
  /** 同一則教材裡的夫妻（杜杜龍 2026-12-13 B 款合成同一行）：在上台者名單（第 1 位＋其他上台者）裡的位置 [i, j]。 */
  couples?: [number, number][];
  /** 讚（杜杜龍 2026-12-23）：以這一筆教材計算，和短影音同一個數字（同一支影片放在好幾個地方也共用）；0 就沒有這一欄。liked＝我（會員）按過。 */
  likes?: number;
  liked?: boolean;
  position: number;
  /** 分享網址的永久編號（課程網址?數字；排序改變不會變，刪除後號碼不再使用；杜杜龍 2026-12-11）。 */
  shareNo?: number;
  /** 區塊標題才有：區塊分享網址的永久編號（課程網址?b=數字；排序改變不會變；杜杜龍 2026-12-12）。 */
  blockNo?: number;
  title: string;
  minutes: number;
  completed: boolean;
  kind: "video" | "audio";
  /** 這一堂的活動日期（YYYY-MM-DD；沒有設定為 null）。 */
  eventDate: string | null;
  /** 這一堂的分享者（沒有填為空字串）。 */
  sharer: string;
  /** 非會員上台者的真實姓名（預設基本資料）：前台顯示它，連結與編輯仍用 sharer（杜杜龍 2026-12-10）。 */
  sharerShown?: string;
  /** 分享者的獎銜（中央獎銜代碼）與顯示名稱、職稱。 */
  sharerRank: string;
  sharerRankName: string;
  /** 已綁定會員的分享者：教材沒手動填時，前台自動顯示的中央會員獎銜／頭銜（手動優先；只供顯示，不要存回教材）。 */
  autoRankName?: string;
  autoTitle?: string;
  sharerTitle: string;
  /** 第 1 位上台者是主持人（lessons.sharer_role＝host，杜杜龍 2026-12-21）。 */
  sharerHost?: boolean;
  /** 其他分享者（第 2～5 位；每位姓名、獎銜、職稱一組）。 */
  extraSharers?: { name: string; rank: string; rankName: string; title: string; /** 主持人。 */ host?: boolean; /** 真實姓名（同 sharerShown）。 */ shown?: string }[];
  /** 內容已準備好（已上傳影片／音檔或設定好來源）；false＝敬請期待。 */
  ready: boolean;
  /** 時間軸分段（秒）：同一支影片切成多堂時使用；null 表示從頭／播到結束。 */
  start: number | null;
  end: number | null;
  /** locked＝尚未報名（或不符資格），不能觀看。 */
  locked: boolean;
  /** 「完整版」（同一支影片被裁成多段時自動多出的整支播放區塊），不列入堂數與學習進度。 */
  full?: boolean;
  /** 教材勾了「完整版影片」（杜杜龍 2026-12-13）：只是標記（封面右下角小箱子），教材照常排序、照常算；和 full 不同。 */
  fullMark?: boolean;
  /** 一律是 true（杜杜龍 2026-12-11：章節與教材永久統一成「教材」，單元只剩教材與區塊標題）。欄位保留給舊版 App；新程式不要再用它區分規則。 */
  material?: boolean;
  /** 素材的「分類區域標題」（沒有內容，只是一個可收合的標題；杜杜龍 2026-11-17）。 */
  section?: boolean;
  /** 區塊（section）專用（杜杜龍 2026-11-18）：顯示在上一層上拉選單、分類（「、」分隔，可複選）、品牌（單選）、沒上傳封面時的品牌 logo 封面。 */
  inSheet?: boolean;
  /** 區塊名稱含換行時的原文（只用在封面文字與編輯面板；其他地方一律用單行的 title）。 */
  coverTitle?: string;
  /** 連結區塊（品牌資訊卡的「新品特惠培訓直播」）：內容與封面都來自另一份清單的區塊（杜杜龍 2026-11-18）。 */
  linkedCourseId?: string;
  linkedBlockId?: string;
  /** 區塊照片：放這個區塊照片的區塊編號（連結區塊＝來源區塊）；沒有這個欄位＝這門課沒開放區塊照片。 */
  /** 連結區塊的來源課程對你鎖住：教材與照片要蓋鎖頭遮罩；lockLines＝遮罩文字（原因）。 */
  blockLocked?: boolean;
  lockLines?: string[];
  /** 區塊照片張數（鎖住時 photos 是空的，張數仍照給）。 */
  photoCount?: number;
  photoKey?: string;
  /** 區塊照片清單（依排序）。 */
  photos?: CoverMediaItem[];
  /** 這個項目實際屬於哪份清單（連結區塊裡的項目才有）；編輯、排序都在原清單。 */
  courseId?: string;
  categories?: string;
  brandId?: string | null;
  brandName?: string | null;
  /** 區塊的品牌（可複選，依勾選順序；brandId＝第一個）。 */
  brandIds?: string[];
  brandNames?: string[];
  brand?: BrandCover | null;
  /** 章節自己的封面：橫式 16:9（清單縮圖）與直式；沒設定為 null（改用課程封面）。 */
  coverUrl?: string | null;
  /** true＝coverUrl 不是上傳的，是 YouTube 縮圖（杜杜龍 2026-11-25）；編輯畫面不可把它當成已上傳的封面。 */
  coverAuto?: boolean;
  /** true＝音檔自己沒有封面，自動帶出同一位分享者的人物照（播放器要當成自己的封面；編輯畫面仍視為未上傳）。 */
  sharerCover?: boolean;
  /** 這堂自己上傳的音檔封面（人物照每次隨機顯示時，coverUrl 是隨機挑到的那張；編輯畫面用這個顯示「這堂加入的照片」，杜杜龍 2026-12-07）。 */
  ownCoverUrl?: string;
  /** 這位分享者的人物照共幾張（每次隨機挑一張）。 */
  sharerPhotoCount?: number;
  /** 分享者大頭照（人物照或已綁定會員的頭像；杜杜龍 2026-12-09：播放清單左側的播放圖示換成它）。沒有就不給。 */
  /** 勾了「主講」：同一門課只有一堂，課程顯示的主講人用這一堂的分享者（杜杜龍 2026-12-09）。 */ isLead?: boolean; sharerFace?: string; /** 這位分享者全部的人物照（兩張以上自動輪播，PersonAvatar）。 */ sharerFaceUrls?: string[]; /** 多位分享者時，所有分享者的全部人物照（迷你播放器小圓圖輪播用，杜杜龍 2026-12-11）。 */ sharerAllFaces?: string[];
  posterUrl?: string | null;
  /** 影片「縮圖」用的畫面秒數（管理者在剪輯時間軸指定；沒有＝起始時間，起始時間也沒有＝第 20 秒）。 */
  thumbSecond?: number;
  /** AI 挑封面挑中的那一格（秒；第二順位：thumbSecond ＞ aiSecond ＞ 開始時間＋20 秒，杜杜龍 2026-12-21）。 */
  aiSecond?: number;
  /** 同一支影片（同一個網址）的教材有相同編號（同一門課內；不是影片網址）：「縮圖」分頁的區塊總時間，同一支影片重疊的時間段只算一次（杜杜龍 2026-12-10）。 */
  mediaKey?: number;
  /** 影片固定縮圖（杜杜龍 2026-12-10）：YouTube／Mux 有指定開始時間或縮圖秒數時，伺服器擷取那一秒的畫面存起來；沒上傳封面時 coverUrl 就是它，播放器背景也用它。 */
  frameUrl?: string;
  /** 音檔人物照的原始完整照片與手動指定的顯示裁切範圍（原圖像素；杜杜龍 2026-12-04）。 */
  photoUrl?: string;
  photoCrop?: { x: number; y: number; w: number; h: number } | null;
  /** 章節日期是否「跟著課程日期」（沒有自己設定日期）；eventDate 已是算好的實際日期。 */
  dateFollows?: boolean;
  /** 主講人章節（同一門課最多一堂，只有章節有）：「單元」頁的「只顯示主講人」只列這一堂。 */
  isSpeaker?: boolean;
  /** 總結與銷售課程（每門課最多一堂，與主講人互斥；用於「全部課程 > 單元」篩選）。 */
  isSummary?: boolean;
  /** 短片（杜杜龍 2026-12-07，只有影片教材有）：自己的標記（自動判斷或手動）；shortManual＝管理員手動改過（自動規則不再改它）。 */
  isShort?: boolean;
  shortManual?: boolean;
  /** 「短片」被強制勾選的原因（勾選框灰色、不能改）：amway_learn＝安麗行動大學的連結（杜杜龍 2026-12-11）。 */
  shortForced?: "amway_learn";
  /** 其他教材的外部連結：類型（畫面用官方 Logo）與網址。網址只給有權限看的人（鎖定的課程不給）；沒有連結（舊教材、完整版）沒有這兩個欄位。 */
  /** 開新視窗下載（勾選的教材集中在「下載」分類；檔案直接跳下載、網址開新網頁）。 */
  openNew?: boolean;
  linkType?: AttachmentType;
  /** 項目圖示的類型（連結類型；清單裡的 YouTube 影片也是 youtube）。畫面一律用 BrandIcon 顯示。 */
  iconType?: AttachmentType;
  /** 上傳檔案的大小（位元組；外部連結沒有）。畫面用 `sizeText` 統一顯示成 MB 小數一位（杜杜龍 2026-12-07）。 */
  fileBytes?: number;
  /** 上傳的檔案是影片或音檔（杜杜龍 2026-12-12）：畫面左側換成播放三角形／音符，點了在上方封面處直接播放，右側另有下載鈕。 */
  fileMedia?: "video" | "audio";
  linkUrl?: string;
  /** 只有管理員會拿到（編輯影片來源用）。 */
  media?: { type: MediaType; ref: string | null };
  /** 教材附件（杜杜龍 2026-12-10）：教材設定面板「新增附件」加的檔案／網址；檔案網址是 dl://附件編號（下載前先檢查權限），鎖住時沒有網址。 */
  extras?: Attachment[];
};
export type CourseDetail = CourseSummary & {
  description: string;
  /** 灰色遮罩上的審核窗口（杜杜龍 2026-12-13）：「審核窗口：XX中心的審核人員是王小明、李大華」；沒有審核人員規則就沒有。 */
  reviewDesk?: string;
  lessons: Lesson[];
  /** 只有管理員會拿到。 */
  admin?: {
    hostCenterKey: string | null;
    freeFrom: string | null;
    freeUntil: string | null;
    reviewGroupId: string | null;
    basePriceTwd: number;
    /** 這位管理者能做什麼。 */
    can: CourseCan;
    /** 有效報名數（已開通、免費報名、待審核；不含已退回）：大於 0 時「刪除」改為「下架封存」。 */
    registrations: number;
    /** 最後修改者與時間（顯示在進階設定最下方）。 */
    editedByName: string;
    editedAt: string | null;
    /** 儲存時帶回做「別人剛改過」檢查。 */
    updatedAt: string;
    /** 是這位管理者自己新增的課程。 */
    mine: boolean;
  };
};

export type OrderStatus = "pending" | "opened" | "rejected";
/** 審核只有通過（paid／vip）與退回（杜杜龍 2026-12-19 移除需補件、延後再審、撤銷開通）。 */
export type ReviewAction = "paid" | "vip" | "reject";
export const REVIEW_REASONS = {
  unpaid: "款項未入帳",
  wrong_amount: "款項金額不正確",
  rank: "獎銜不符合",
  unknown_member: "查無此人，請到會員中心補填個人資料",
  other: "其他原因",
} as const;
export type ReviewReason = keyof typeof REVIEW_REASONS;
export type OrderEvent = {
  id: string;
  action: "submit" | ReviewAction | "message" | "note";
  actorName: string;
  actorTitle: string;
  mine: boolean;
  reason: string | null;
  message: string;
  /** 私人備註：只有審核人員會拿到。 */
  note?: string;
  createdAt: string;
};
/** 報名名單（杜杜龍 2026-11-20）：每位報名學員一列；上手白金／上手鑽石由中央即時提供（行動大學不保存），讀不到就是 null。 */
export type RosterRow = {
  orderId: string;
  memberSub: string;
  name: string;
  center: string;
  /** free＝免費報名；paid＝付費報名；invite＝邀請碼加入；invite_request＝按「無邀請碼」申請。 */
  method: "free" | "paid" | "invite" | "invite_request" | "batch";
  status: "opened" | "pending" | "rejected";
  createdAt: string;
  uplinePlatinum: string | null;
  uplineDiamond: string | null;
};
export type Roster = {
  rows: RosterRow[];
  total: number;
  counts: { all: number; pending: number; invite: number; opened: number };
  page: number;
  pageSize: number;
  /** 中央有沒有回應上手資料（false＝這一頁的上手欄位顯示「未提供」）。 */
  uplineAvailable: boolean;
  /** 讀不到上手資料的原因（狀態碼或錯誤代碼，除錯用）。 */
  uplineError?: string;
};
/** 訂閱名單（杜杜龍 2026-12-08）：不需要報名的課程，名單改列「訂閱這門課的人」。暱稱與頭像取會員最新的公開資料。 */
export type SubscriberRow = { name: string; avatar: string; subscribedAt: string };
export type Subscribers = { rows: SubscriberRow[]; total: number; page: number; pageSize: number };
/** 系列「套用到全系列課程」（杜杜龍 2026-11-20）：可以套用的欄位（鍵＝課程儲存 API 的欄位名），依課程設定的大項分組；新增欄位只加在這一張表。 */
export const SERIES_APPLY_GROUPS = [
  { key: "basics", label: "基本資料", fields: ["category", "brandIds"] }, // 「套裝課程」杜杜龍 2026-12-07 移除不再使用
  { key: "when", label: "時間與地點", fields: ["location", "locationNone", "isOnline"] },
  { key: "price", label: "費用與審核", fields: ["priceTwd", "priceTba", "diamondFree"] },
  { key: "enroll", label: "報名資格條件", fields: ["viewScope", "minRankCode", "allowPresident", "inviteOnly", "inviteCode"] },
  { key: "advanced", label: "進階設定", fields: ["hostUnit", "chapterCovers"] },
  { key: "status", label: "上架與刪除", fields: ["status"] },
] as const;
export const SERIES_APPLY_FIELDS: string[] = SERIES_APPLY_GROUPS.flatMap((g) => [...g.fields]);
/** 已經有人報名的課程不會被改到的欄位（費用）。 */
export const SERIES_PRICE_FIELDS = ["priceTwd", "priceTba", "diamondFree"];
/** 套用預覽：每門課會改哪些欄位、哪些被略過（為什麼）。 */
export type SeriesApplyPlan = { courses: { id: string; title: string; apply: string[]; skipped: { key: string; reason: string }[] }[]; fields: string[] };
export type SeriesApplyResult = { applied: number; failed: { id: string; title: string; error: string }[] };
export type SeriesRosterPlan = { source: { id: string; title: string; members: number }; targets: { id: string; title: string; add: number; already: number; skipped: string | null }[]; totalAdd: number };
/** 課程管理者看到的邀請設定。 */
export type InviteInfo = { inviteOnly: boolean; code: string };
export type Order = {
  id: string;
  status: OrderStatus;
  revoked: boolean;
  totalTwd: number;
  paidTwd: number | null;
  payMethod: "cash" | "transfer" | "vip" | "online" | "free" | null;
  /** 報名方式：空＝一般；invite＝邀請碼加入；invite_request＝無邀請碼、等候人工審核。 */
  joinMethod: "" | "invite" | "invite_request";
  rejectReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  memberName: string;
  /** 付費報名當下的真實姓名快照（對帳用；只有本人與審核人員／管理員看得到）。 */
  legalName?: string | null;
  /** 審核卡用：申請人頭像（即時讀、不保存）。 */
  memberAvatar?: string | null;
  /** 付款代碼（付費報名才有）：匯款備註填寫，對帳以代碼為準。 */
  payRef?: string | null;
  /** 會員 ID（對方改名後仍可用它認出同一個人）。 */
  memberSub?: string;
  centerLabel: string;
  hglobal: boolean;
  /** series／eventStart／eventEnd／place：給學員在報名明細核對是哪一場（place＝地點，線上課程顯示「線上課程」，沒有就是 null）。 */
  items: { courseId: string; title: string; priceTwd: number; series: string; eventStart: string | null; eventEnd: string | null; place: string | null }[];
  /** 以下只在單筆明細提供。 */
  events?: OrderEvent[];
  /** 這位學員所屬中心的收費窗口姓名。 */
  collectors?: string[];
  /** 這場活動的負責審核人員姓名（同一個審核群組、同一中心）。 */
  reviewers?: string[];
  /** 學員回報的繳費方式紀錄（新的在後）。 */
  payments?: PaymentReport[];
  /** 收款人（窗口確認收款時記下，對帳依它小計）；還沒開通或免費就是空字串。 */
  collectorName?: string;
  /** 已對帳的時間（沒對帳＝null）。 */
  reconciledAt?: string | null;
  /** 以下只在單筆明細提供：這筆報名要繳到哪裡（審核群組依學員中心的設定，沒設定＝null）與課程的繳費備註。 */
  payInfo?: PayInfo | null;
  payNote?: string;
  canReview?: boolean;
  canRevoke?: boolean;
};

/**
 * 課程頁「人物」的一張名片（杜杜龍 2026-12-07）：GET /people/list。
 * photoUrl＝人物封面照（正式人物照 → 最近一堂音檔封面 → 已綁定會員的頭像；都沒有是 null）；rankName／title＝獎銜與職稱（已綁定用會員中心目前的資料）；
 * center＝中心（只有已綁定會員有）；lessons／courses＝你看得到的教材數與課程數；點名片前往「認識他」（/people?name=）。
 */
export type PersonCard = { key: string; name: string; /** 寰宇創辦人（杜杜龍 2026-12-13：人物清單一定排在第一頁、不用往下滑就看得到，位置隨機）。 */ founder?: boolean; /** 是不是寰宇（中央的 hglobal，串接指令 2026-12-16.4）：false＝自動列表不顯示；沒有這個欄位＝中央暫時讀不到，照舊全部列出。 */ hglobal?: boolean; /** 已綁定會員在行動大學的暱稱（顯示名稱；搜尋用，杜杜龍 2026-12-10）。 */ nick?: string; /** 非會員上台者在預設基本資料填的真實姓名（和 name 不同才有；畫面顯示它，點進去仍用 name，杜杜龍 2026-12-10）。 */ legal?: string; photoUrl: string | null; /** 這個人所有的人物封面照（一人可以多張，杜杜龍 2026-12-07）：畫面每次洗牌時從裡面隨機挑一張；沒有多張時就是 [photoUrl]。 */ photoUrls: string[]; rankName: string; /** 獎銜的獎章圖網址（中央提供；沒有就 null，杜杜龍 2026-12-08）。 */ rankBadge?: string | null; /** 獎章圖尺寸（串接指令 2026-12-09.12：同版本同比例縮放）。 */ rankBadgeArt?: RankBadgeArt | null; title: string; center: string; /** 加入日期 YYYY-MM-DD（已綁定會員、中央有勾 join_date 才有；畫面算年資）。 */ joinDate: string; /** 教育系統（會員＝中央 education_system，非會員＝預設基本資料；杜杜龍 2026-12-13：自動列表只列寰宇系統）。 */ system?: string; lessons: number; courses: number; bound: boolean; /** 名字（與暱稱）的讀音：近音正規化的拼音音節、空白隔開（人名同音／錯字搜尋用，杜杜龍 2026-12-10）。 */ sounds?: string[] };
/** 分享者的人物封面照（「分享者與會員綁定」頁）：url＝裁切後的封面；photoUrl／photoCrop＝原始照片與裁切範圍；official＝在設定頁設定的正式人物照（否則是最近一堂音檔的封面）。 */
export type SharerPhotoItem = { /** 正式人物照的編號（音檔封面退回時是 null）。 */ id: string | null; url: string; photoUrl: string | null; photoCrop: { x: number; y: number; w: number; h: number } | null; official: boolean };
/** 一人可以有多張正式人物照（杜杜龍 2026-12-07）：url 等欄位＝這次隨機挑到的一張（每次讀取都重新挑）；urls＝全部封面（隨機挑選用）；items＝全部正式人物照（設定頁管理用；沒有正式照時是空的）。 */
export type SharerPhoto = SharerPhotoItem & { urls: string[]; items: SharerPhotoItem[] };

/** 獎銜徽章的尺寸資訊（中央 badge：width、height、art_top→top、art_bottom→bottom、art_left→left、art_right→right、ref_height→ref）。畫面只顯示 top～bottom、left～right 的本體（串接指令 2026-12-09.13）。 */
export type RankBadgeArt = { width: number; height: number; top: number; bottom: number; left?: number; right?: number; /** 獎章本身沿斜邊的真實寬度（像素，串接指令 2026-12-09.15）。 */ plate?: number; /** 這套樣式的獎章本身要顯示多寬（以 48 換算：實拍版 34、平面版 40、2016 版 54）。 */ display?: number; ref?: number };

/** 會員還沒在會員中心填本名時顯示的文字（杜杜龍 2026-12-12：全站只用本名，暱稱不再使用）。 */
export const NO_LEGAL_NAME = "（未填本名）";
