import { fileTypeOf } from "./files.ts";
/**
 * Line儲存櫃（杜杜龍 2026-12-11）：前後端共用的資料格式與常數。規則見 docs/rules/line-locker.md。
 * 會員把照片、影片、網址連結、其他檔案傳給官方 LINE 帳號，自動存進自己的儲存櫃；
 * 在「檔案與相簿 › Line儲存櫃」底下，每位會員一個用真實姓名命名的資料夾。
 */
export const LOCKER_NAME = "Line儲存櫃";
/** 四種內容：照片、影片、網址連結、其他檔案（不是照片也不是影片的都算檔案）。 */
export const LOCKER_KINDS = ["image", "video", "link", "file"] as const;
export type LockerKind = (typeof LOCKER_KINDS)[number];
export const LOCKER_KIND_LABEL: Record<LockerKind, string> = { image: "照片", video: "影片", link: "連結", file: "檔案" };

/**
 * 瀏覽權限（會員本人設定，預設完全公開）：
 * public＝完全公開（訪客也能看）；center＝和擁有者同中心的會員；rank＝指定獎銜以上的會員；
 * link＝不公開，但拿到連結的人都能看（不會列在「檔案與相簿」裡）；private＝只有自己與共同協作者。
 * 不論哪一種：擁有者本人、共同協作者、超級管理員、白金以上會員一律看得到。
 */
export const LOCKER_VIS = ["public", "center", "rank", "link", "private"] as const;
export type LockerVisibility = (typeof LOCKER_VIS)[number];
export const LOCKER_VIS_LABEL: Record<LockerVisibility, string> = { public: "完全公開", center: "和我同中心的會員可以看", rank: "指定獎銜以上的會員可以看", link: "不公開，但拿到連結的人都可以看", private: "只有我和共同協作者" };
/**
 * 五種瀏覽權限（杜杜龍 2026-12-16，取代上面舊的整櫃權限、固定規則、公開程度三選一與共同協作者）：
 * 每個檔案、每個資料夾各自設定；排在越前面＝越多人看得到。預設「我的團隊」。每批上傳（LINE、App）都詢問。
 * public＝行動大學所有人（含訪客）；link＝拿到這個檔案連結的人（含訪客），瀏覽儲存櫃時只有團隊與白金以上看得到；
 * team＝我的上線＋下線（白金以上也看得到）；platinum＝寰宇白金以上；private＝只有自己（超級管理員、創辦人也看不到）。
 */
