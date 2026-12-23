/**
 * 功能權限模組（杜杜龍 2026-12-10）：前後端共用的資料格式、頁面總表與計算規則。
 *
 * 設定頁的每個功能頁、以及頁面裡的每個元素（子分頁、分類標籤、標題、子標題、按鈕），都可以由超級管理員分配「哪個身分可以用」。
 * - 頁面層級（伺服器真的會擋）：`none` 關閉／`view` 只能看（不能改）／`edit` 可以用。沒有設定＝照原本內建的規則（完全不變）。
 * - 元素層級（畫面隱藏）：哪些身分看不到這個元素。資料把關一律以頁面層級為準。
 * - 超級管理員永遠全部可用，不受任何設定影響（不會把自己鎖在外面）。
 * 新增設定功能頁：除了加進功能總表（apps/mobile/src/features/settings/menu.ts），也要在下面的 `PERM_PAGES` 登記（測試會檢查）。
 */
export type PermLevel = "none" | "view" | "edit";
const LEVEL_RANK: Record<PermLevel, number> = { none: 0, view: 1, edit: 2 };

/** 可以分配的身分：中央職務（總部秘書、會長、音控、課務、審核員）＋本站的報名窗口、收費窗口、小編。個別會員用 `m:<會員編號>`。 */
export const PERM_ROLES = [
  { key: "secretary", label: "總部秘書" },
  { key: "president", label: "會長" },
  { key: "sound", label: "音控" },
  { key: "course", label: "課務" },
  { key: "reviewer", label: "審核員" },
  { key: "register", label: "報名窗口" },
  { key: "collect", label: "收費窗口" },
  { key: "editor", label: "小編" },
] as const;
export type PermRole = (typeof PERM_ROLES)[number]["key"];
const ROLE_KEYS = new Set<string>(PERM_ROLES.map((r) => r.key));
const MEMBER_ID = /^m:[\w.@|:-]{1,80}$/;
/** 身分代碼是否有效（職務代碼或 `m:<會員編號>`）。 */
export const isPermWho = (v: unknown): v is string => typeof v === "string" && (ROLE_KEYS.has(v) || MEMBER_ID.test(v));
export const permMemberKey = (sub: string) => `m:${sub}`;

/**
 * 頁面的三種類型：
 * - `open`：全站工具，原本只有超級管理員（或少數總部身分）能用 → 可以「開放」給其他身分，也可以收回。
 * - `scoped`：資料範圍跟著身分走（審核員只看自己負責的報名、會長只管自己中心…）→ 只能「限制」（關閉／只能看），不能開放給原本沒有的身分。
 * - `locked`：固定只有超級管理員（或由會員中心決定），不開放分配。
 */
export type PermPageKind = "open" | "scoped" | "locked";
export type PermPage = {
  /** 頁面路由名稱（同功能總表 menu.ts 的 route）。 */
  route: string;
  title: string;
  kind: PermPageKind;
  /** 跟著這一頁權限走的明細頁（元素各自登記在自己的路由底下）。 */
  children?: string[];
  /** 內建就能用這一頁的身分（超級管理員除外）。 */
  base: PermRole[];
  /** 內建規則還要加上「統計分析可查看的職務」（畫面設定 statsRoles）。 */
  statsBase?: boolean;
  /** 這一頁專用的後端網址：關閉時擋下、只能看時擋下寫入、開放時放行。寫法見 `matchApi`。 */
  api: string[];
  /** 這一頁也會用到、但別的畫面也在用的網址：開放時一併放行，關閉時不擋。 */
  shared?: string[];
  /** 這一頁負責的畫面設定欄位（PUT /admin/ui-config）：`app.xxx`、`app.*`（其他頁沒有認領的 app 欄位）或最上層欄位名稱。 */
  config?: string[];
  /** `locked` 的原因（顯示在編輯面板）。 */
  why?: string;
};

const REVIEW_BASE: PermRole[] = ["secretary", "president", "reviewer", "register", "collect"];
const STAFF_BASE: PermRole[] = ["secretary", "president", "sound"];

