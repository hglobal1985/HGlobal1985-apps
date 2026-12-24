import type { Member } from "@/api/client";
import type { IconName } from "@/ui";
// 純函式（不依賴 react-native），這份總表要能在測試裡直接跑。
import { shareIconNameByUa as shareIconName } from "../../../../../packages/ui/src/ui/share-icon-name.ts";
import { GUARD_PAGE } from "../../../../launch/src/contract/guard.ts";
import { canUsePage } from "../perm/access.ts";

/**
 * 設定頁的「功能總表」（杜杜龍 2026-12-08 選定款 5：搜尋＋常用置頂＋分組清單）——設定頁所有管理功能的唯一來源。
 * 設定頁的分組清單、搜尋、常用，以及各功能頁上方的「同組分頁」都讀這一份；**新增管理功能頁一律加在這裡**（不要再把入口直接寫進設定頁）。
 * 每一項誰看得到（show）照原本的規則，一個字都沒放寬；後端每個請求仍會再檢查權限。
 */
export type SettingsCtx = { member: Member; isWeb: boolean; /** 自己是協助窗口（GET /assist/me）。 */ isHelper: boolean; /** 中央判斷可以指派職務（GET /staff-roles/access）。 */ staff: boolean };
export type SettingsItem = {
  /** 頁面堆疊的路由名稱（app/_layout.tsx 的 Stack.Screen name）。 */
  route: string;
  path: string;
  title: string;
  /** 分頁、常用格子上用的短名（四個字以內）。 */
  short: string;
  subtitle: string;
  icon: IconName;
  /** 搜尋用的其他說法（空白分隔）。 */
  words?: string;
  /** 合併成同一個入口的「家族」（FAMILIES 的鍵；杜杜龍 2026-12-16 後台整併）：同組分頁只佔一格，點進去上方再有家族分頁。 */
  fam?: string;
  /** 頁面在別的網站（例如會員中心）：點了直接開這個網址。這種項目自成一組、沒有自己的頁面檔，也不登記權限總表（那邊的網站自己管權限）。 */
  url?: string;
  show: (x: SettingsCtx) => boolean;
};
export type SettingsGroup = { key: string; /** 屬於哪一個大類（SETTINGS_SECTIONS 的鍵）。 */ section: string; title: string; icon: IconName; items: SettingsItem[] };

const sup = (x: SettingsCtx) => x.member.titles.includes("超級管理員");
/** 總部：超級管理員與總部秘書。 */
const hq = (x: SettingsCtx) => sup(x) || x.member.titles.includes("總部秘書");
const reviewer = (x: SettingsCtx) => !!x.member.reviewer;
const stats = (x: SettingsCtx) => !!x.member.canViewStats;
const item = (route: string, title: string, short: string, icon: IconName, subtitle: string, show: SettingsItem["show"], words?: string, fam?: string): SettingsItem => ({ route, path: `/${route.replace(/\/index$/, "")}`, title, short, subtitle, icon, show, words, fam });

/**
 * 合併入口（杜杜龍 2026-12-16「全部一次開發執行到位」後台整併 C）：同一個家族的幾頁在同組分頁只佔一格（名稱用家族的），
 * 點進去後上方第二排是家族分頁。這個人在家族裡只看得到一頁時，就直接用那一頁自己的名字（例如會長只看到「小編管理」）。
 */
export const FAMILIES: Record<string, { title: string; short: string; icon: IconName }> = {
  owner: { title: "負責人指派", short: "負責人", icon: "git-network-outline" },
  space: { title: "額度與空間", short: "額度與空間", icon: "cloud-outline" }, // 2026-12-24 加「額度與花費」放第一個； 2026-12-22：加了「全站統計總覽」後統計與容量超過 5 格，儲存空間＋沒在用的合成一格
  roles: { title: "職務與權限", short: "職務權限", icon: "key-outline" },
  lockerQuota: { title: "儲存櫃資格與容量", short: "資格與容量", icon: "ribbon-outline" },
  trBatch: { title: "逐字稿批次", short: "逐字稿批次", icon: "albums-outline" },
  trAudio: { title: "逐字稿聲音檔", short: "聲音檔", icon: "logo-youtube" },
  lockerMembers: { title: "儲存櫃會員", short: "儲存櫃會員", icon: "pie-chart-outline" },
  algo: { title: "推薦演算法", short: "推薦演算法", icon: "pulse-outline" }, // Line雲端頻道動態牆＋首頁短影音的推薦設定（2026-12-21）
  trial: { title: "預覽與介面樣式", short: "預覽與介面", icon: "flask-outline" }, // 預覽版與功能開關＋介面樣式（2026-12-22）
  notices: { title: "通知設定", short: "通知設定", icon: "notifications-outline" }, // 通知寄送設定＋主動提醒（2026-12-23）
  fileTags: { title: "檔案標籤", short: "檔案標籤", icon: "pricetags-outline" }, // 分類圖片＋標籤圖示與網址＋標籤申請（2026-12-21）
};
export type TabEntry = { key: string; title: string; short: string; icon: IconName; path: string; items: SettingsItem[] };
/** 把一串功能依家族合併成分頁格（順序照第一次出現）。 */
export function tabEntries(items: SettingsItem[]): TabEntry[] {
  const out: TabEntry[] = [];
  const byFam = new Map<string, TabEntry>();
  for (const i of items) {
    const f = i.fam ? FAMILIES[i.fam] : undefined;
    if (!f) {
      out.push({ key: i.path, title: i.title, short: i.short, icon: i.icon, path: i.path, items: [i] });
      continue;
    }
    const e = byFam.get(i.fam!);
    if (e) e.items.push(i);
    else {
      const n: TabEntry = { key: `fam:${i.fam}`, title: f.title, short: f.short, icon: f.icon, path: i.path, items: [i] };
      byFam.set(i.fam!, n);
      out.push(n);
    }
  }
  return out.map((e) => (e.items.length === 1 ? { ...e, key: e.items[0]!.path, title: e.items[0]!.title, short: e.items[0]!.short, icon: e.items[0]!.icon } : e));
}