export const LOCKER_LEVELS = ["public", "link", "team", "platinum", "private", "custom"] as const;
export type LockerLevel = (typeof LOCKER_LEVELS)[number];
/** 新上傳的預設等級（杜杜龍 2026-12-21：App 上傳、LINE 機器人收到的檔案一律預設「公開」；寰宇創辦人王儷凱例外，固定寰宇白金以上，見 core/founder.ts）。 */
export const LOCKER_LEVEL_DEFAULT: LockerLevel = "public";
export const LOCKER_LEVEL_LABEL: Record<LockerLevel, { title: string; sub: string; short: string; icon: string }> = {
  public: { title: "公開", sub: "行動大學所有人（含訪客）", short: "公開", icon: "earth" },
  link: { title: "有連結的人", sub: "拿到分享連結的人都能看（含訪客）", short: "有連結", icon: "link" },
  team: { title: "我的團隊上線下線", sub: "我的上線＋下線所有人", short: "團隊", icon: "people" },
  platinum: { title: "寰宇白金以上", sub: "寰宇系統白金級以上的夥伴", short: "白金以上", icon: "ribbon" },
  private: { title: "私密", sub: "只有自己", short: "私密", icon: "lock-closed" },
  custom: { title: "自訂", sub: "自己指定獎銜、中心、會員", short: "自訂", icon: "key" },
};
/** 五種權限的名稱可在「設定 › Line儲存櫃 › 誰看得到的名稱」自訂（杜杜龍 2026-12-16，app.lockerLevelTitles；空白＝用預設）。 */
export type LockerLevelTitles = Partial<Record<LockerLevel, string>>;
const LOCKER_LEVEL_LABEL_DEFAULT: Record<LockerLevel, { title: string; sub: string; short: string; icon: string }> = Object.fromEntries(LOCKER_LEVELS.map((l) => [l, { ...LOCKER_LEVEL_LABEL[l] }])) as Record<LockerLevel, { title: string; sub: string; short: string; icon: string }>;
export const lockerLevelDefaultTitle = (l: LockerLevel): string => LOCKER_LEVEL_LABEL_DEFAULT[l].title;
/** 套用自訂名稱後的五種權限標籤（後端用：不改共用常數）。 */
export function lockerLevelLabels(t?: LockerLevelTitles | null): Record<LockerLevel, { title: string; sub: string; short: string; icon: string }> {
  return Object.fromEntries(LOCKER_LEVELS.map((l) => {
    const x = (t?.[l] ?? "").trim();
    return [l, x ? { ...LOCKER_LEVEL_LABEL_DEFAULT[l], title: x, short: x } : { ...LOCKER_LEVEL_LABEL_DEFAULT[l] }];
  })) as Record<LockerLevel, { title: string; sub: string; short: string; icon: string }>;
}
/** App 讀到設定後呼叫：把自訂名稱套進 LOCKER_LEVEL_LABEL，全 App 用到的地方一起換。 */
export function applyLockerLevelTitles(t?: LockerLevelTitles | null): void {
  const m = lockerLevelLabels(t);
  for (const l of LOCKER_LEVELS) Object.assign(LOCKER_LEVEL_LABEL[l], m[l]);
}
/** 權限的順位（0＝最多人看得到）。 */
/** 創辦人（王儷凱老師）從 LINE 傳來的一律不問、固定這個權限（杜杜龍 2026-12-16 例外清單；設定頁只能查看）。 */
export const FOUNDER_LOCKER_LEVEL: LockerLevel = "platinum";
export const levelRank = (l: string | null | undefined): number => {
  if (l === "custom") return LOCKER_LEVELS.indexOf("private"); // 自訂：照順位只有主人看得到，其他人另外看自訂條件（ruleAllows）
  const i = LOCKER_LEVELS.indexOf(l as LockerLevel);
  return i < 0 ? LOCKER_LEVELS.indexOf(LOCKER_LEVEL_DEFAULT) : i;
};
export const toLevel = (l: unknown): LockerLevel => (LOCKER_LEVELS.includes(l as LockerLevel) ? (l as LockerLevel) : LOCKER_LEVEL_DEFAULT);
/**
 * 看的人和這個儲存櫃的關係＝看得到哪一順位以內（tier）：其他人與訪客 0（只看公開；有連結另外算）、團隊上下線 2、寰宇白金以上 3、主人 4。
 */
export const LOCKER_TIER = { everyone: 0, team: 2, platinum: 3, owner: 4 } as const;
/** 白金以上的會員一律看得到所有人的 Line儲存櫃（杜杜龍 2026-12-11）。 */
export const LOCKER_VIEW_ALL_RANK = "Platinum";
/** 使用規則的版本（規則文字有變就加 1，所有會員會再看一次；文字在 mobile 的 features/locker/locker-terms.ts）。 */
export const LOCKER_TERMS_VERSION = 3; // 3：改成五種瀏覽權限、移除共同協作者（杜杜龍 2026-12-16）；2：加「同中心的所有會員」（已撤銷）
export const LOCKER_FOLDER_NAME_MAX = 30;
export const LOCKER_ITEM_NAME_MAX = 120;
export const LOCKER_FOLDER_DEPTH_MAX = 6;