/** 設定功能頁的權限總表（順序同功能總表）。 */
export const PERM_PAGES: PermPage[] = [
  // 報名與帳務：資料範圍跟著審核身分走
  { route: "admin/orders/index", title: "報名審核", kind: "scoped", children: ["admin/orders/[id]"], base: REVIEW_BASE, api: ["/admin/orders*"] },
  { route: "admin/reg-stats", title: "報名人數統計", kind: "open", base: ["secretary"], api: ["/admin/reg-stats*"] },
  { route: "admin/reviewer-rules", title: "審核人員", kind: "open", base: [], api: ["/admin/reviewer-rules*"] },
  // 統計
  { route: "admin/stats", title: "統計分析", kind: "open", base: ["secretary"], statsBase: true, api: ["/admin/stats/*"] },
  // 「本人裝置」登記（/admin/usage/devices）是杜杜龍本人專用，不跟著這一頁開放。
  { route: "admin/overview", title: "全站統計總覽", kind: "open", base: ["secretary"], statsBase: true, api: ["/admin/overview"] },
  { route: "admin/usage", title: "使用統計", kind: "open", base: ["secretary"], statsBase: true, api: ["/admin/usage"] },
  { route: "admin/cloud-usage", title: "額度與花費", kind: "open", base: [], api: ["/admin/cloud-usage"] },
  {
    route: "admin/storage",
    title: "儲存空間管理",
    kind: "open",
    base: [],
    api: ["/admin/storage", "/admin/recompress/*", "/admin/files/settings"],
    config: ["app.imageMaxSide", "app.imageQuality", "app.centerMaxSide", "app.centerQuality", "app.edmMaxSide", "app.edmQuality", "app.albumFormat", "app.albumQuality", "app.albumScope", "app.coverSec", "app.videoMaxHeight", "app.videoKbps", "app.videoFps", "app.videoMaxMb", "app.videoMaxSec"],
  },
  // Line儲存櫃（杜杜龍 2026-12-11）
  { route: "admin/locker-stats", title: "會員空間統計", kind: "open", base: [], api: ["/admin/locker/stats"] },
  { route: "admin/locker-settings", title: "Line儲存櫃設定", kind: "open", base: [], api: [], config: ["app.lockerImgFormat", "app.lockerImgQuality", "app.lockerImgMaxSide", "app.lockerVideoMaxHeight", "app.lockerVideoKbps", "app.lockerVideoFps", "app.lockerFileMaxMb"] },
  { route: "admin/locker-quota", title: "儲存櫃資格與容量", kind: "open", base: [], api: [], config: ["app.lockerMinRank", "app.lockerTiers"] },
  { route: "admin/transcribe-quota", title: "AI 逐字稿額度", kind: "open", base: [], api: ["/admin/transcribe*"], config: ["app.transcribeTiers", "app.transcribeYearMin", "app.transcribePolish"] },
  { route: "admin/media-tr", title: "逐字稿批次", kind: "open", base: [], api: ["/admin/media-tr*"], shared: ["GET /admin/ai-quota"] }, // 每日上限小區塊只能看；改上限與「需付費」只有超級管理員本人
  { route: "admin/glossary", title: "逐字稿詞庫", kind: "open", base: [], api: ["/admin/glossary*"] },
  { route: "admin/tr-edits", title: "逐字稿改錯字審核", kind: "open", base: [], api: ["/admin/tr-edits*"] },
  { route: "admin/chat-secretary", title: "聊天秘書", kind: "open", base: [], api: ["/admin/chat-secretary*"] },
  { route: "admin/chat-amg-centers", title: "聊天：會後會優先的中心", kind: "open", base: [], api: ["/admin/chat-amg-centers*"] },
  { route: "admin/media-tr-settings", title: "逐字稿批次設定", kind: "open", base: [], api: [], shared: ["GET /admin/media-tr", "PUT /admin/media-tr/settings"] },
  { route: "admin/yt-audio", title: "YouTube 取得聲音", kind: "open", base: [], api: ["/admin/yt-audio*"], config: ["app.ytAudio"] },
  { route: "admin/tr-audio", title: "逐字稿音檔容量", kind: "open", base: [], api: ["/admin/tr-audio"] },
  // 檔案總管（杜杜龍 2026-12-19）：給了「可以用」的人＝檔案總管的管理員（上傳、改品牌與誰看得到、回收桶、舊檔盤點）；網址自己檢查（core/files-access.ts）。
  { route: "admin/files", title: "檔案下載管理", kind: "open", base: [], api: [] },
  { route: "admin/locker-level-bonus", title: "年資容量獎勵", kind: "open", base: [], api: [], config: ["app.lockerLevelBonus"] },
  { route: "admin/locker-rules", title: "Line儲存櫃規則", kind: "open", base: [], api: [] },
  { route: "admin/line-binds", title: "LINE 綁定狀況", kind: "open", base: [], api: ["/admin/line-binds"] },
  { route: "admin/parking-lists", title: "停車場清單", kind: "open", base: [], api: ["/admin/parking-lists"] },
  { route: "admin/locker-exceptions", title: "儲存櫃權限例外", kind: "open", base: [], api: ["/admin/locker-exceptions"] },
  { route: "admin/space-settings", title: "Line雲端頻道演算法", kind: "open", base: [], api: ["/admin/space-settings"] },
  { route: "admin/reels-settings", title: "首頁短影音設定", kind: "open", base: [], api: ["/admin/reels-settings"] },
  { route: "admin/reels-tune", title: "短影音播放頻率", kind: "open", base: [], api: ["/admin/reels-tune"] },
  { route: "admin/reels-rec", title: "短影音推薦", kind: "open", base: [], api: ["/admin/reels-rec*", "/admin/reels-kw*", "/admin/reels-say"] },
  { route: "admin/reels-stats", title: "短影音成效", kind: "open", base: [], api: ["/admin/reels-stats*"] },
  { route: "admin/ui-templates", title: "介面樣式", kind: "locked", base: [], api: [], why: "這一頁會換掉全站的畫面樣式，固定只有超級管理員可以使用。" },
  { route: "admin/line-replies", title: "LINE 自動回覆", kind: "open", base: [], api: ["/admin/locker/line-replies"] },
  { route: "admin/line-undo", title: "LINE 收回設定", kind: "open", base: [], api: [], config: ["app.lineUndoDays"] },
  { route: "admin/line-menu", title: "LINE 選單", kind: "open", base: [], api: ["/admin/line-menu"], config: [] },
  { route: "admin/open-guide", title: "LINE 引導頁", kind: "open", base: [], api: [] },
  { route: "admin/schedule-progress", title: "課表上傳進度", kind: "open", base: ["secretary"], api: ["/admin/schedule-progress", "/admin/schedule-reminder*"] },
  // 人員與權限
  { route: "admin/assist", title: "協助窗口管理", kind: "locked", base: [], api: [], why: "這一頁在指定「誰可以代改哪些會員的資料」，牽涉會員個資，固定只有超級管理員可以使用。" },
  { route: "admin/couples", title: "夫妻管理", kind: "locked", base: [], api: [], why: "夫妻名單存在會員中心，會影響所有會員的上手顯示，固定只有超級管理員可以改。" },
  { route: "admin/staff-roles", title: "會員職務指派", kind: "locked", base: [], api: [], why: "誰可以指派職務是由會員中心決定的，行動大學不另外分配。" },
  { route: "admin/editors", title: "小編管理", kind: "scoped", base: STAFF_BASE, api: ["/admin/editors*"] },
  // 課程的「審核窗口」面板也會讀審核群組清單，所以只把「修改」算成這一頁專用。
  { route: "admin/feature-flags", title: "預覽版與功能開關", kind: "locked", base: [], api: [], why: "新功能開給誰、看預覽版，固定只有超級管理員可以決定。" },
  { route: "admin/perms", title: "功能權限設定", kind: "locked", base: [], api: [], why: "權限設定本身固定只有超級管理員可以改，避免有人替自己加權限。" },
  // 分享者與會員綁定（人物照片在課程頁也能改，不算這一頁專用）
  {
    route: "admin/sharers",
    title: "分享者與會員綁定",
    kind: "open",
    base: [],
    api: ["/admin/sharers", "/admin/sharers/suggestions", "/admin/sharers/link", "/admin/sharers/rename", "/admin/sharers/unlink"],
    shared: ["/admin/sharers/photo", "GET /admin/sharer-photo", "GET /admin/sharer-names", "GET /admin/recipe-authors", "/admin/cover-library*"],
  },
  // 人名簿管理（杜杜龍 2026-12-16）：寫入中央人名簿只能用超級管理員本人的登入，所以固定只有超級管理員。
  // 會員帳號合併（串接指令 2026-12-20.1）：合併在會員中心做、不能復原，只能用超級管理員本人的登入。
  { route: "admin/account-merge", title: "會員帳號合併", kind: "locked", base: [], api: [], why: "合併帳號在會員中心執行而且不能復原，只有超級管理員本人登入才能做。" },
  { route: "admin/people-book", title: "人名簿", kind: "locked", base: [], api: [], why: "人名簿存在會員中心，只有超級管理員本人登入才能修改。" },
  // AI 與搜尋
  { route: "admin/name-rules", title: "人名關聯規則", kind: "open", base: [], api: ["/admin/name-aliases"] },
  { route: "admin/search-settings", title: "搜尋與 AI 設定", kind: "open", base: [], api: ["/admin/search-settings*", "/admin/search-synonyms"] },
  { route: "admin/ai-models", title: "AI 中心", kind: "open", base: [], api: ["/admin/ai-models*"], shared: ["GET /admin/ai-quota"] },
  { route: "admin/ai-text", title: "AI 辨識與整理", kind: "open", base: [], api: ["/admin/ai/*", "/admin/edm-fields*"], shared: ["GET /admin/ai-models", "/admin/search-settings"] },
  // 匯入同步
  { route: "admin/youtube-syncs", title: "同步影片清單", kind: "open", base: [], api: ["/admin/youtube-syncs*"], shared: ["/admin/sync-settings", "GET /admin/courses"] },
  { route: "admin/drive-syncs", title: "同步雲端資料夾", kind: "open", base: [], api: ["/admin/drive-syncs*"], shared: ["/admin/sync-settings", "GET /admin/courses"] },
  { route: "admin/page-syncs", title: "同步網頁檔案", kind: "open", base: [], api: ["/admin/page-syncs*"], shared: ["/admin/sync-settings", "GET /admin/courses"] },
  { route: "admin/source-lab", title: "影片來源測試", kind: "open", base: [], api: ["/admin/source-lab"] },
  // 圖片與外觀（縮圖符號在課程、中心的編輯面板也能改，所以只有總覽清單算這一頁專用）
  { route: "admin/brand-logos", title: "品牌 Logo", kind: "open", base: [], api: ["/admin/brand-logos*"] },
  { route: "admin/file-cats", title: "分類圖片", kind: "open", base: [], api: ["/admin/file-cats*"] },
  { route: "admin/file-tag-links", title: "檔案標籤圖示與網址", kind: "open", base: [], api: ["/admin/file-tags*"] },
  { route: "admin/video-dups", title: "重複影片", kind: "open", base: [], api: ["/admin/video-dups*"] },
  { route: "admin/tag-requests", title: "標籤申請", kind: "open", base: [], api: ["/admin/tag-requests*"] },
  { route: "admin/attach-icons", title: "附件圖示", kind: "open", base: [], api: [] },
  { route: "admin/file-formats", title: "檔案下載格式", kind: "open", base: [], api: [] },
  { route: "admin/unused-images", title: "沒人在用的圖與檔案", kind: "open", base: [], api: [] }, // 用 /admin/cover-library、/admin/unused-files（超級管理員，伺服器端 requireSuperAdmin）
  { route: "admin/cover-rules", title: "影片封面規則", kind: "open", base: [], api: ["/admin/cover-rules"] },
  { route: "admin/cover-ai", title: "AI 挑封面", kind: "open", base: [], api: ["/admin/cover-ai*"] },
  { route: "admin/elder-features", title: "至尊模式功能總覽", kind: "open", base: [], api: [] },
  { route: "admin/mini-bubble-rules", title: "小圓圖規則", kind: "open", base: [], api: [] },
  { route: "admin/list-cover-bgs", title: "清單封面底圖", kind: "open", base: [], api: ["/admin/list-cover-bgs*"] },
  { route: "admin/thumbnails", title: "Cloudflare即時縮圖", kind: "open", base: [], api: ["/admin/thumb/*"], config: ["app.thumb"] },
  // 分類與網址
  { route: "admin/keywords", title: "關鍵字管理", kind: "open", base: [], api: ["/admin/keywords*"], shared: ["GET /admin/courses"] },
  { route: "admin/series-cards", title: "系列卡", kind: "open", base: [], api: [], shared: ["GET /admin/courses"] },
  { route: "admin/short-links", title: "短網址", kind: "open", base: [], api: ["/admin/short-links*", "/admin/list-urls", "/admin/course-urls/backfill"], shared: ["/admin/series-settings"] },
  { route: "admin/short-rules", title: "教材自動分類規則", kind: "open", base: [], api: ["/admin/short-rule*"] },
  { route: "admin/list-rules", title: "課程排序與條件", kind: "open", base: [], api: [], config: ["seriesOrder", "ribbons"] },
  // 會員獎勵
  { route: "admin/achievements", title: "徽章任務設定", kind: "open", base: [], api: ["/admin/achievements*", "/admin/achievement-targets"] },
  { route: "admin/content-gate", title: "非寰宇可瀏覽內容", kind: "open", base: [], api: [], shared: ["GET /admin/series"], config: ["app.contentGate"] },
  { route: "admin/list-unlocks", title: "清單解鎖設定", kind: "open", base: [], api: [], shared: ["GET /admin/achievements"], config: ["app.listBaseQuota", "app.listUnlocks"] },
  // 全站設定
  { route: "admin/app-settings", title: "APP 數值設定", kind: "open", base: [], api: [], config: ["app.*"] },
  { route: "admin/quotes", title: "編輯學習金句", kind: "open", base: [], api: ["/admin/quotes*"] },
  { route: "admin/share-defaults", title: "分享預設值", kind: "open", base: [], api: [], config: ["share"] },
  { route: "admin/owner-watch", title: "主動提醒", kind: "locked", base: [], api: [], why: "提醒只發給超級管理員本人，內容包含額度與會員合併建議，固定只有超級管理員可以使用。" },
  { route: "admin/notice-delivery", title: "通知寄送設定", kind: "open", base: [], api: ["/admin/notice-health", "/admin/monthly-report*"], config: ["app.pushModes", "app.mailModes", "app.quietFrom", "app.quietTo", "app.nightFrom", "app.digestHour", "app.taskDigest", "app.monthlyReport"] },
  // 其他
  { route: "admin/comments", title: "留言檢舉", kind: "open", base: ["secretary"], api: ["/admin/comments*"] },
  { route: "admin/assist-members", title: "我負責的會員", kind: "locked", base: [], api: [], why: "誰是協助窗口、負責哪些會員，是由會員中心的資料決定的，行動大學不另外分配。" },
  { route: "admin/backups", title: "備份還原", kind: "locked", base: [], api: [], why: "還原會覆蓋整個網站的正式資料，固定只有超級管理員可以使用。" },
];