/**
 * 大類（杜杜龍 2026-12-17「設定愈來愈亂，請優化、整合、分類」）：設定頁的「全部功能」先分成六大類，每一類底下再列各組。
 * 順序＝使用頻率：每天要處理的在最上面，系統設定與只能看的規則在最下面。
 */
export const SETTINGS_SECTIONS: { key: string; title: string }[] = [
  { key: "daily", title: "日常處理" },
  { key: "people", title: "會員與人員" },
  { key: "content", title: "課程內容" },
  { key: "ai", title: "AI 與逐字稿" },
  { key: "line", title: "LINE 與儲存櫃" },
  { key: "system", title: "系統與統計" },
];

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    key: "pay",
    section: "daily",
    title: "報名與審核",
    icon: "receipt-outline",
    items: [
      item("admin/orders/index", "報名審核", "報名審核", "receipt-outline", "審核報名後開通、看全部報名紀錄", reviewer, "開通 審核 報名"),
      item("admin/reg-stats", "報名人數統計", "報名統計", "bar-chart-outline", "所有課程的報名人數總覽：每月趨勢、各中心、各課程、報名方式、時段，用圖表一眼看懂", (x) => x.member.role === "admin", "報表 統計 人數 圖表 報名"),
    ],
  },
  {
    key: "inbox",
    section: "daily",
    title: "留言檢舉",
    icon: "flag-outline",
    items: [
      item("admin/comments", "留言檢舉", "留言檢舉", "flag-outline", "處理被檢舉的留言", (x) => x.member.role === "admin", "留言 檢舉"),
    ],
  },
  {
    key: "assist",
    section: "daily",
    title: "我負責的會員",
    icon: "people-outline",
    items: [
      item("admin/assist-members", "我負責的會員", "負責會員", "people-outline", "協助窗口：查看並代為修改負責範圍內會員的基本資料", (x) => x.isHelper, "會員 資料 代改"),
    ],
  },
  {
    key: "people",
    section: "people",
    title: "人員與權限",
    icon: "people-outline",
    items: [
      item("admin/assist", "協助窗口管理", "協助窗口", "git-network-outline", "指定誰負責哪個中心、上手鑽石、上手白金、會後會小組，合併不同寫法", sup, "窗口 上手 負責人", "owner"),
      item("admin/reviewer-rules", "審核人員", "審核人員", "shield-checkmark-outline", "依相同中心、會後會小組、上手白金、上手鑽石指定誰審核報名，每組可以多位", sup, "審核 審核員 窗口 上手 會後會 中心", "owner"),
      item("admin/staff-roles", "會員職務指派", "職務指派", "key-outline", "依中心或姓名找會員，直接修改會員中心的職務", (x) => x.staff, "職務 權限 會長 秘書 審核員", "roles"),
      item("admin/editors", "小編管理", "小編管理", "people-circle-outline", "指派同中心的會員協助編輯課程與章節", (x) => !!x.member.courseRights?.manageEditors /* 同 lib/roles 的 canManageEditors */, "小編 編輯", "roles"),
      item("admin/perms", "功能權限設定", "功能權限", "shield-checkmark-outline", "總覽每個設定功能頁開放給誰、哪些元素被隱藏；實際設定在各頁右上角的「編輯」", sup, "權限 分配 身分 開放 隱藏 編輯", "roles"),
      item("admin/content-gate", "非寰宇可瀏覽內容", "非寰宇內容", "eye-off-outline", "訪客與非寰宇會員只能用安麗公司、安麗品牌館與官方資源、寰宇文化、美力之星；其他鎖住並寫原因", sup, "寰宇 非寰宇 訪客 權限 瀏覽 限制 安麗"),
    ],
  },
  {
    key: "sharers",
    section: "people",
    title: "人名簿",
    icon: "id-card-outline",
    items: [
      item("admin/people-book", "人名簿", "人名簿", "id-card-outline", "所有人的名字、職稱、獎銜、中心、大頭照集中管理；可搜尋、篩選缺資料的人，也能用試算表批次匯出匯入", sup, "人名簿 人名 名字 職稱 大頭照 照片 上台者 上手 基本資料 試算表 匯入 匯出 Excel"),
      item("admin/sharers", "分享者與會員綁定", "分享者綁定", "ribbon-outline", "講師綁定會員後：本人免審核看自己的課、課程頁出現「我的上台」", sup, "講師 分享者 人物 照片 改名 上台"),
      item("admin/account-merge", "會員帳號合併", "帳號合併", "git-merge-outline", "同一個人有兩個帳號（例如先用 Google、後來用 LINE）時併成一個；合併後不能復原", sup, "合併 帳號 重複 兩個帳號 LINE Google Apple 登入方式 同一個人"),
      item("admin/couples", "夫妻管理", "夫妻管理", "heart-outline", "上手白金、上手鑽石自動顯示夫妻二人；綁定、解除、名字先後、簡稱", sup, "夫妻 配偶 上手 白金 鑽石 簡稱"),
      item("admin/name-rules", "人名關聯規則", "人名關聯", "finger-print-outline", "輸入人名時跳出關聯詞的判斷規則（字面、同音字、錯字，只能看），以及手動設定的特殊關聯詞（例：王老師＝王儷凱＝Tracy）", sup, "人名 名字 關聯詞 同音 錯字 諧音 別名 暱稱 英文名 例外 特殊"),
    ],
  },
  {
    key: "reward",
    section: "people",
    title: "會員獎勵",
    icon: "trophy-outline",
    items: [
      item("admin/achievements", "徽章任務設定", "徽章任務", "trophy-outline", "依分類新增、修改所有徽章任務", sup, "徽章 成就 任務"),
      item("admin/list-unlocks", "清單解鎖設定", "清單解鎖", "list-outline", "每位會員一開始能建幾份清單，完成指定成就再多解鎖幾份", sup, "清單 解鎖"),
    ],
  },
  {
    key: "tags",
    section: "content",
    title: "課程與分類",
    icon: "pricetags-outline",
    items: [
      item("admin/keywords", "關鍵字管理", "關鍵字", "pricetags-outline", "集中新增、改名、刪除課程的分類、系列、場地", sup, "分類 系列 場地 關鍵字"),
      item("admin/series-cards", "系列卡", "系列卡", "albums-outline", "列出所有系列卡（含只有一張卡、首頁會直接打開那張卡的系列），點進系列頁管理設定，或直接改封面", sup, "系列 系列卡 封面 EDM 輪播 相簿 單卡"),
      item("admin/list-rules", "課程排序與條件", "課程排序", "swap-vertical-outline", "全部課程的排序優先順位、卡片緞帶文字與顏色", sup, "排序 緞帶 順序"),
      item("admin/short-rules", "教材自動分類規則", "自動分類", "git-branch-outline", "短片自動判斷（片長門檻、重新掃描）、短片類／主題類清單", sup, "短片 分類 規則"),
      item("admin/short-links", "短網址", "短網址", "link-outline", "集中設定分類、系列、中心的短網址與課程專屬網址", sup, "網址 連結"),
    ],
  },
  {
    key: "sync",
    section: "content",
    title: "匯入同步",
    icon: "sync-outline",
    items: [
      item("admin/youtube-syncs", "同步影片清單", "影片清單", "albums-outline", "貼上 YouTube 或乾淨世界的播放清單網址，自動判斷來源，把新影片匯成教材", sup, "YouTube 乾淨世界 影片 匯入 播放清單"),
      item("admin/video-dups", "重複影片", "重複影片", "copy-outline", "清單同步照樣上架，但和站上別的影片是同一支：由你決定合併、保留哪一邊，或兩支都保留", sup, "重複 影片 合併 去重 YouTube 乾淨世界"),
      item("admin/drive-syncs", "同步雲端資料夾", "雲端資料夾", "folder-open-outline", "貼上 Google 雲端資料夾連結，按同步把檔案一個個匯成教材（每週也會自動同步）", sup, "Google 雲端 Drive 匯入 檔案"),
      item("admin/page-syncs", "同步網頁檔案", "網頁檔案", "globe-outline", "貼上官方網頁的網址，把那一頁的檔案（PDF、簡報…）加成教材放進「附件」分頁（每週也會自動檢查有沒有新檔案）", sup, "網頁 官網 PDF 年度報告 匯入 檔案 下載 自動"),
      item("admin/source-lab", "影片來源測試", "來源測試", "flask-outline", "短期測試：貼乾淨世界影片網址，試試看能不能用行動大學播放器播放（不會存進課程）", sup, "乾淨世界 影片 測試 播放器"),
    ],
  },
  {
    key: "look",
    section: "content",
    title: "圖片與外觀",
    icon: "images-outline",
    items: [
      item("admin/brand-logos", "品牌 Logo", "品牌 Logo", "images-outline", "上傳品牌 logo、選底圖或底色，並對應分類，課程與清單卡可用它當封面", sup, "品牌 logo 封面"),
      item("admin/file-cats", "分類圖片", "分類圖片", "folder-outline", "檔案下載「分類」資料夾的圖片與底色；分類名稱照課程分類自動同步", sup, "分類 圖片 標籤 檔案下載 資料夾", "fileTags"),
      item("admin/file-tag-links", "檔案標籤圖示與網址", "標籤網址", "pricetags-outline", "檔案下載的品牌、分類：代表圖示 emoji、永久網址 /tag/編號、自訂短網址", sup, "標籤 圖示 emoji 短網址 永久網址 tag 品牌 分類 檔案下載", "fileTags"),
      item("admin/tag-requests", "標籤申請", "標籤申請", "pricetags-outline", "管理員申請新增的品牌／分類標籤，按通過就新增", sup, "標籤 申請 審核 品牌 分類", "fileTags"),
      item("admin/list-cover-bgs", "清單封面底圖", "清單底圖", "albums-outline", "上傳「我的最愛」文字封面可選的底圖，清單名稱會自動放大並加光暈", sup, "清單 封面 底圖"),
      item("admin/thumbnails", "Cloudflare即時縮圖", "即時縮圖", "image-outline", "手機小螢幕的卡片縮圖即時縮小，設定所有縮圖選項與試算", sup, "縮圖 圖片 尺寸 額度 Cloudflare"),
    ],
  },
  {
    key: "ai",
    section: "ai",
    title: "AI 與搜尋",
    icon: "sparkles-outline",
    items: [
      item("admin/ai-models", "AI 中心", "AI 中心", "sparkles-outline", "一鍵切換 Claude／Cloudflare 免費模式、AI 每日用量上限、Claude 投入程度與用量、各項 AI 工作用的模型", sup, "AI 模型 Claude Cloudflare 切換 花費 逐字稿 投入程度 每日 上限 額度 付費"),
      item("admin/ai-text", "AI 辨識與整理", "辨識整理", "document-text-outline", "EDM 與照片辨識的進度、優先順序與開關，以及 EDM 文字要整理成哪些欄位", sup, "EDM 辨識 OCR 文字辨識 進度"),
      item("admin/search-settings", "搜尋與 AI 設定", "搜尋設定", "git-compare-outline", "語意搜尋（AI）、同音、打錯字的參數與建議值，含搜尋關聯詞", sup, "搜尋 關聯詞 同音 錯字"),
      item("admin/cover-ai", "AI 挑封面", "AI 挑封面", "sparkles-outline", "AI 從每支影片抽格評分、自動挑封面（字卡加分、前 5 名 5 選 1），可調抽幾格、各項比重、每天上限，看進度與最近結果", sup, "封面 縮圖 影格 AI 挑選 youtube mux 影片 字卡 5選1"),
    ],
  },
  {
    key: "transcribe",
    section: "ai",
    title: "逐字稿與字幕",
    icon: "mic-outline",
    items: [
      item("admin/media-tr", "逐字稿批次", "逐字稿批次", "albums-outline", "把課程裡的聲音檔、影片、YouTube 整批轉成逐字稿：選系列／中心／課程開始、看哪些做完哪些還沒、即時進度、今天的額度、需付費當天做完", sup, "逐字稿 批次 語音 辨識 轉文字 Whisper 全站 系列 中心 進度 額度 上限 付費", "trBatch"),
      item("admin/media-tr-settings", "逐字稿批次設定", "批次設定", "cash-outline", "逐字稿批次的設定：每月最多多花多少、逐字稿用每日上限的幾成、YouTube 每天幾支、同時轉幾段、常出現的專有名詞", sup, "逐字稿 批次 設定 費用 免費額度 付費 上限 每月 YouTube 專有名詞 Whisper", "trBatch"),
      item("admin/glossary", "逐字稿詞庫", "詞庫", "book-outline", "專有名詞、人名、產品、品牌的標準寫法與常見錯字：逐字稿與字幕自動換成標準寫法，新增後已轉好的逐字稿馬上套用。", sup, "逐字稿 詞庫 專有名詞 錯字 人名 產品 品牌 健康 校正 字幕"),
      item("admin/tr-edits", "逐字稿改錯字審核", "改錯字審核", "create-outline", "會員幫忙改的逐字稿錯字在這裡審核：AI 先找出哪些是專有名詞，杜杜龍決定要不要採用、哪些詞加進詞庫；通過才會更新逐字稿。", sup, "逐字稿 改錯字 審核 建議 校對 詞庫 會員 錯字"),
      item("admin/transcribe-quota", "AI 逐字稿額度", "逐字稿額度", "mic-outline", "影片、音檔的 AI 逐字稿：各獎銜每天可以轉幾分鐘、年資每多一年加幾分鐘、指定特殊會員加碼或無限量使用", sup, "Line LINE 儲存櫃 AI 逐字稿 字幕 分鐘 額度 獎銜 年資 加碼 無限 影片 音檔"),
      item("admin/yt-audio", "YouTube 取得聲音", "YouTube 聲音", "logo-youtube", "YouTube 影片的逐字稿：自動取得聲音的外部服務設定（總開關、每天次數上限、檔案大小、下載通行名稱、只取一段、等待再試），可貼網址測試並查看最近的成功與失敗紀錄", sup, "Line LINE 儲存櫃 YouTube 聲音 音檔 MP3 逐字稿 RapidAPI API 金鑰 下載 測試 紀錄 次數", "trAudio"),
      item("admin/tr-audio", "逐字稿音檔容量", "音檔容量", "pie-chart-outline", "逐字稿用到的聲音檔佔多少雲端空間：永久保存的 YouTube 聲音檔、暫存檔、每月新增、最大的檔案、每小時約佔多少", sup, "逐字稿 音檔 聲音 容量 空間 統計 YouTube 佔用 儲存", "trAudio"),
    ],
  },
  {
    key: "locker",
    section: "line",
    title: "Line儲存櫃",
    icon: "file-tray-full-outline",
    items: [
      item("admin/locker-stats", "會員空間統計", "空間統計", "pie-chart-outline", "每位會員的 Line儲存櫃用了多少空間、各類型幾個，點一下跳到他的儲存櫃；LINE 收訊狀態", sup, "Line LINE 儲存櫃 空間 容量 統計 會員 收訊 webhook", "lockerMembers"),
      item("admin/line-binds", "LINE 綁定狀況", "LINE 綁定", "link-outline", "每位會員綁了哪個 LINE 帳號、什麼時候綁的、存了幾個檔案；還沒綁定的也列出來", sup, "LINE 綁定 帳號 儲存櫃", "lockerMembers"),
      item("admin/locker-quota", "儲存櫃資格與容量", "資格與容量", "ribbon-outline", "誰可以擁有儲存櫃（最低獎銜）、各獎銜的空間上限，可新增或移除獎銜級距，上方預覽會員看到的資格表", sup, "Line LINE 儲存櫃 資格 容量 空間 上限 獎銜 GB 3% 15% 白金 鑽石", "lockerQuota"),
      item("admin/locker-level-bonus", "年資容量獎勵", "年資獎勵", "trending-up-outline", "首次達到每一個年資等級可以多加多少 GB 的儲存櫃容量（預設每升一級＋2GB），每一級都能自訂", sup, "Line LINE 儲存櫃 年資 等級 容量 獎勵 GB 加碼 雲端", "lockerQuota"),
      item("admin/locker-exceptions", "儲存櫃權限例外", "權限例外", "star-outline", "列出「誰看得到」固定不問的會員（寰宇創辦人：LINE 傳來的一律寰宇白金以上），只能看", sup, "Line LINE 儲存櫃 權限 例外 創辦人 王儷凱 白金 誰看得到", "lockerQuota"),
      item("admin/locker-settings", "Line儲存櫃設定", "壓縮設定", "options-outline", "照片與影片的畫質壓縮、單一檔案上限（只對 Line儲存櫃生效）", sup, "Line LINE 儲存櫃 壓縮 畫質 照片 影片 上限 單檔"),
      item("admin/files", "檔案下載管理", "檔案下載", "folder-open-outline", "檔案下載的回收桶（30 天內可還原）、舊檔盤點（把課程裡傳過的檔案收進來、內容一樣的只留一份）、空間統計；給了「可以用」的人就是檔案下載的管理員", sup, "檔案下載 回收桶 還原 盤點 重複 素材 品牌 空間 統計 管理員"),
      item("admin/file-formats", "檔案下載格式", "檔案格式", "document-text-outline", "檔案下載的影片、簡報、文件、圖片各支援哪些副檔名，哪些可以線上看、哪些要下載；音檔不收，只能看", sup, "副檔名 格式 檔案類型 影片 簡報 文件 圖片 音檔 pdf pptx key mp4 下載 預覽"),
    ],
  },
  {
    key: "line",
    section: "line",
    title: "LINE 官方帳號",
    icon: "chatbubbles-outline",
    items: [
      item("admin/line-replies", "LINE 自動回覆", "自動回覆", "chatbubbles-outline", "LINE 官方帳號所有自動回覆的文字（加好友歡迎、綁定教學、聊天、錯誤…）可以修改，另列出依情況組出的回覆規則", sup, "Line LINE 自動回覆 歡迎 加好友 綁定 教學 回覆 文字 機器人"),
      item("admin/line-undo", "LINE 收回設定", "收回設定", "arrow-undo-outline", "LINE 存好的檔案、上架的課表／EDM 幾天內可以按「收回」（預設 30 天）", sup, "Line LINE 收回 撤回 期限 天數 上架 課表 EDM"),
      item("admin/line-menu", "LINE 選單", "LINE選單", "grid-outline", "LINE 聊天室下方選單：還沒綁定（綁定／我的儲存櫃／小編專區）與已綁定（容量統計／我的儲存櫃／小編專區）兩張，狀態與重新設定", sup, "Line LINE 選單 圖文選單 下方選單 綁定 容量統計 小編專區 我的儲存櫃"),
      item("admin/open-guide", "LINE 引導頁", "引導頁", "flower-outline", "在 LINE、Facebook 等 App 裡點行動大學網址時看到的花園大門：三種花園每次隨機出現，這裡可以看淺色、深色與開門動畫，只能看", sup, "Line LINE 引導頁 花園 大門 走進校園 內建瀏覽器 綠櫻桃 紫錐花 白杭菊 菊花"),
    ],
  },
  {
    key: "stats",
    section: "system",
    title: "統計與容量",
    icon: "stats-chart-outline",
    items: [
      item("admin/overview", "全站統計總覽", "總覽", "speedometer-outline", "一頁看懂全站：課程總時數、堂數、會員人數、今日登入、使用人數、觀看次數、按讚、訂閱、留言、報名，每日趨勢與各種排行，可點圖表看數字", stats, "總覽 儀表板 統計 會員 人數 登入 觀看 按讚 訂閱 時數 堂數 趨勢 排行 dashboard"),
      item("admin/stats", "統計分析", "統計分析", "stats-chart-outline", "Mux 免費額度用量、觀看與播放品質統計", stats, "觀看 播放 影片 Mux 額度"),
      item("admin/usage", "使用統計", "使用統計", "analytics-outline", "手機／電腦／平板、iOS／Android、時段與首頁卡片點閱，可交叉統計", stats, "點閱 裝置 時段"),
      item("admin/cloud-usage", "額度與花費", "額度與花費", "wallet-outline", "一頁查全部雲端用量：雲端瀏覽器、雲端伺服器主機、AI 點數、儲存空間、資料庫、寄信、影片流量…各用了多少、免費包含多少、這個月多花多少錢", sup, "額度 用量 花費 費用 帳單 Cloudflare 雲端 瀏覽器 伺服器 主機 容器 AI 點數 R2 D1 Mux Claude 錢", "space"),
      item("admin/storage", "儲存空間管理", "儲存空間", "cloud-outline", "各中心已使用的檔案容量，以及圖片、文件、音檔的佔用比例", sup, "容量 檔案 上傳 壓縮", "space"),
      item("admin/unused-images", "沒人在用的圖與檔案", "沒在用的", "images-outline", "雲端儲存裡已經沒有任何地方在用的封面、EDM、相簿照片、課表，以及沒有課程、檔案總管、雲頻道在用的檔案與以前多存的一份，確定不要可以永久刪除", sup, "沒在用 未使用 清理 刪除 封面 EDM 相簿 照片 課表 空間 檔案 孤兒 重複 多存", "space"),
      item("admin/schedule-progress", "課表上傳進度", "課表進度", "calendar-outline", "各中心每個月有沒有上傳課表、誰還沒上傳，以及歷年紀錄", hq, "課表 上傳 進度 紀錄 中心 月份"),
    ],
  },
  {
    // 用量保全在會員中心（杜杜龍 2026-12-24 在設定頁搜尋「保全」找不到，要求加入口）
    key: "guard",
    section: "system",
    title: "用量保全",
    icon: "shield-checkmark-outline",
    items: [
      { route: "link/guard", path: GUARD_PAGE, url: GUARD_PAGE, title: "用量保全", short: "用量保全", icon: "shield-checkmark-outline", subtitle: "用量異常會寄信給你並自動暫停；點了開會員中心的用量頁", show: sup, words: "保全 用量 花費 費用 暫停 恢復 Cloudflare 會員中心 錢" },
    ],
  },
  {
    key: "share",
    section: "system",
    title: "分享與通知",
    icon: shareIconName(),
    items: [
      item("admin/share-defaults", "分享預設值", "分享預設", shareIconName(), "分享選單的文字、LINE 預覽卡片的標題與備註格式", sup, "分享 LINE 文字"),
      item("admin/quotes", "編輯學習金句", "學習金句", "chatbubble-ellipses-outline", "分享連結時 LINE 預覽卡的說明文字，會隨機抽一則金句", sup, "金句 預覽卡 分享"),
      item("admin/owner-watch", "主動提醒", "主動提醒", "alert-circle-outline", "重複、待合併、待綁定、額度用完、異常：一發生就用站內聊天通知你", sup, "提醒 通知 異常 額度 合併 綁定 錯誤", "notices"),
      item("admin/notice-delivery", "通知寄送設定", "通知寄送", "mail-outline", "每種通知的 Email 立即寄／每日摘要／不寄、夜間勿擾", sup, "通知 Email 推播 勿擾", "notices"),
      item("admin/chat-secretary", "聊天秘書", "聊天秘書", "headset-outline", "指定哪些會員擔任「寰宇總部」聊天秘書（每位會員聊天頁最上面固定的那一列）；可以多位、共用同一個「寰宇總部廣播系統」，秘書彼此看得到是誰傳的，會員看不到", sup, "聊天 秘書 總部 客服 信箱"),
      item("admin/chat-amg-centers", "聊天：會後會優先的中心", "會後會中心", "people-circle-outline", "這些中心的會員打開聊天時，「中心」膠囊一開始就是「會後會」（同一個會後會小組的人）；可以新增、刪除中心", sup, "聊天 會後會 小組 中心 膠囊 預設"),
    ],
  },
  {
    key: "site",
    section: "system",
    title: "全站設定",
    icon: "options-outline",
    items: [
      item("admin/feature-flags", "預覽版與功能開關", "預覽與開關", "flask-outline", "試做中的預覽版固定網址；新功能先關著，決定開給誰（只有我／全部人），反悔不用重新部署", sup, "預覽 測試 開關 試用 新功能 反悔", "trial"),
      item("admin/ui-templates", "介面樣式", "介面樣式", "color-wand-outline", "一鍵更換介面：整站換成另一款樣子，或只換某一個畫面；隨時可以換回原本的，不影響任何資料", sup, "介面 樣式 模板 外觀 UI 更換 主題 換回 新款 試用", "trial"),
      item("admin/app-settings", "APP 數值設定", "APP 數值", "options-outline", "「新」標籤天數、圖片背景模糊、學習紀錄等全站數值", sup, "數值 提醒 新標籤 模糊 學習紀錄"),
      item("admin/space-settings", "Line雲端頻道演算法", "Line雲端頻道", "pulse-outline", "課程首頁「Line雲端頻道」動態牆的推薦規則：按讚、收藏、停留幾秒算有興趣、新內容與熱門加分、隨機推薦比例", sup, "同頻 空間 動態 推薦 演算法 按讚 收藏 興趣 停留", "algo"),
      item("admin/reels-settings", "首頁短影音設定", "首頁短影音", "film-outline", "首頁短影音：每支截取幾秒、每幾支穿插四格、兩種四格怎麼輪流，以及推薦權重（按讚、停留、新鮮度、熱門、探索）", sup, "首頁 短影音 Reels 截取 秒數 四格 推薦 演算法 EDM 課表", "algo"),
      item("admin/reels-tune", "短影音播放頻率", "播放頻率", "options-outline", "四大專區→系列→課程→區塊，每一層調整在短影音出現的多寡（不出現／較少／一般／較多／很多），附影片數與預估佔比", sup, "短影音 播放 頻率 比例 權重 專區 系列 課程 區塊 不出現 安麗品牌館 寰宇", "algo"),
      item("admin/reels-rec", "短影音推薦", "身分推薦", "color-palette-outline", "三種身分（非安麗會員、消費者、經營者）滑 100 支會看到什麼：依品牌、分類、系列、關鍵字調多調少或不出現；AI 關鍵字、影片標籤、試滑看看", sup, "短影音 推薦 身分 身份 非安麗 消費者 經營者 標籤 關鍵字 百格盤 排除 公益 培訓", "algo"),
      item("admin/reels-stats", "短影音成效", "成效", "bar-chart-outline", "哪些短影音最多人看完、哪些最常滑走，依身分與期間看；可以直接改成少出現或不要出現", sup, "短影音 成效 統計 滑走 看完 重看 完整版 排行 最常滑走", "algo"),
      item("admin/parking-lists", "停車場清單", "停車場", "car-outline", "附近中心共用的停車場打包成清單；中心編輯停車資訊時選清單帶入，步行分鐘各中心自己填", sup, "停車 停車場 交通 中心 步行 清單 民權西路"),
      item("admin/backups", "備份還原", "備份還原", "cloud-download-outline", "每週備份的預覽與還原（還原正式資料須杜杜龍核准）", sup, "備份 還原"),
    ],
  },
  {
    key: "rules",
    section: "system",
    title: "規則總覽",
    icon: "book-outline",
    items: [
      item("admin/cover-rules", "影片封面規則", "封面規則", "film-outline", "YouTube、Mux 影片封面圖的三個順位（指定的那一格＞開始時間＋20 秒＞連結預設縮圖）與目前抓圖狀態，只能看", sup, "封面 縮圖 影格 截圖 抓圖 youtube mux 順位"),
      item("admin/mini-bubble-rules", "小圓圖規則", "小圓圖規則", "ellipse-outline", "迷你播放器縮成圓形小圓圖時顯示什麼的三個順位（分享者大頭照輪播＞教材封面圖＞影片播放中的畫面），只能看", sup, "迷你 播放器 小圓圖 圓形 大頭照 分享者 封面 輪播 順位"),
      item("admin/elder-features", "至尊模式功能總覽", "至尊功能", "ribbon-outline", "至尊模式（長輩大字版）和超派模式比起來，哪些功能有開、哪些沒開、版面哪裡不同（只能看）", sup, "至尊 長輩 大字 模式 功能 超派"),
      item("admin/attach-icons", "附件圖示", "附件圖示", "attach-outline", "總覽各種附件來源（iShare、微信、FB、IG、YouTube、PDF、簡報、Canva、其他）對應的圖示與判斷規則", sup, "附件 圖示 icon logo 來源 ishare 微信 facebook instagram pdf 簡報 canva"),
      item("admin/locker-rules", "Line儲存櫃規則", "儲存櫃規則", "document-text-outline", "彙整 Line儲存櫃所有規則：誰可以用、綁定、LINE 收什麼、重複檔案、回覆方式、網址、預覽卡片、瀏覽權限，只能看", sup, "Line LINE 儲存櫃 規則 回覆 綁定 重複 網址 會員編號"),
    ],
  },
];