export type LockerItem = {
  /** 永久編號：分享網址＝/f/編號（搬資料夾、改名都不會變）。 */
  id: string;
  /** 會員編號網址用的檔案編號（2026-k7m4x；杜杜龍 2026-12-12）。 */
  shareNo?: string;
  /** 分享網址＝/TW9475831/2026-k7m4x（會員中心查不到編號時沒有，改用 /f/編號）。 */
  shareUrl?: string;
  kind: LockerKind;
  name: string;
  folderId: string;
  ownerSub: string;
  /** 照片／影片／檔案＝有期限的讀取網址（伺服器已確認這個人可以看）；連結＝原網址。 */
  url: string;
  /** 縮圖（照片、影片的預覽圖）；沒有為 null。 */
  thumbUrl: string | null;
  /** 封面是雲端瀏覽器照原本排版畫好的第一頁（PowerPoint／Word／PDF）：檔案頁直接顯示這張圖，不再現場讀檔（杜杜龍 2026-12-19）。 */
  coverReady?: boolean;
  /** 分類（影片／音檔／簡報／文件／圖片／其他；兩邊共用 itemTypeOf，杜杜龍 2026-12-19）。 */
  ftype?: import("./files.ts").FileType;
  /** 連結的分類怎麼來的（能編輯的人才拿得到）：auto 系統判斷、pending 判斷中、manual 手動指定。 */
  typeBy?: "auto" | "pending" | "manual";
  /** Facebook／Instagram／乾淨世界影片連結：官方嵌入播放器網址（可以在站內直接播放，杜杜龍 2026-12-18）；其他為 null。 */
  embedUrl?: string | null;
  /** 視頻號連結自動下載成影片（杜杜龍 2026-12-22）：doing 下載中、fail 沒有成功（grabNote 是原因）；其他沒有這個欄位。 */
  grab?: "doing" | "fail";
  grabNote?: string;
  /** 下載用網址（檔名正確）；連結沒有。 */
  downloadUrl: string | null;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  durationSec: number;
  source: "line" | "upload";
  by: string;
  createdAt: string;
  /** 誰看得到（五種之一，杜杜龍 2026-12-16）。 */
  level: LockerLevel;
  /** 活動日期（LINE 傳來的照片被 AI 認出是活動海報才有，YYYY-MM-DD）。 */
  eventDate?: string;
  /** 照片的拍攝日期（EXIF，YYYY-MM-DD；存檔時從原始檔讀出，杜杜龍 2026-12-16）。縮圖日期：活動日期 ＞ 拍攝日期 ＞ 上傳日期。 */
  takenAt?: string;
  /** AI 讀出的圖上文字（最多 400 字）。 */
  text?: string;
  /** 簡報／文件頁數（讀得到才有；分享文字「簡報X頁」用，杜杜龍 2026-12-21）。 */
  pages?: number;
};
export type LockerFolder = { id: string; parentId: string; name: string; /** 這個資料夾（含底下各層）有幾個檔案。 */ count: number; /** 網址名稱（沒自訂＝名稱）。 */ slug: string; /** 完整網址路徑（/album/ 後面的部分；算不出來為 null）。 */ path?: string | null; /** 誰看得到（五種之一）。 */ level: LockerLevel; /** 「聊天檔案」資料夾：固定私密、不能改權限、不能刪除（杜杜龍 2026-12-18）。 */ chat?: boolean; };
export type LockerMember = { sub: string; name: string; avatar: string };
/**
 * 新檔案預設誰看得到（儲存櫃設定，杜杜龍 2026-12-22）：line＝從 LINE 傳來的（沒設定＝公開）；
 * upload＝在 App 手動上傳檔案、新增連結（沒設定＝每次都問；設定了就直接用、不再問）。創辦人固定寰宇白金以上，不能設定。
 */