const PAGE_BY_ROUTE = new Map<string, PermPage>();
for (const p of PERM_PAGES) {
  PAGE_BY_ROUTE.set(p.route, p);
  for (const ch of p.children ?? []) PAGE_BY_ROUTE.set(ch, p);
}
/** 路由（含明細頁）對應的權限頁；不是設定功能頁就是 null。 */
export const permPageOf = (route: string): PermPage | null => PAGE_BY_ROUTE.get(route) ?? null;
/** 這一頁內建就能用的身分（統計兩頁再加上被指定可看統計的職務）。 */
export const permBaseOf = (page: PermPage, statsRoles: readonly string[] = []): string[] => (page.statsBase ? [...new Set([...page.base, ...statsRoles.filter((r) => ROLE_KEYS.has(r))])] : page.base);

// ---------- 規則資料 ----------
/** 元素的隱藏規則：label＝設定當下的名稱（總覽頁顯示用）；who＝看不到的身分。 */
export type PermHide = { label: string; who: string[] };
export type PermRules = {
  v: 1;
  /** 頁面層級：route → 身分 → 等級。 */
  pages: Record<string, Record<string, PermLevel>>;
  /** 元素層級：`<路由>#<種類>:<名稱>` → 看不到的身分。 */
  hide: Record<string, PermHide>;
  /** 個別指定的會員姓名（顯示用）：會員編號 → 姓名。 */
  members: Record<string, string>;
};
export const emptyPermRules = (): PermRules => ({ v: 1, pages: {}, hide: {}, members: {} });
export const hasPermRules = (r: PermRules | null | undefined): r is PermRules => !!r && (Object.keys(r.pages).length > 0 || Object.keys(r.hide).length > 0);

