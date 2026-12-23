/** 前後端共用的資料格式：相簿、食譜卡、縮圖徽章、職務、播放、錯誤格式、通知分類、刪除影響（杜杜龍 2026-11-27 從 contract.ts 依功能拆出；contract.ts 會全部轉出，舊的 import 不用改）。 */
import type { RankBadgeArt, Role } from "./members-courses.ts";
import type { AlbumFolder, CentralReview, CoverScope } from "./orders-central.ts";

/** 相簿資訊總覽（超級管理員，杜杜龍 2026-11-25）：R2 佔用、上傳者排名、最近上傳、檔案大小與瀏覽數排序，以及這個相簿的上傳權限。 */
export type AlbumInfo = {
  id: string;
  title: string;
  count: number;
  bytes: number;
  lastUploadAt: string | null;
  uploaders: { name: string; count: number; bytes: number }[];
  bySize: { id: string; url: string; bytes: number }[];
  byViews: { id: string; url: string; views: number }[];
  /** 這個資料夾自己設定的上傳最低獎銜（null＝沒設定，沿用類別）；inherited＝實際生效的（含類別）。 */
  uploadMinRank: string | null;
  effectiveRank: string;
  groupId: string;
  groupRank: string;
};
export type AlbumPermissions = { ranks: { code: string; name: string }[]; groups: { id: string; label: string; uploadMinRank: string }[]; folders: { id: string; title: string; groupId: string; count: number; uploadMinRank: string | null }[] };
/** 區塊相簿的子資料夾（杜杜龍 2026-11-26）：folders 依張數多到少；uncat＝還沒分資料夾的照片（固定排最後）。 */
export type AlbumSubfolder = { id: string; name: string; count: number; thumbs: string[] };
/** 食譜專區（杜杜龍 2026-11-26）：一道食譜＝名稱＋分類＋多張照片（cover_media，owner_key＝`rcp:`＋編號）＋一篇純文字（獨立一行的 YouTube 網址＝影片卡片）。 */
export type RecipeCategory = { id: string; name: string; count: number };
export type RecipeCard = { /** 建立（上傳）時間，相簿的「上傳時間排序」用。 */ createdAt: string; /** 上傳者暱稱與所屬中心（建立時自動抓，不可手動改；超級管理員可更換上傳者）。 */ authorCenter: string; id: string; title: string; categoryId: string; categoryName: string; status: "pending" | "published"; thumb: string | null; photos: number; videos: number; authorName: string; /** 這道食譜我可不可以修改／刪除。 */ canEdit: boolean };
export type RecipesResponse = { categories: RecipeCategory[]; recipes: RecipeCard[]; /** 管理者（超級管理員或「食譜」上傳獎銜達標）：可直接發佈、審核投稿、新增與改名分類。 */ manager: boolean; /** 超級管理員：可刪除分類。 */ admin: boolean; /** 已登入的會員可以投稿。 */ canSubmit: boolean };
export type RecipeDetail = { authorCenter: string; /** 超級管理員（可更換上傳者）。 */ admin: boolean; id: string; /** 流水號（送出後才有）與短網址路徑（例：/icook/001）。 */ number: number | null; shortPath: string | null; title: string; categoryId: string; categoryName: string; body: string; status: "draft" | "pending" | "published"; authorName: string; updatedAt: string; canEdit: boolean; manager: boolean };
export type AlbumSubfolders = { folders: AlbumSubfolder[]; uncat: { count: number; thumbs: string[] }; canManage: boolean };
export type AlbumGroup = { id: string; label: string; folders: AlbumFolder[]; /** 這個類別的網址路徑（/album/ 後面的部分，杜杜龍 2026-12-11）。 */ path?: string };
export type AlbumsResponse = { total: number; groups: AlbumGroup[]; /** 相簿首頁與側邊欄的類別順序（含「食譜」專區 `recipe`；依設定的 albumOrder，超級管理員可調）。 */ order: string[]; /** 自建相簿（杜杜龍 2026-12-09，kind album，用 parent 決定顯示在哪個畫面）。 */ customs?: AlbumFolder[]; /** 看的人能不能在相簿首頁／類別裡新增相簿（超級管理員）。 */ canAddAlbum?: boolean; /** 食譜專區的網址路徑（食譜不是照片資料夾，不在 groups 裡）。 */ recipePath?: string; /** 看的人可以改每一層的網址名稱（超級管理員）。 */ canEditUrl?: boolean };
/**
 * 相簿張數（杜杜龍 2026-12-23「相簿張數修」）：課程頁色帶的總數、相簿首頁每個類別格子、資料夾格子都用這一個算，單位一律是「張」，加起來一定對得上。
 * 回傳的函式＝某個位置（資料夾編號、`group:類別`、相簿首頁＝空字串）底下所有自建相簿（含各層）的照片張數；
 * 不列在相簿裡的（hidden，Line儲存櫃）和只有超級管理員看得到的「非寰宇」（superOnly）不算。
 */