export const LOCKER_DEFAULT_KINDS = ["line", "upload"] as const;
export type LockerDefaultKind = (typeof LOCKER_DEFAULT_KINDS)[number];
export type LockerDefault = { level: LockerLevel; rule?: LockerRule };
export type LockerDefaults = Partial<Record<LockerDefaultKind, LockerDefault>>;
export type LockerInfo = {
  ownerSub: string;
  ownerName: string;
  centerLabel: string;
  visibility: LockerVisibility;
  minRank: string;
  minRankName: string;
  /** 已使用的空間（位元組）與上限（0＝不限）。 */
  bytes: number;
  quotaBytes: number;
  /** 會員中心這次沒有回答：上限暫時查不到（不是「不限」，也不是「不能用」）。 */
  quotaUnsure?: true;
  /** 容量明細（依獎銜時才有）：獎銜的基本容量＋年資等級獎勵（杜杜龍 2026-12-16）。baseGb＝0 表示不限。 */
  quotaParts?: { baseGb: number; level: number; bonusGb: number };
  /** 看的人看得到哪一順位以內（LOCKER_TIER；主人＝4）。 */
  tier: number;
  counts: Record<LockerKind, number>;
  /** edit＝可以上傳、新增資料夾、整理、改權限（擁有者、超級管理員）；manage＝同 edit（共同協作者已移除，杜杜龍 2026-12-16）。 */
  can: { edit: boolean; manage: boolean };
  /** 寰宇創辦人（王儷凱老師）的儲存櫃：新增的檔案一律是這個權限、不問（杜杜龍 2026-12-16 永久，不可誤改）。 */
  fixedLevel?: LockerLevel;
  /** 新檔案預設誰看得到（可以管理的人才有；杜杜龍 2026-12-22）。 */
  defaults?: LockerDefaults;
};
export type LockerView = { locker: LockerInfo; /** 目前資料夾（null＝儲存櫃最上層）與一路往上的資料夾（由上到下）。 */ folder: LockerFolder | null; crumbs: { id: string; name: string; path?: string | null }[]; folders: LockerFolder[]; items: LockerItem[]; /** 這一層底下所有子資料夾（不論幾層）裡的檔案，新的在前；照片、影片等分類標籤會一起列出（「全部」不列，杜杜龍 2026-12-12）。folderName＝所在的資料夾。 */ deepItems?: (LockerItem & { folderName?: string })[]; /** 這位會員儲存櫃的網址路徑、網址名稱，與「Line儲存櫃」相簿的路徑（/album/ 後面的部分；算不出來為 null）。 */ lockerPath: string | null; /** true＝lockerPath 是會員編號網址（TW9475831/LINE，前面不加 /finder）。 */ byCode?: boolean; lockerSlug: string; rootPath: string | null };
/** 儲存櫃搜尋（杜杜龍 2026-12-12）：own＝只搜目前這個儲存櫃（預設）；all＝全網站這個人看得到的儲存櫃。 */
export type LockerSearchScope = "own" | "all";
export const LOCKER_SEARCH_SCOPE_LABEL: Record<LockerSearchScope, string> = { own: "只搜這個儲存櫃", all: "全網站的儲存櫃" };
/** 搜尋到的檔案：多帶是誰的儲存櫃、在哪個資料夾；文字檔內容符合時帶一小段內容。 */
export type LockerSearchHit = LockerItem & { ownerName: string; folderName: string; snippet?: string };
export type LockerSearch = { /** 這次實際用的範圍（沒指定＝會員記住的選擇）。 */ scope: LockerSearchScope; items: LockerSearchHit[]; /** 目前這個儲存櫃裡名稱符合的資料夾。 */ folders: LockerFolder[]; /** 結果超過 200 筆，只列最新的 200 筆。 */ more: boolean };
/** 用會員編號網址找儲存櫃（/TW9475831/LINE）：owner＝找到的會員；夫妻共用編號時 choose 列出兩位（code＝TW9475831-1）。 */
export type LockerByCode = { owner: string | null; folderId: string; choose: { code: string; name: string }[] };
/**
 * 檔案頁「資訊」分頁的詳細資訊（杜杜龍 2026-12-22「依據不同檔案類型，盡可能顯示常見的檔案資訊」）：打開「資訊」分頁才讀（GET /locker/item/:id/facts，core/file-facts.ts），
 * 只讀檔頭幾小段、不下載整個檔案；讀不到的欄位不會有。畫面怎麼排在 mobile 的 features/locker/file-facts.ts。
 */
/**
 * 從視頻號帶進來的原始資料（杜杜龍 2026-12-22）。只收一般資料；技術資料（頭像網址、縮放版本、場景碼、畫質版本…）一律不收。
 * counts＝讚、愛心、轉發、留言（下載當時的數字）；extra＝其他一般欄位（例如「廣告：否」），繁星捕手以後多給欄位會自動出現。
 */