/** 元素種類（畫面上的說法）。 */
export const PERM_KINDS = { tab: "子分頁", chip: "分類標籤", chips: "標籤列", sec: "標題", block: "子標題", btn: "按鈕", part: "區塊" } as const;
export type PermKind = keyof typeof PERM_KINDS;
export const PERM_MAX_HIDE = 3000;
const HIDE_ID = /^([^#]{1,80})#(tab|chip|chips|sec|block|btn|part):(.{1,120})$/s;
/** 元素代碼（跨前後端同一個寫法）。 */
export const permPointId = (route: string, kind: PermKind, key: string) => `${route}#${kind}:${key}`;
/** 元素名稱 → 穩定的代碼：去掉括號裡會變動的數字（例如「待審核（12）」）、結尾的「3/10」這類計數、頭尾空白，最長 100 字。 */
export const permKey = (label: string): string =>
  label
    .replace(/[（(][^（()）]*\d[^（()）]*[）)]/g, "")
    .replace(/\s+\d+\s*\/\s*\d+\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);

/** 這個身分在這一頁可以設成哪些等級（空陣列＝不能設定）。個別會員：開放型頁面三種都可以；限制型頁面只能關閉或只能看。 */
export function permLevelChoices(page: PermPage, who: string, base: readonly string[]): PermLevel[] {
  if (page.kind === "locked") return [];
  const member = who.startsWith("m:");
  if (page.kind === "scoped") return member || base.includes(who) ? ["view", "none"] : [];
  return member ? ["view", "edit", "none"] : base.includes(who) ? ["view", "none"] : ["view", "edit"];
}

/** 把不可信的資料整理成合法的規則（不認得的頁面、身分、等級一律丟掉）。 */
export function normalizePermRules(raw: unknown, statsRoles: readonly string[] = []): PermRules {
  const out = emptyPermRules();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as { pages?: unknown; hide?: unknown; members?: unknown };
  const used = new Set<string>();
  if (r.pages && typeof r.pages === "object") {
    for (const [route, v] of Object.entries(r.pages as Record<string, unknown>)) {
      const page = PAGE_BY_ROUTE.get(route);
      if (!page || page.route !== route || page.kind === "locked" || !v || typeof v !== "object") continue;
      const base = permBaseOf(page, statsRoles);
      const row: Record<string, PermLevel> = {};
      for (const [who, lv] of Object.entries(v as Record<string, unknown>)) {
        if (!isPermWho(who) || !permLevelChoices(page, who, base).includes(lv as PermLevel)) continue;
        row[who] = lv as PermLevel;
        used.add(who);
      }
      if (Object.keys(row).length) out.pages[route] = row;
    }
  }
  if (r.hide && typeof r.hide === "object") {
    let n = 0;
    for (const [id, v] of Object.entries(r.hide as Record<string, unknown>)) {
      const m = HIDE_ID.exec(id);
      const page = m ? PAGE_BY_ROUTE.get(m[1]!) : null;
      if (!page || page.kind === "locked" || !v || typeof v !== "object" || n >= PERM_MAX_HIDE) continue;
      const h = v as { label?: unknown; who?: unknown };
      const who = [...new Set(Array.isArray(h.who) ? h.who.filter(isPermWho) : [])];
      if (!who.length) continue;
      out.hide[id] = { label: typeof h.label === "string" ? h.label.slice(0, 120) : "", who };
      who.forEach((w) => used.add(w));
      n++;
    }
  }
  if (r.members && typeof r.members === "object") {
    for (const [sub, name] of Object.entries(r.members as Record<string, unknown>)) {
      if (used.has(permMemberKey(sub)) && typeof name === "string") out.members[sub] = name.slice(0, 60);
    }
  }
  return out;
}

// ---------- 計算 ----------
/**
 * 這個人在這一頁的等級。回傳 undefined＝照內建規則（沒有設定，或他有一個「內建就能用、而且沒被設定」的身分）。
 * 個別會員的設定最優先；其餘取他所有身分裡最寬的一個（一個人有兩個身分，只要其中一個能用就能用）。
 */
export function resolvePermLevel(rules: PermRules, page: PermPage, ids: readonly string[], sub: string, base: readonly string[]): PermLevel | undefined {
  const row = rules.pages[page.route];
  if (!row) return undefined;
  const mine = row[permMemberKey(sub)];
  if (mine) return mine;
  let best: PermLevel | undefined;
  for (const id of ids) {
    const lv = row[id];
    if (lv) best = !best || LEVEL_RANK[lv] > LEVEL_RANK[best] ? lv : best;
    else if (base.includes(id)) return undefined;
  }
  return best;
}

/** 這個人在這一頁「靠哪些身分」能用（元素隱藏要全部這些身分都被隱藏才算）。 */
function accessIds(rules: PermRules, page: PermPage, ids: readonly string[], base: readonly string[]): string[] {
  const row = rules.pages[page.route] ?? {};
  return ids.filter((id) => (row[id] ? row[id] !== "none" : base.includes(id)));
}

export type MemberPerm = {
  /** 有明確設定的頁面：route → 等級（沒列出的頁面照內建規則）。 */
  pages: Record<string, PermLevel>;
  /** 這個人看不到的元素代碼。 */
  hidden: string[];
};

/** 算出一個人（非超級管理員）的權限結果，放進 GET /me 給前端用；沒有任何影響就回 undefined。 */
export function permForMember(rules: PermRules, ids: readonly string[], sub: string, statsRoles: readonly string[] = []): MemberPerm | undefined {
  if (!hasPermRules(rules)) return undefined;
  const pages: Record<string, PermLevel> = {};
  for (const page of PERM_PAGES) {
    if (page.kind === "locked") continue;
    const lv = resolvePermLevel(rules, page, ids, sub, permBaseOf(page, statsRoles));
    if (lv) pages[page.route] = lv;
  }
  const hidden: string[] = [];
  const me = permMemberKey(sub);
  for (const [id, h] of Object.entries(rules.hide)) {
    const page = PAGE_BY_ROUTE.get(HIDE_ID.exec(id)?.[1] ?? "");
    if (!page) continue;
    if (h.who.includes(me)) {
      hidden.push(id);
      continue;
    }
    // 個別會員被單獨開放這一頁：只看針對他本人的隱藏設定。
    if (rules.pages[page.route]?.[me]) continue;
    const via = accessIds(rules, page, ids, permBaseOf(page, statsRoles));
    if (via.length && via.every((x) => h.who.includes(x))) hidden.push(id);
  }
  return Object.keys(pages).length || hidden.length ? { pages, hidden } : undefined;
}

// ---------- 後端網址比對 ----------
type ApiRule = { page: PermPage; method: "ANY" | "GET" | "WRITE"; re: RegExp };
const toRule = (page: PermPage, spec: string): ApiRule => {
  const m = /^(GET|WRITE) (.+)$/.exec(spec);
  const path = m ? m[2]! : spec;
  const re = new RegExp(`^${path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
  return { page, method: (m?.[1] as "GET" | "WRITE" | undefined) ?? "ANY", re };
};
const OWN_RULES: ApiRule[] = PERM_PAGES.flatMap((p) => p.api.map((s) => toRule(p, s)));
const SHARED_RULES: ApiRule[] = PERM_PAGES.flatMap((p) => (p.shared ?? []).map((s) => toRule(p, s)));
const hits = (rules: ApiRule[], method: string, path: string): PermPage[] => {
  const kind = method === "GET" ? "GET" : "WRITE";
  return [...new Set(rules.filter((r) => (r.method === "ANY" || r.method === kind) && r.re.test(path)).map((r) => r.page))];
};
/** 這個請求屬於哪些頁面：own＝專用（會被擋）、shared＝共用（只會被放行）。兩邊都沒有就是 null。 */
export function matchPermApi(method: string, path: string): { own: PermPage[]; shared: PermPage[] } | null {
  if (!path.startsWith("/admin/")) return null;
  const own = hits(OWN_RULES, method, path);
  const shared = hits(SHARED_RULES, method, path);
  return own.length || shared.length ? { own, shared } : null;
}

// ---------- 畫面設定欄位的歸屬（PUT /admin/ui-config）----------
const CONFIG_OWNER = new Map<string, PermPage>();
let APP_REST: PermPage | null = null;
for (const p of PERM_PAGES) {
  for (const k of p.config ?? []) {
    if (k === "app.*") APP_REST = p;
    else CONFIG_OWNER.set(k, p);
  }
}
/** 畫面設定的欄位（最上層名稱，或 `app.xxx`）歸哪一頁管；沒有任何一頁認領＝只有超級管理員能改。 */
export const permConfigOwner = (key: string): PermPage | null => CONFIG_OWNER.get(key) ?? (key.startsWith("app.") ? APP_REST : null);

/**
 * 非超級管理員送來的畫面設定：只留下「他有『可以用』權限的頁面」所負責的欄位，其餘一律忽略（不會動到別頁的設定）。
 * 一個都不剩就回 null（呼叫端回 403）。
 */
export function filterConfigBody(body: Record<string, unknown>, canEdit: (page: PermPage) => boolean): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (k === "app") {
      if (!v || typeof v !== "object") continue;
      const app: Record<string, unknown> = {};
      for (const [ak, av] of Object.entries(v as Record<string, unknown>)) {
        const owner = permConfigOwner(`app.${ak}`);
        if (owner && canEdit(owner)) app[ak] = av;
      }
      if (Object.keys(app).length) out.app = app;
      continue;
    }
    const owner = permConfigOwner(k);
    if (owner && canEdit(owner)) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

/** 一個人的身分代碼（超級管理員不會走到這裡）：中央職務＋本站審核群組的職責＋小編。管理員帳號（非超級管理員）視同總部秘書。 */
export function permIdsOf(s: { role: string; roles: readonly string[] }, duties: readonly string[], editor: boolean): string[] {
  const ids = new Set<string>();
  if (s.roles.includes("secretary") || s.role === "admin") ids.add("secretary");
  for (const r of ["president", "sound", "course", "reviewer"]) if (s.roles.includes(r)) ids.add(r);
  if (duties.includes("review")) ids.add("reviewer");
  if (duties.includes("register")) ids.add("register");
  if (duties.includes("collect")) ids.add("collect");
  if (editor) ids.add("editor");
  return [...ids];
}

/** 儲存一筆設定（一次改一個點）：頁面層級或元素層級。level／visible 傳 null＝恢復預設。 */
export type PermPatch =
  | { page: string; set: Record<string, PermLevel | null>; names?: Record<string, string> }
  | { hide: string; label: string; who: string[]; names?: Record<string, string> }
  | { reset: true };
export type PermAdminView = { rules: PermRules; statsRoles: string[] };