export function albumPhotosUnder(customs: AlbumFolder[]): (id: string) => number {
  const kids = new Map<string, AlbumFolder[]>();
  for (const c of customs) if (!c.hidden && !c.superOnly) kids.set(c.parent ?? "", [...(kids.get(c.parent ?? "") ?? []), c]);
  const under = (id: string, d = 0): number => (d > 20 ? 0 : (kids.get(id) ?? []).reduce((n, c) => n + c.count + under(c.id, d + 1), 0));
  return (id) => under(id);
}
/** 一個類別的照片總張數（底下資料夾＋自建相簿）。 */
export const albumGroupPhotos = (g: AlbumGroup, under: (id: string) => number): number => g.folders.reduce((n, f) => n + f.count + under(f.id), 0) + under(`group:${g.id}`);

/** 用網址路徑找到的位置（GET /albums/resolve）：home 首頁、group 類別、folder 資料夾或自建相簿、locker 某位會員的 Line儲存櫃、none 找不到。 */
export type AlbumResolved = { kind: "home" | "group" | "folder" | "locker" | "none"; group: string | null; folderId: string | null; /** locker：會員編號、裡面的資料夾（最上層＝空字串）、有沒有列在相簿總覽裡（不公開的儲存櫃沒有）。 */ owner?: string; lockerFolderId?: string; listed?: boolean };
/** 封面輪播／相簿的一個項目：image 或短片；width／height 為 0＝尺寸未知（當橫式）。 */
export type CoverMediaItem = { id: string; scope: CoverScope; /** 相簿照片（區塊照片）的 AI 場景標籤，逗號分隔（杜杜龍 2026-11-24）。 */ scene?: string; /** 上傳時間（相簿資料夾排序用）。 */ createdAt?: string; /** 上傳者暱稱與頭像（單張看圖顯示；舊照片沒有）。 */ uploader?: string; uploaderAvatar?: string; /** 區塊相簿的子資料夾編號（沒有＝未分類）。 */ folderId?: string; /** 綁定的課程（課程 EDM 併入中心 EDM 空間；綁定的照片不能刪，只能更換）。 */ courseId?: string | null; courseTitle?: string | null; kind: "image" | "video"; url: string; posterUrl: string | null; width: number; height: number; durationSec: number; /** 中心 EDM：AI 辨識出的活動日期（YYYY-MM-DD）與海報文字（搜尋用）；還沒辨識完是 null／空字串。 */ eventDate?: string | null; text?: string; /** 照片的拍攝日期（上傳時瀏覽器讀出的 EXIF，YYYY-MM-DD，杜杜龍 2026-12-16）：縮圖日期＝活動日期 ＞ 拍攝日期 ＞ 上傳日期。 */ takenAt?: string };
/** 縮圖符號（杜杜龍 2026-11-23）：系列卡、課程卡、中心卡的小縮圖。symbol＝emoji 或短文字（最多 4 個字）；fg 文字色、bg 底色（#RRGGBB）。 */
/** 設定頁總覽的一列：沒設定時 badge 是 null。 */
/**
 * 影片封面（固定縮圖）的順位（杜杜龍 2026-12-10，設定頁「影片封面規則」只顯示、不可改）：
 * 1. 你在編輯教材指定的那一格（剪輯時間軸「使用當前封面」＝縮圖秒數 thumb_second）；
 * 2. 系統自動抓「開始時間＋20 秒」那一格（沒有開始時間＝第 20 秒；剪輯區間不到 20 秒＝區間正中間；影片本身比這還短＝影片正中間）；
 * 3. 抓不到時用影片連結自己的預設縮圖（YouTube 的縮圖）。
 * 手動上傳的封面圖不屬於「抓圖」，有上傳就一律用上傳的（在三個順位之前）。
 */