/**
 * 這個人能不能用這一項：原本內建的規則（show）再疊上超級管理員分配的權限（功能權限模組，features/perm/access.ts；杜杜龍 2026-12-10）。
 * 設定頁清單、搜尋、常用、同組分頁都用這一個判斷，不要再直接呼叫 show。
 */
export const canSeeItem = (i: SettingsItem, x: SettingsCtx): boolean => canUsePage(x.member, i.route, i.show(x));
/** 這個人看得到的功能；一項都看不到的組不列。 */
export const visibleGroups = (x: SettingsCtx): SettingsGroup[] => SETTINGS_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canSeeItem(i, x)) })).filter((g) => g.items.length);
/** 路由屬於哪一組、哪一項（不是設定功能頁就是 null）。 */
export function findSettingsRoute(route: string): { group: SettingsGroup; item: SettingsItem } | null {
  for (const group of SETTINGS_GROUPS) {
    const hit = group.items.find((i) => i.route === route);
    if (hit) return { group, item: hit };
  }
  return null;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
/** 找功能（杜杜龍 2026-12-08）：比對名稱、短名、說明、所屬分組與其他說法（不分大小寫、忽略空白）；名稱有中的排前面。 */
export function searchSettings(groups: SettingsGroup[], q: string): { group: SettingsGroup; item: SettingsItem }[] {
  const k = norm(q);
  if (!k) return [];
  const hits: { group: SettingsGroup; item: SettingsItem; rank: number }[] = [];
  for (const group of groups) {
    for (const it of group.items) {
      const rank = norm(it.title + it.short).includes(k) ? 0 : norm(group.title).includes(k) ? 1 : norm(`${it.words ?? ""}${it.subtitle}`).includes(k) ? 2 : -1;
      if (rank >= 0) hits.push({ group, item: it, rank });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

/**
 * 「常用」（自動記住最近用過的功能，最新的在前）：只存在這支裝置（localStorage，個人使用的便利，不上傳伺服器）；沒有 localStorage（App、無痕）就只記在這次開啟期間。
 */
const KEY = "hg_settings_recent";
const KEEP = 8;
let mem: string[] | null = null;
export function loadRecent(): string[] {
  if (mem) return mem;
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    const list = v ? (JSON.parse(v) as unknown) : [];
    mem = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, KEEP) : [];
  } catch {
    mem = [];
  }
  return mem;
}
export function touchRecent(path: string): void {
  mem = [path, ...loadRecent().filter((x) => x !== path)].slice(0, KEEP);
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(KEY, JSON.stringify(mem));
  } catch {
    /* 寫不進去就只記在記憶體 */
  }
}
/** 常用的前幾個（只列這個人現在看得到的功能）。 */
export function recentItems(groups: SettingsGroup[], n = 4): SettingsItem[] {
  const all = new Map(groups.flatMap((g) => g.items).map((i) => [i.path, i]));
  return loadRecent().map((p) => all.get(p)).filter((x): x is SettingsItem => !!x).slice(0, n);
}