export type FileOrigin = { from: string; url: string; caption?: string; author?: string; /** 台灣時間 YYYY-MM-DD HH:mm:ss */ publishedAt?: string; tags?: string[]; counts?: [string, string][]; extra?: [string, string][] };
export type FileFacts = {
  /** 視頻號連結下載成的影片才有。 */
  origin?: FileOrigin;
  /** 怎麼存進來的：從 LINE 傳來、微信傳來、在 App 上傳。 */
  via?: "line" | "wechat" | "upload";
  /** 照片、影片的像素寬高（檔案本身沒記時從檔頭量）。 */
  width?: number;
  height?: number;
  /** 影片：每秒幾張、影像編碼。 */
  fps?: number;
  video?: string;
  /** 影片、聲音：聲音編碼、聲道數、取樣率（赫茲）、位元率（每秒千位元）。 */
  audio?: string;
  channels?: number;
  sampleRate?: number;
  kbps?: number;
  /** 存進來時壓縮過：原本的大小（位元組）。 */
  bytesBefore?: number;
  /** 文件、簡報：頁數、紙張或投影片大小（公分）、檔案裡記的最後修改日期（YYYY-MM-DD，台灣時間）。 */
  pages?: number;
  pageCm?: [number, number];
  savedAt?: string;
  /** 試算表的工作表數。 */
  sheets?: number;
  /** 純文字與文件的字數（不算空白）、純文字的行數。 */
  chars?: number;
  lines?: number;
  /** 壓縮檔：裡面有幾個檔案、解開後多大（位元組）。 */
  files?: number;
  unzipped?: number;
};
/** 單一檔案頁（/f/編號）。 */
export type LockerItemPage = { item: LockerItem; ownerName: string; folderName: string; can: { edit: boolean }; /** 這個人能不能進整個儲存櫃（不行就不顯示「看更多」）。 */ canOpenLocker: boolean; /** 觀看人數（含這一次；杜杜龍 2026-12-21 顯示在標題右邊）。 */ views?: number; /** 這次是靠單一檔案分享連結（?t=分享碼）才看得到（杜杜龍 2026-12-16）：畫面改成分享專用的展示頁。 */ viaShare?: boolean; /** 上傳者的邀請碼（沒登入的人按「邀請」分享出去時沿用，杜杜龍 2026-12-16）；沒有＝null。 */ uploaderInvite?: string | null; /** 看的人就是上傳者本人（只有他能下載影片、照片、音檔，杜杜龍 2026-12-16）。 */ isUploader?: boolean; /** AI 逐字稿（杜杜龍 2026-12-16）：沒開過＝null；關掉時看的人拿不到（只有上傳者看得到狀態）。 */ transcript?: import("./transcribe.ts").LockerTranscript | null; /** 逐字稿的 AI 摘要（杜杜龍 2026-12-17）：看得到這一頁的人都拿得到，含訪客；不受「啟用逐字稿」開關影響。沒有＝不帶。 */ transcriptSummary?: string; /** 視頻號的原始說明，放在「摘要」分頁（杜杜龍 2026-12-22）。 */ sourceSummary?: string; /** 上傳者今天的逐字稿分鐘數（只有上傳者本人拿得到）。 */ transcribeQuota?: import("./transcribe.ts").TranscribeQuota; /** YouTube 影片永久保存的聲音檔網址（有才給）：手機縮小畫面時播放器改用它出聲（杜杜龍 2026-12-17）。 */ bgAudio?: string; /** 乾淨世界影片的串流網址（杜杜龍 2026-12-23，有才給）：用全站播放器播。 */ stream?: string; /** 檔案總管的檔案才有（杜杜龍 2026-12-19）：品牌、版本、哪裡在用。 */ library?: import("./files.ts").FileDetail; /** 簡報、文件、PDF 每一頁的文字＋插圖讀出的字（「逐字稿」分頁；杜杜龍 2026-12-19）。 */ docText?: import("./files.ts").DocText; /** 個人頻道檔案貼的標籤（杜杜龍 2026-12-21；檔案總管的檔案在 library 裡）。 */ tags?: { id: string; name: string }[] };