export const AUTO_FRAME_OFFSET = 20;
/** 自動抓圖的秒數（第二順位）：開始時間＋20 秒；剪輯區間比 20 秒短就取區間正中間。後端 SQL（lesson-frames.ts 的 AUTO_SEC）要和這裡一致。 */
export function autoFrameSecond(start: number | null | undefined, end: number | null | undefined): number {
  const s = start && start > 0 ? start : 0;
  return end != null && end > s && s + AUTO_FRAME_OFFSET >= end ? Math.floor((s + end) / 2) : s + AUTO_FRAME_OFFSET;
}
/** 排程補抓影片封面的節奏（worker.ts 照這個跑；設定頁「影片封面規則」照這個顯示）：每 10 分鐘一輪、一輪最多 20 張、最多花 6 分鐘。 */
export const FRAME_CRON = { everyMin: 10, perRun: 20, budgetMin: 6 } as const;
/** 抓不到之後多久再試（小時）：第 1 次失敗隔 1 小時、第 2 次 6 小時、第 3 次 1 天、之後每 7 天。 */
export const FRAME_RETRY_HOURS = [1, 6, 24, 168] as const;
/** 設定頁「影片封面規則」：抓不到的影片一筆。at＝最後一次失敗的時間（毫秒）。 */
export type CoverRuleFailed = { id: string; title: string; courseId: string; courseTitle: string; mediaType: "youtube" | "mux"; second: number; tries: number; at: number };
/** 設定頁「影片封面規則」的狀態（GET /admin/cover-rules；只能看，杜杜龍 2026-12-10）。數量都只算 YouTube、Mux 影片的章節與教材。 */
export type CoverRulesStatus = {
  total: number;
  youtube: number;
  mux: number;
  /** 有手動上傳封面圖（會先顯示上傳的那一張）。 */
  uploaded: number;
  /** 第一順位：指定了那一格。 */
  picked: number;
  /** 第二順位：自動抓「開始時間＋20 秒」。 */
  auto: number;
  /** 影片畫面已經抓好、是最新的。 */
  ready: number;
  /** 排隊等著抓（還沒抓過、或改了時間要重抓）。 */
  waiting: number;
  /** 抓不到、等著重試。 */
  failed: number;
  /** 現在顯示第三順位：影片連結的預設縮圖（沒上傳、也還沒有任何抓好的畫面）。 */
  fallback: number;
  /** 抓不到的影片（最多 50 筆，最近失敗的在前）。 */
  failedList: CoverRuleFailed[];
};

/**
 * AI 挑封面（杜杜龍 2026-12-21）：每支影片抽幾格畫面 → 先刪掉模糊、全黑的 → 找人（物件偵測）→ 視覺 AI 評分 → 留前 5 名「5 選 1」，第 1 名自動當封面。
 * 順位：手動上傳的封面＞你指定的那一格（thumb_second）＞AI 挑的（ai_second）＞開始時間＋20 秒。設定在「設定 › AI 挑封面」（ui_settings 的 cover_ai）。
 */
export type CoverAiWeights = { face: number; expression: number; clear: number; text: number; noBlock: number; person: number; overall: number };
export type CoverAiSettings = {
  /** 排程自動挑（關掉＝只有按「立即跑一批」才挑）。 */
  enabled: boolean;
  /** 挑課程教材的 YouTube／Mux 影片。 */
  lessons: boolean;
  /** 挑 Line儲存櫃／檔案下載的影片檔（100MB 以內）。 */
  locker: boolean;
  /** 每支影片平均抽幾格（4～16）。 */
  samples: number;
  /** 跳過片頭、片尾各幾 %（0～20）。 */
  edgePct: number;
  /** 送給視覺 AI 評分的格數（1～8；其餘只用免費的初步分數）。 */
  aiCount: number;
  /** 用物件偵測找人（人太小、被切掉、前景後腦勺扣分）。 */
  personDetect: boolean;
  /** 評分用的視覺 AI 模型。 */
  model: string;
  /** 各項分數的比重（0～50）。 */
  weights: CoverAiWeights;
  /** 排程每一輪最多挑幾支影片。 */
  perRun: number;
  /** 每天最多挑幾支（分天跑完）。 */
  dailyMax: number;
  /** 排程每一輪最多花幾分鐘。 */
  budgetMin: number;
  /** 額外交代 AI 的話（例如「優先選講者面對鏡頭」），可留空。 */
  extraPrompt: string;
};
export const COVER_AI_MODELS = [
  { id: "@cf/meta/llama-3.2-11b-vision-instruct", name: "Llama 3.2 11B Vision（最省額度）" },
  { id: "@cf/google/gemma-3-12b-it", name: "Gemma 3 12B（較細緻、較貴）" },
  { id: "@cf/meta/llama-4-scout-17b-16e-instruct", name: "Llama 4 Scout 17B（最聰明、最貴）" },
] as const;
export const DEFAULT_COVER_AI: CoverAiSettings = {
  enabled: true,
  lessons: true,
  locker: true,
  samples: 10,
  edgePct: 5,
  aiCount: 5,
  personDetect: true,
  model: "@cf/meta/llama-3.2-11b-vision-instruct",
  weights: { face: 25, expression: 15, clear: 20, text: 15, noBlock: 10, person: 5, overall: 10 },
  perRun: 3,
  dailyMax: 150,
  budgetMin: 3,
  extraPrompt: "",
};
export const COVER_AI_WEIGHT_LABELS: { key: keyof CoverAiWeights; label: string; hint: string }[] = [
  { key: "face", label: "臉清楚", hint: "主講者的臉看得清楚、面向鏡頭、眼睛張開" },
  { key: "expression", label: "表情自然", hint: "沒有閉眼、沒有講話講到一半的怪表情" },
  { key: "clear", label: "畫面清晰", hint: "不模糊、不太暗、不是轉場" },
  { key: "text", label: "字卡加分", hint: "畫面是標題字卡或投影片大字" },
  { key: "noBlock", label: "沒被擋住", hint: "前面沒有觀眾後腦勺、手或物品擋住" },
  { key: "person", label: "人物構圖", hint: "物件偵測：人在畫面裡、大小適中、沒被切掉" },
  { key: "overall", label: "整體好看", hint: "AI 覺得適不適合當封面" },
];
export function normalizeCoverAi(raw: unknown): CoverAiSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<CoverAiSettings> & { weights?: Partial<CoverAiWeights> };
  const d = DEFAULT_COVER_AI;
  const num = (v: unknown, def: number, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def);
  const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
  const w: Partial<CoverAiWeights> = r.weights ?? {};
  return {
    enabled: bool(r.enabled, d.enabled),
    lessons: bool(r.lessons, d.lessons),
    locker: bool(r.locker, d.locker),
    samples: num(r.samples, d.samples, 4, 16),
    edgePct: num(r.edgePct, d.edgePct, 0, 20),
    aiCount: num(r.aiCount, d.aiCount, 1, 8),
    personDetect: bool(r.personDetect, d.personDetect),
    model: COVER_AI_MODELS.some((m) => m.id === r.model) ? r.model! : d.model,
    weights: Object.fromEntries(COVER_AI_WEIGHT_LABELS.map(({ key }) => [key, num(w[key], d.weights[key], 0, 50)])) as CoverAiWeights,
    perRun: num(r.perRun, d.perRun, 1, 20),
    dailyMax: num(r.dailyMax, d.dailyMax, 1, 2000),
    budgetMin: num(r.budgetMin, d.budgetMin, 1, 8),
    extraPrompt: typeof r.extraPrompt === "string" ? r.extraPrompt.slice(0, 300) : d.extraPrompt,
  };
}
/** 一個候選畫面：key＝雲端儲存的圖、url＝顯示用網址、sec＝影片第幾秒、score＝總分 0～100、parts＝各項分數 0～10、reason＝AI 一句話理由。 */
export type CoverAiCand = { key: string; url?: string; sec: number; score: number; parts?: Partial<Record<keyof CoverAiWeights, number>>; reason?: string; ai?: boolean };
/** 一支影片的挑選結果（設定頁最近結果、編輯面板 5 選 1）。 */
export type CoverAiPick = { target: string; title: string; sub?: string; status: string; chosen: number; manual: boolean; at: string; note: string; cands: CoverAiCand[]; /** 整個功能已在設定頁關閉（不能重挑，仍可從已挑好的候選改選）。 */ off?: boolean };
/** 設定頁「AI 挑封面」：設定＋進度＋最近結果。 */
export type CoverAiStatus = {
  settings: CoverAiSettings;
  lessons: { total: number; done: number; waiting: number; failed: number; manual: number };
  locker: { total: number; done: number; waiting: number; failed: number };
  today: number;
  /** AI 中心是 Claude 模式時，實際負責看圖評分的 Claude 款式名稱；空字串＝用設定裡選的 Cloudflare 模型。 */
  claudeModel: string;
  recent: CoverAiPick[];
};