/** 「我」頁 Line儲存櫃格子的狀態。 */
export type LockerMine = {
  /** 伺服器有沒有設定好 LINE 官方帳號的金鑰（沒有＝功能還沒開通）。 */
  configured: boolean;
  /** 已綁定 LINE，但那個 LINE 帳號還不是官方帳號好友（杜杜龍 2026-12-22）：最上面紅框提醒＋加好友。 */
  lineNotFriend?: boolean;
  /** 解除綁定過、而且 LINE 仍是官方帳號好友（杜杜龍 2026-12-16）：綁定畫面直接從第 2 步「取連結」開始。 */
  lineFriend?: boolean;
  /** 自己的獎銜能不能擁有儲存櫃（預設白金以上）。 */
  eligible: boolean;
  /** 會員中心這次沒回應、還不知道資格（杜杜龍 2026-12-18）：這時 eligible 是 false，但畫面不可以顯示「不符合資格」，要顯示讀取中並自動再問。 */
  eligibleUnsure?: boolean;
  minRankName: string;
  /** 已經看過目前這一版的使用規則（沒看過＝先顯示規則）。 */
  termsOk?: boolean;
  /** 已綁定的 LINE 帳號（可能不只一個）。 */
  lines: { lineName: string; boundAt: string }[];
  /** 創辦人（王儷凱）：LINE 綁定永久不可改，「解除 LINE 綁定」灰色不能按（杜杜龍 2026-12-20）。 */
  bindLocked?: boolean;
  /** 自己的儲存櫃（還沒建立＝null；符合資格的人打開這一格就會自動建立）。 */
  locker: LockerInfo | null;
  /** 加官方帳號好友的網址（有設定才有）。 */
  addFriendUrl: string | null;
  /** 會員編號確認過了沒（第一次使用要先確認或填寫；沒有自己的儲存櫃＝不用確認）。 */
  codeOk?: boolean;
  /** 我的儲存櫃網址路徑（TW9475831/LINE；會員中心查不到編號＝null）。開頭那段就是要傳給 LINE 綁定的會員編號。 */
  codePath?: string | null;
  /** 還沒處理的綁定申請（有人在 LINE 傳了我的會員編號；我按「是我」才綁定，杜杜龍 2026-12-12）。 */
  bindRequests?: { id: string; chat: "line"; chatName: string; createdAt: string }[];
};

/** 後台：每位會員的空間統計。 */
export type LockerStatRow = { ownerSub: string; ownerName: string; centerLabel: string; visibility: LockerVisibility; bytes: number; saved: number; counts: Record<LockerKind, number>; members: number; lineBound: boolean; lastAt: string | null; /** 容量上限（GB；0＝不限）與來源：override＝特殊指定、tier＝依獎銜、none＝沒有對應一級（不開放）、unknown＝會員中心這次沒有回答。 */ quotaGb?: number; quotaSource?: "override" | "tier" | "none" | "unknown"; quotaNote?: string };
export type LockerStats = { configured: boolean; rows: LockerStatRow[]; totalBytes: number; inbox: { pending: number; fail: number } };

/** 檔名／類型 → 四種內容之一（不是照片也不是影片的全部算檔案）。 */
export function lockerKindOf(mime: string, name: string): Exclude<LockerKind, "link"> {
  const m = mime.toLowerCase();
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(name)?.[1] ?? "").toLowerCase();
  if (m.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "avif", "heic", "heif", "gif"].includes(ext)) return "image";
  if (m.startsWith("video/") || ["mp4", "mov", "m4v", "webm", "avi", "mkv", "3gp"].includes(ext)) return "video";
  return "file";
}

/**
 * 音檔（杜杜龍 2026-12-12）：儲存櫃的「音檔」分類標籤用。資料庫裡音檔仍存成「檔案」（kind＝file），畫面依類型／副檔名分出來。
 * 副檔名：mp3、m4a、aac、wav、flac、ogg、oga、opus、wma、amr、aiff、aif、caf、weba、mid、midi（或類型是 audio/ 開頭）。
 */

export const LOCKER_AUDIO_LABEL = "音檔";
export function isLockerAudio(it: { kind: string; mime: string; name: string }): boolean {
  if (it.kind !== "file") return false;
  return fileTypeOf(it.name, it.mime) === "audio"; // 和檔案下載同一份副檔名（contract/files.ts）
}