/** 縮圖符號的色票（畫面上點選；也可輸入自訂色碼）。 */
export type StaffRole = { value: string; label: string };
/** legalName＝本名、avatarUrl＝頭像：即時向中央讀、不保存（杜杜龍 2026-12-06：會員相關頁面都要顯示本名＋頭像＋中心）。 */
export type StaffMember = { memberId: string; name: string; center: string; roles: string[]; legalName?: string; avatarUrl?: string | null; /** 加入中央的時間（串接指令 2026-12-08.3）。 */ joinedAt?: string | null };
/** available＝false：中央判斷沒有權限（任何非 200 都當沒有權限）；members 只在這次請求即時讀取，不保存。 */
export type StaffSearch = { available: boolean; /** 會員中心這次沒有回答（不是沒有權限）。 */ unknown?: boolean; assignable: StaffRole[]; members: StaffMember[]; /** 下一頁（scope=all 與搜尋可分頁；null＝最後一頁）。 */ next?: string | null };

/** 會員資料協助窗口（串接指令 2026-12-09.1，三、17）：範圍類型。member＝個別會員（value 是會員 ID）。 */
export type AssistScopeType = "center" | "upline_diamond" | "upline_platinum" | "after_meeting_group" | "member";
export type AssistGroupType = Exclude<AssistScopeType, "member">;
/** 一個負責範圍；source：auto＝中心審核員自動帶的自己中心、assigned＝超級管理員指定。label＝畫面顯示用（個別會員是姓名）。 */
export type AssistScope = { type: AssistScopeType; value: string; source: "assigned" | "auto"; label: string };
export type AssistMe = { isHelper: boolean; all: boolean; scopes: AssistScope[]; };
/** 窗口看得到的會員基本資料（沒有信箱、電話、會員編號；沒開 Amway 專區的會員 Amway 欄位是空的）。只即時回給窗口本人，不保存。 */
export type AssistMember = { memberId: string; name: string; legalName: string; avatarUrl: string | null; joinedAt: string | null; center: string; rank: string; rankLabel: string; system: string; uplinePlatinum: string; uplineDiamond: string; afterMeetingGroup: string; joinDate: string; jobTitle: string[]; /** 職務名稱（審核員、會長…；中央有提供才有）。 */ roles: string[]; /** 夫妻獎銜同步（串接指令 2026-12-11.3）：配偶的會員 id 或名字；沒有夫妻是 null。 */ awardSyncedWith?: string | null; /** 安麗新朋友（串接指令 2026-12-14.1）。 */ amwayNewcomer?: boolean; /** 如何得知此 App？（選項代碼）與補充說明。 */ appReferral?: string; appReferralDetail?: string };
export type AssistMembersPage = { members: AssistMember[]; next: string | null };
/** 我負責的會員「全部」（表格排序與篩選用；不設上限，杜杜龍 2026-12-07）：每次最多讀 1000 位，next 有值＝還有，畫面帶 cursor 接著讀到讀完。rankOptions 只有第一批有。 */
export type AssistMembersAll = { members: AssistMember[]; next: string | null; rankOptions: { value: string; label: string }[] };
/** 會員基本資料小卡用的欄位（成員面板 member-sheet；原團隊看板的那一份，2026-12-20 我的團隊整個移除後只留這些欄位）。 */
export type MemberInfoRow = { center?: string; system?: string; uplinePlatinum?: string; uplineDiamond?: string; afterMeetingGroup?: string; joinDate?: string; jobTitle?: string[]; roles?: string[]; rankLabel?: string; rankBadge?: string | null; rankBadgeArt?: RankBadgeArt | null };
export type AssistMemberDetail = AssistMember & { rankOptions: { value: string; label: string }[] };
export type AssistGroup = { name: string; aliases: string[]; memberCount: number };
export type AssistGroupsPage = { groups: AssistGroup[]; next: string | null };
export type AssistHelper = { memberId: string; name: string; legalName?: string; avatarUrl?: string | null; center?: string; scopes: AssistScope[] };
export type CentralReviews = { available: boolean; /** 會員中心這次沒有回答（不是沒有權限）。 */ unknown?: boolean; scope: "all" | "center" | null; reviews: CentralReview[] };

/** demo 的 url 可能是相對路徑（以 API 網域為準），App 端以 resolveUrl 轉成完整網址。hls 為 Mux 簽名播放網址。 */
/** resumeAt＝續播起點（影片本身的秒數；這一堂還沒看完、上次停在中間才有）。 */
export type Segment = { start: number | null; end: number | null; resumeAt?: number };
export type Playback = Segment &
  ({ kind: "youtube"; videoId: string; /** 這支影片永久保存的聲音檔網址（有才給）：手機縮小畫面時播放器改用它出聲（杜杜龍 2026-12-16）。 */ bgAudio?: string } | { kind: "hls"; url: string } | { kind: "audio"; url: string } | { /** 一般影片檔（不是 Mux 串流；Line儲存櫃的影片檔，杜杜龍 2026-12-17）。 */ kind: "video"; url: string });

export type AppConfig = { demoLogin: boolean };

export type MuxAsset = {
  assetId: string;
  title: string;
  durationSeconds: number | null;
  createdAt: string | null;
  status: string;
  signedPlaybackId: string | null;
  thumbnailUrl: string | null;
};
export type MuxAssetPage = { assets: MuxAsset[]; nextCursor: string | null };

export type ApiError = { error: { code: string; message: string } };

export const HQ_UNIT = "寰宇總部";

export const DEMO_MEMBERS: { sub: string; name: string; rankCode: string; role: Role; roles?: string[]; hglobal?: boolean; center?: string }[] = [
  { sub: "demo-student", name: "測試學員", rankCode: "Platinum", role: "student", hglobal: true, center: "台北中心" },
  { sub: "demo-silver", name: "測試學員（銀章）", rankCode: "Silver_Producer", role: "student", hglobal: true, center: "台中中心" },
  { sub: "demo-outsider", name: "測試學員（非寰宇）", rankCode: "none", role: "student" },
  { sub: "demo-desk", name: "測試窗口", rankCode: "Gold_Producer", role: "student", hglobal: true, center: "台北中心" },
  { sub: "demo-president", name: "測試會長", rankCode: "Emerald", role: "student", roles: ["president"], hglobal: true, center: "台北中心" },
  { sub: "demo-admin", name: "測試管理員", rankCode: "Diamond", role: "admin", roles: ["super_admin"], hglobal: true },
];