/** 是不是視頻號（微信）的影片連結：weixin.qq.com/sph/編號。貼進雲頻道會自動下載成影片（杜杜龍 2026-12-22，core/locker-grab.ts）。 */
export function isSphUrl(url: string | null | undefined): boolean {
  try {
    const u = new URL(url ?? "");
    return /^https?:$/.test(u.protocol) && u.hostname.toLowerCase() === "weixin.qq.com" && /^\/sph\/[\w-]{4,60}\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

/**
 * 儲存櫃的連結如果是 YouTube 影片，回傳影片編號（杜杜龍 2026-12-16：大影片放自己的 YouTube，連結存進儲存櫃後要像影片一樣有縮圖、可以直接播）。
 * 認得 youtu.be/編號、youtube.com/watch?v=、/shorts/、/live/、/embed/。不是 YouTube 影片回 null。
 */
export function lockerYoutubeId(it: { kind: string; url?: string | null }): string | null {
  if (it.kind !== "link" || !it.url) return null;
  try {
    const u = new URL(it.url);
    const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
    const ok = (v: string | null | undefined) => (v && /^[\w-]{6,20}$/.test(v) ? v : null);
    if (host === "youtu.be") return ok(u.pathname.split("/")[1]);
    if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
    return ok(u.searchParams.get("v")) ?? ok(/\/(?:shorts|embed|live)\/([\w-]{6,20})/.exec(u.pathname)?.[1]);
  } catch {
    return null;
  }
}
/** YouTube 影片的縮圖網址。 */
export const youtubeThumbUrl = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** 從一段文字裡找出網址（LINE 文字訊息）：http(s) 開頭，去掉結尾的標點。最多 10 個。 */
export function extractUrls(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/https?:\/\/[^\s<>"'，。、）)】」』]+/gi)) {
    const u = m[0].replace(/[.,;:!?。，；：！？]+$/, "");
    try {
      const p = new URL(u);
      if (p.hostname.includes(".") && !out.includes(p.href)) out.push(p.href);
    } catch {
      /* 不是網址 */
    }
    if (out.length >= 10) break;
  }
  return out;
}

/** 設定 › LINE 綁定狀況的一列（杜杜龍 2026-12-15）：numberOwn＝這位會員有沒有自己輸入過會員編號；founder＝創辦人（綁定不能被別人改掉）。 */
export type LineBindRow = { memberSub: string; memberName: string; lineName: string; boundAt: string; numberOwn: boolean; founder: boolean; items: number; lastAt: string | null };

/** 設定 › LINE 收回設定：聊天室下方選單（圖文選單）的狀態（杜杜龍 2026-12-16）。 */
export type LineMenuStatus = { ok: boolean; pending: boolean; at: string | null; error: string | null; buttons: string[]; imageUrl: string; /** 已綁定的人看到的選單（第一格容量統計）。 */ boundButtons: string[]; boundImageUrl: string };

/**
 * 「自訂」權限的條件（杜杜龍 2026-12-17；只有網頁／App 可以設定，LINE 不提供）：符合任何一項就看得到。
 * members＝所有寰宇行動大學會員（登入就算）；minRank＝這個獎銜以上；centers＝這些中心的會員（中心名稱以中央清單為準）；people＝指定的會員。
 */
/**
 * 「誰看得到」的圖示（表情符號）：LINE 卡片與 App「誰看得到」面板用同一份，兩邊長得一樣（杜杜龍 2026-12-21）。
 * sameCenter／sameAmg＝App 多出來的兩個快捷選項（存成「自訂」條件）。
 */
export const LOCKER_LEVEL_EMOJI: Record<LockerLevel, string> = { public: "🌏", link: "🔗", team: "👥", platinum: "🎖️", private: "🔒", custom: "🔑" };
export const LOCKER_PRESET_EMOJI = { sameCenter: "🏢", sameAmg: "🤝" } as const;
export type LockerRule = { members?: boolean; minRank?: string; centers?: string[]; people?: { sub: string; name: string }[]; /** 和主人相同中心的會員（杜杜龍 2026-12-21）。 */ sameCenter?: boolean; /** 和主人相同會後會小組的會員（杜杜龍 2026-12-21）。 */ sameAmg?: boolean };
export const LOCKER_RULE_MAX_CENTERS = 30;
export const LOCKER_RULE_MAX_PEOPLE = 50;
/** 整理使用者送來或資料庫裡的自訂條件（格式不對的欄位直接丟掉）。 */
export function cleanLockerRule(v: unknown): LockerRule {
  let o: unknown = v;
  if (typeof v === "string") {
    try {
      o = JSON.parse(v);
    } catch {
      o = null;
    }
  }
  if (!o || typeof o !== "object") return {};
  const r = o as Record<string, unknown>;
  const out: LockerRule = {};
  if (r.members === true) out.members = true;
  if (r.sameCenter === true) out.sameCenter = true;
  if (r.sameAmg === true) out.sameAmg = true;
  if (typeof r.minRank === "string" && r.minRank.trim() && r.minRank !== "none") out.minRank = r.minRank.trim().slice(0, 40);
  const centers = [...new Set((Array.isArray(r.centers) ? r.centers : []).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 60)).filter(Boolean))].slice(0, LOCKER_RULE_MAX_CENTERS);
  if (centers.length) out.centers = centers;
  const seen = new Set<string>();
  const people: { sub: string; name: string }[] = [];
  for (const x of Array.isArray(r.people) ? r.people : []) {
    const sub = typeof (x as { sub?: unknown })?.sub === "string" ? (x as { sub: string }).sub.trim().slice(0, 80) : "";
    if (!sub || seen.has(sub) || people.length >= LOCKER_RULE_MAX_PEOPLE) continue;
    seen.add(sub);
    people.push({ sub, name: String((x as { name?: unknown }).name ?? "").trim().slice(0, 40) });
  }
  if (people.length) out.people = people;
  return out;
}
export const lockerRuleEmpty = (r: LockerRule): boolean => !r.members && !r.sameCenter && !r.sameAmg && !r.minRank && !r.centers?.length && !r.people?.length;
/** 看的人的身分（伺服器算好）：sub、所屬中心（整理過的鍵）、符合哪些獎銜門檻。 */
export type LockerViewer = { sub: string; centers: string[]; ranks: string[]; /** 和這個儲存櫃主人同一個中心（伺服器照主人算）。 */ sameCenter?: boolean; /** 和這個儲存櫃主人同一個會後會小組。 */ sameAmg?: boolean };
/** 條件裡有沒有「相同中心／相同會後會小組」（要另外問中央主人的中心與小組）。 */
export const ruleNeedsOwner = (r: LockerRule): boolean => !!(r.sameCenter || r.sameAmg);
const ruleCenterKey = (label: string) => label.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
/** 這個人符合自訂條件嗎（符合任何一項就算；沒登入一律不符合）。 */
export function ruleAllows(rule: LockerRule, who: LockerViewer | null | undefined): boolean {
  if (!who) return false;
  if (rule.members) return true;
  if (rule.sameCenter && who.sameCenter) return true;
  if (rule.sameAmg && who.sameAmg) return true;
  if (rule.minRank && who.ranks.includes(rule.minRank)) return true;
  if (rule.centers?.some((c) => who.centers.includes(ruleCenterKey(c)))) return true;
  return !!rule.people?.some((p) => p.sub === who.sub);
}
/** 自訂條件的一句話說明（rankName＝獎銜代碼換成名稱）。 */
export function lockerRuleText(rule: LockerRule, rankName: (code: string) => string = (c) => c): string {
  const parts: string[] = [];
  if (rule.members) parts.push("所有會員");
  if (rule.sameCenter) parts.push("相同中心");
  if (rule.sameAmg) parts.push("相同會後會小組");
  if (rule.minRank) parts.push(`${rankName(rule.minRank)}以上`);
  if (rule.centers?.length) parts.push(rule.centers.length > 2 ? `${rule.centers.slice(0, 2).join("、")}等 ${rule.centers.length} 個中心` : rule.centers.join("、"));
  if (rule.people?.length) parts.push(`指定 ${rule.people.length} 位會員`);
  return parts.join("、") || "還沒有指定任何人（只有自己）";
}

/** LINE 大檔案的專屬連結 /f/L訊息編號 在等存好時讀的狀態（杜杜龍 2026-12-20）：saving＝還在存、done＝存好（itemId）、dup＝之前存過、fail＝沒存成功、missing＝找不到這則。 */
export type LineWaitView = { status: "saving" | "done" | "dup" | "fail" | "missing"; itemId?: string; message?: string };