export type CourseComment = {
  id: string;
  courseId: string;
  authorName: string;
  mine: boolean;
  body: string;
  hidden: boolean;
  createdAt: string;
  /** 留言板升級（杜杜龍 2026-12-10）：回覆哪一則主留言（主留言沒有；只有一層）。 */
  parentId?: string;
  /** 最後編輯時間（有編輯過才有）。 */
  editedAt?: string;
  /** 這則標記到的分享者名字：畫面把「@名字」標成可以點的連結。 */
  mentions?: string[];
  /** 留言者頭像、獎銜、中心（獎銜與中心向中央會員系統讀，只放記憶體、不存資料庫；讀不到就沒有）。 */
  authorAvatar?: string;
  /** 留言者會員編號（全站統一頭像：有手動上傳的頭像庫就輪播，杜杜龍 2026-12-18）。 */
  authorSub?: string;
  authorRank?: string;
  authorCenter?: string;
  /** 留言者獎銜的獎章圖與尺寸（中央提供；杜杜龍 2026-12-10 顯示在頭像正下方）。 */
  authorBadge?: string;
  authorBadgeArt?: RankBadgeArt | null;
  /** 訪客的留言（杜杜龍 2026-12-10 全面開放訪客留言）：畫面在名字後面加「（訪客）」。 */
  guest?: boolean;
  /** 留言者綁定的分享者名字（sharer_links，杜杜龍 2026-12-10）：畫面點名字冒出「認識他」，到那位分享者的個人頁。 */
  authorSharer?: string;
  /** 留言當下正在播放（或播到一半暫停）的那一堂（杜杜龍 2026-12-10）：畫面用小字顯示名稱，點了冒出確認鈕再跳過去（金框高光）。那一堂刪掉就沒有。同一支影片放在好幾門課時＝正在看的這門課裡的那一筆（杜杜龍 2026-12-23）。 */
  lessonId?: string;
  lessonTitle?: string;
  /** 留言當下播到這筆教材的第幾秒（從這筆教材的開頭算起，杜杜龍 2026-12-23）：畫面顯示「12:35」，點了跳到那一秒。 */
  atSec?: number;
  /** 留言時沒有在看任何教材＝對整門課的留言（畫面標「整門課程」）。沒有 lessonId 也沒有 whole＝那一筆教材已經移除。 */
  whole?: boolean;
  /** 置頂中；canPin＝看的人可以置頂或取消（這筆教材的分享者、主辦中心管理員、超級管理員）。 */
  pinned?: boolean;
  canPin?: boolean;
  /** 留言的人就是這筆教材的分享者（畫面標「分享者」）。 */
  bySharer?: boolean;
  /** 可以編輯（只有本人）／刪除（本人、這門課主辦中心的中心卡管理員、超級管理員；主留言刪除時底下的回覆一起刪）。 */
  canEdit?: boolean;
  canDelete?: boolean;
  /** 按讚（杜杜龍 2026-12-10）：讚數、我（會員或這台裝置的訪客）按過讚沒。 */
  likes?: number;
  liked?: boolean;
  /** 以下只在管理員的檢舉清單提供。 */
  reports?: number;
  courseTitle?: string;
};

/** 品牌 logo 封面的組成：底圖（優先）或底色（沒有就白色）＋ logo 置中、四周留安全距離。 */
export type BrandCover = { logoUrl: string; bgColor: string | null; /** 深色模式的底色（杜杜龍 2026-11-18）：使用者切換成深色模式時優先於底色與底圖；沒設定＝null。 */ bgColorDark: string | null; bgUrl: string | null };
/** 後台品牌 logo 管理用。 */
export type BrandLogo = { id: string; name: string; logoUrl: string | null; bgColor: string | null; bgColorDark: string | null; bgUrl: string | null };

/** 通知設定：Email 的正本在會員中心「聯絡信箱」，這裡只是同一個欄位的入口。 */
export type NotificationSettings = {
  email: string | null;
  /** 寄 Email 給我（總開關；每種通知怎麼寄由超級管理員在「通知寄送設定」統一設定，杜杜龍 2026-12-06 第 3 階段）。 */
  notifyEmail: boolean;
  /** 每月學習報告信（一個月一封；杜杜龍 2026-12-23）。notifyEmail 關掉時這個也不寄。 */
  monthly: boolean;
  /** 伺服器是否已啟用寄信（未啟用時畫面提示「Email 通知尚未開放」）。 */
  emailReady: boolean;
  source: "central" | "local";
};

/** 附件類型：上傳檔案依副檔名判斷，網址依網域判斷；畫面依類型顯示圖示。 */
export type AttachmentType =
  | "youtube"
  | "vimeo"
  | "ganjing"
  | "canva"
  | "google_slides"
  | "google_docs"
  | "google_sheets"
  | "google_forms"
  | "google_drive"
  | "notion"
  | "ishare"
  | "amway_learn"
  | "facebook"
  | "instagram"
  | "wechat"
  | "web"
  | "pdf"
  | "word"
  | "ppt"
  | "excel"
  | "zip"
  | "image"
  | "text"
  | "file";

/**
 * 章節附件教材：上傳檔案（kind=file，url 為 1 小時內有效的簽名下載網址）或外部網址（kind=link，url 為原網址）。
 * name 是管理員自訂的顯示標題；url 只給已開通學員與管理員。
 */
/** media：上傳的檔案是影片或音檔（杜杜龍 2026-12-12，點了在上方封面處直接播放）。 */
export type Attachment = { id: string; name: string; kind: "file" | "link"; type: AttachmentType; size: number; url?: string; media?: "video" | "audio" };

/** 刪除課程前的影響統計（有報名紀錄時，畫面要求輸入 YES 才能刪除）。 */
export type CourseDeleteImpact = { title: string; registrations: number; pending: number; opened: number; students: number; comments: number; paidTwd: number };


/** 封面底圖圖庫的一張圖。uploaderName／uploaderCenter 只在管理人員開啟圖庫時提供。 */

/** 首頁跑馬燈公告（只有超級管理員與總部秘書可管理）。 */

/** 「完善資料」視窗的內容：真實姓名、Email，以及勾選 Amway 會員時的系統、中心、獎銜。 */
export type ProfileForm = {
  legalName: string;
  /** 暱稱（中央會員的 display_name）。 */
  nickname: string;
  email: string;
  /** 會員自己的 Google 登入信箱（中央 info.google_email；聯絡信箱還空著時預先帶入，不保存）。 */
  googleEmail?: string;
  enabled: boolean;
  hglobal: boolean;
  /** 中央標為寰宇的「培訓系統」詞（選到其中一個，中心改用中心清單）。 */
  hglobalSystems: string[];
  /** join_date＝加入日期（"YYYY-MM-DD"，空字串＝沒填；串接指令 2026-12-07.3）；中央舊版沒有這欄時畫面當空白。 */
  fields: Record<"education_system" | "education_center" | "rank" | "upline_platinum" | "upline_diamond" | "after_meeting_group", { value: string; pending: string | null; status: string }> & { join_date?: { value: string; pending: string | null; status: string } };
  rankOptions: { value: string; label: string }[];
  /** 夫妻獎銜同步（串接指令 2026-12-11.3）：有值就在獎銜旁顯示「與配偶同步」。 */
  awardSyncedWith?: string | null;
  /** 中央提供的自訂系統提醒詞與提醒範本（{word} 換成命中的詞）；讀不到就沒有，畫面不顯示提醒。 */
  /** 會後會小組白金領導人的欄位名稱（中央 field-definitions 的 label）。 */
  amgLabel?: string;
  hglobalCenterWords?: string[];
  hglobalCenterMessage?: string;
};

/** 設定 › 短網址「清單卡網址」（杜杜龍 2026-12-07：從教材卡基本資料移過來，只有超級管理員）。完整網址＝網域/seriesSlug/matUrl。 */
export type ListUrlItem = { id: string; title: string; series: string; seriesSlug: string | null; matUrl: string | null };

/** 首頁「推薦課程」的一張中心 EDM（杜杜龍 2026-12-15）：courseId＝綁定的課程（點了進課程；沒有＝只有圖片，點了進那個中心的頁面）；eventDate＝活動日期（課程的結束日或海報辨識出的日期）。 */
