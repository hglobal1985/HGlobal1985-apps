/**
 * 首頁短影音（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：前後端共用的資料格式與設定。
 * 首頁＝IG Reels 式直式短影音：一次一支、往上滑看下一支；每支＝某堂課程影片中間隨機截一段（預設 60 秒）無限重播。
 * 來源只取四個專區（寰宇課程、寰宇教育中心、安麗官方資源、安麗品牌館）裡的課程與教材（未來新增的自動包含）；純聲音不放。
 */
import type { BrandCover } from "./media-misc.ts";
import { DEFAULT_SPACE_SETTINGS, SPACE_SETTING_DEFS, type SpaceSettings } from "./space.ts";

/** 一支短影音（＝一堂有影片的教材）。 */
export type ReelItem = {
  /** 教材編號。 */
  id: string;
  courseId: string;
  /** 教材名稱。 */
  title: string;
  courseTitle: string;
  /** 系列名稱（沒有＝空字串；訂閱鈕訂閱這個系列，沒有系列就訂閱這門課）。 */
  series: string;
  /** 系列顯示名稱（系列設定的標題；沒有＝series）。 */
  seriesTitle: string;
  /**
   * 左下角圓形頭像（杜杜龍 2026-12-22 順序）：課程封面→系列封面→課程 EDM→系列 EDM→（品牌 logo，見 avatarBrand）→這門課第一支影片的縮圖；
   * 都沒有＝App 圖示。
   */
  avatarUrl: string | null;
  /** 前四種都沒有、課程有品牌時：用品牌 logo（BrandCover 縮小、圓形內完整顯示）；這時 avatarUrl＝null。 */
  avatarBrand: BrandCover | null;
  /** 影片寬高比（寬÷高；杜杜龍 2026-12-22）：小於 1＝直式（滿版完整顯示、資訊疊在影片上），大於等於 1＝橫式（影片往上擺、資訊卡接在下方）。null＝還不知道（畫面先看封面圖比例）。 */
  ratio: number | null;
  /** 不能試看時顯示的靜止封面（教材封面＞YouTube 縮圖＞課程 EDM）。 */
  posterUrl: string | null;
  /** 說明（課程簡介；上拉選單顯示完整說明）。 */
  description: string;
  /** 日期（教材日期＞課程活動日期＞上架日期；YYYY-MM-DD）。 */
  date: string;
  /** 影片種類：youtube／mux。 */
  media: "youtube" | "mux";
  /** 可以試看（杜杜龍 2026-12-22：四大專區一律可以試看那一段，無視權限、報名、獎銜；訪客也一樣）。只有影片網址拿不到時才是 false。 */
  playable: boolean;
  /** YouTube 影片編號。 */
  youtubeId: string | null;
  /** Mux 試看網址（簽章只開放 clipStart～clipEnd 這一段：Mux 即時剪輯，畫面時間從 0 開始）；null＝拿不到。 */
  muxUrl: string | null;
  /** muxUrl 是整支影片、時間從頭算（乾淨世界的影片，杜杜龍 2026-12-23）：畫面自己跳到 clipStart。沒有這一欄＝已經剪好那一段。 */
  whole?: boolean;
  /** 這一次截取的片段（秒）：從 clipStart 播到 clipEnd，播完從頭重播。 */
  clipStart: number;
  clipEnd: number;
  /** 這一段的三位數密碼（杜杜龍 2026-12-23）：分享網址、字幕、預覽圖都要帶（clipAt）。舊的秒開快取沒有這一欄。 */
  pass?: string;
  /** 只有「影片來源測試」的短影音試播會帶（杜杜龍 2026-12-23）：muxUrl 是整支影片（不是剪好的一段）；captions＝字幕要去哪裡讀，null＝沒有字幕。 */
  lab?: { captions: string | null };
  /** 讚數＝會員的讚＋訪客的讚。 */
  likes: number;
  liked: boolean;
  /** 按讚的人（杜杜龍 2026-12-22 仿 IG「誰說讚」：說明下方一排超迷你重疊頭像＋名字，不重複寫讚數）。最多 3 位會員，自己按過排第一；訪客的讚沒有名字不列。 */
  likers: ReelLiker[];
  /** 觀看次數＝這一支教材自己的觀看次數（杜杜龍 2026-12-22：同一支影片切成多個教材時各算各的，搭配「看完整版」；短影音看滿 3 秒＋課程頁播放這支，都算）。 */
  views: number;
  /** 訂閱人數（訂閱鈕的對象：有系列＝系列，沒有＝課程；真實人數）。 */
  subs: number;
  /** 這門課的留言數。 */
  comments: number;
  /** 訂閱：系列（有系列時）或課程。 */
  subKind: "series" | "course";
  subscribed: boolean;
  /** 不能試看的原因（畫面顯示在封面上，例：「報名後就能看完整版」）。 */
  lockText: string | null;
  /** 課程頁網址（看完整版）。 */
  href: string;
};
export type ReelFeed = { items: ReelItem[]; cursor: string | null; total: number; /** 每幾支插一頁「課表與 EDM」／「為你推薦」（0＝不插；後台設定）。 */ edmEvery: number; picksEvery: number; /** 訪客每滑幾支插一張「登入的好處」頁（0＝不插；會員不顯示）。 */ promoEvery: number };

/** 穿插的四格：為你推薦（課程／系列／清單）。 */
export type ReelPick = { kind: "course" | "series" | "list"; key: string; title: string; sub: string; /** 有直式海報就給海報，沒有才給橫式封面（杜杜龍 2026-12-22）。 */ imageUrl: string | null; href: string; subscribed: boolean };
/** 穿插的四格：當月課表（隨機兩個中心，同一格上下並排）＋三張 EDM。 */
export type ReelEdmCard = { kind: "schedule" | "edm"; key: string; url: string; /** 活動自己設定的封面縮圖：只有海報不是直式時才給（杜杜龍 2026-12-22：有直式的圖就優先用直式）；點開仍看 url 整張海報。 */ coverUrl?: string; /** 課表那一格的第二張（另一個中心的本月課表，上下並排放在同一格；杜杜龍 2026-12-22）。 */ also?: Omit<ReelEdmCard, "also">; title: string; href: string | null; date: string | null; /** 這張來自哪個中心（中央的中心名稱；畫面用 centerTitle 顯示）。 */ center: string };

/** 首頁短影音設定（後台「首頁短影音設定」）＝Line雲端頻道演算法的同一組推薦權重＋短影音專用的幾項。 */
export type ReelsSettings = SpaceSettings & {
  /** 每支截取幾秒。 */
  clipSec: number;
  /** 每滑幾支插一頁「課表與 EDM」四格（0＝不插；杜杜龍 2026-12-22 改成兩種各自設定，取代舊的 gridEvery＋gridMode）。 */
  edmEvery: number;
  /** 每滑幾支插一頁「為你推薦」四格（0＝不插）。 */
  picksEvery: number;
  /** EDM 出現條件（杜杜龍 2026-12-22）：活動日期從本月往前幾個月起（0＝本月 1 號起）。 */
  edmMonthsBack: number;
  /** 活動日期到本月往後幾個月為止（0＝只到本月底；99＝不限）。 */
  edmMonthsAhead: number;
  /** 沒有活動日期的 EDM 要不要出現（1＝要、0＝不要）。 */
  edmUndated: number;
  /** 訪客每滑幾支插一張「登入註冊的好處」頁（0＝不插）。 */
  guestPromoEvery: number;
  /** 不重複的範圍：連續幾支之內檢查（杜杜龍 2026-12-22：同樣課程重複太多）。 */
  mixWindow: number;
  /** 範圍內同一門課最多幾支。 */
  maxSameCourse: number;
  /** 範圍內同一個系列最多幾支。 */
  maxSameSeries: number;
  /** 四大專區輪流（1＝輪流平均分配、0＝不輪流）。 */
  zoneRotate: number;
  /** 隨機程度（0＝完全照推薦分數、100＝完全隨機）。 */
  randomPct: number;
  /** 系列機會平均（杜杜龍 2026-12-22）：0＝每支影片機會一樣（影片多的系列常出現）；100＝同一專區裡每個系列機會一樣。 */
  seriesBalance: number;
};
export const DEFAULT_REELS_SETTINGS: ReelsSettings = { ...DEFAULT_SPACE_SETTINGS, pageSize: 8, clipSec: 50, edmEvery: 8, picksEvery: 16, edmMonthsBack: 1, edmMonthsAhead: 99, edmUndated: 1, guestPromoEvery: 10, mixWindow: 10, maxSameCourse: 1, maxSameSeries: 2, zoneRotate: 1, randomPct: 60, seriesBalance: 100 };
/** 設定頁照這份畫：短影音專用的三項在最前面，其他沿用Line雲端頻道的推薦權重說明。 */
export const REELS_SETTING_DEFS: { key: keyof ReelsSettings; group: string; label: string; hint: string; unit: string; min: number; max: number }[] = [
  { key: "clipSec", group: "短影音", label: "每支截取幾秒", hint: "從課程影片中間隨機截這麼長的一段播放，播完從頭重播（要手動滑才換下一支）。", unit: "秒", min: 10, max: 600 },
  { key: "edmEvery", group: "穿插頁出現頻率", label: "每滑幾支出現一頁「課表與 EDM」", hint: "數字越小出現越頻繁。例：8＝每滑 8 支短影音插一頁（當月課表＋活動 EDM 四格）；0＝不出現。", unit: "支", min: 0, max: 100 },
  { key: "picksEvery", group: "穿插頁出現頻率", label: "每滑幾支出現一頁「為你推薦」", hint: "數字越小出現越頻繁。例：16＝每滑 16 支插一頁（推薦的系列、課程、清單四格）；0＝不出現。兩種剛好同一個位置時，課表與 EDM 先、為你推薦往後挪一支。", unit: "支", min: 0, max: 100 },
  { key: "edmMonthsBack", group: "課表與 EDM 出現條件", label: "EDM 活動月份：從幾個月前開始", hint: "以活動日期（課程活動結束日；沒有就用 EDM 自己的日期）判斷。0＝本月 1 號起；1＝上個月起；2＝前兩個月起。每個月自動往後推，不必每月回來改。", unit: "個月前", min: 0, max: 24 },
  { key: "edmMonthsAhead", group: "課表與 EDM 出現條件", label: "EDM 活動月份：到幾個月後為止", hint: "0＝只到本月底；1＝到下個月底；99＝以後的都可以。", unit: "個月後", min: 0, max: 99 },
  { key: "edmUndated", group: "課表與 EDM 出現條件", label: "沒有活動日期的 EDM 也出現", hint: "1＝要；0＝不要（只放有日期、而且在上面月份範圍內的）。課表固定放本月課表：隨機兩個中心各一張，上下並排。", unit: "", min: 0, max: 1 },
  { key: "guestPromoEvery", group: "短影音", label: "訪客每滑幾支出現登入介紹頁", hint: "沒登入的訪客每滑這麼多支，插一張「登入註冊的好處」介紹頁（可以照常滑走；會員不會看到）；0＝不顯示。", unit: "支", min: 0, max: 100 },
  { key: "mixWindow", group: "不重複", label: "不重複的範圍", hint: "在連續這麼多支之內，檢查下面兩項（同一門課、同一個系列不可以太多）。", unit: "支", min: 2, max: 50 },
  { key: "maxSameCourse", group: "不重複", label: "範圍內同一門課最多幾支", hint: "例：範圍 10 支、這裡 1＝同一門課 10 支內最多出現 1 支。教材特別多的課程不會一直出現。", unit: "支", min: 1, max: 10 },
  { key: "maxSameSeries", group: "不重複", label: "範圍內同一個系列最多幾支", hint: "例：範圍 10 支、這裡 2＝同一個系列 10 支內最多出現 2 支。", unit: "支", min: 1, max: 10 },
  { key: "zoneRotate", group: "不重複", label: "四大專區輪流", hint: "1＝寰宇課程、寰宇教育中心、安麗官方資源、安麗品牌館輪流出現，平均分配；0＝不輪流，只照推薦分數。", unit: "", min: 0, max: 1 },
  { key: "randomPct", group: "不重複", label: "隨機程度", hint: "0＝完全照推薦分數排；100＝完全隨機。數字越大，每次打開看到的越不一樣。", unit: "%", min: 0, max: 100 },
  { key: "seriesBalance", group: "不重複", label: "系列機會平均", hint: "100＝同一個專區裡，每個系列出現的機會一樣（影片少的系列，例如美力之星，也常出現）；0＝每支影片機會一樣（影片多的系列出現得多）；中間＝介於兩者。沒有系列的課程同一個專區合成一組。", unit: "%", min: 0, max: 100 },
  ...SPACE_SETTING_DEFS.filter((d) => d.key !== "wSave" && d.key !== "maxSameKind" && d.key !== "wKindMix").map((d) =>
    d.key === "maxSameOwner"
      ? { ...d, label: "同一個系列最多連續幾支", hint: "避免一直都是同一個系列的影片。", unit: "支" }
      : d.key === "pageSize"
        ? { ...d, label: "每次載入幾支", hint: "快滑到最後時一次多載入的數量（只預先載入下一支的影片，省流量）。", unit: "支" }
        : { ...d, hint: d.hint.replace("一則內容", "一支短影音").replace("則", "支") },
  ),
];
/** 整理後台送來的設定：缺的用預設值、超出範圍的拉回範圍內。 */
export function cleanReelsSettings(v: unknown): ReelsSettings {
  const src = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_REELS_SETTINGS };
  for (const d of REELS_SETTING_DEFS) {
    const n = Number(src[d.key]);
    if (src[d.key] !== undefined && src[d.key] !== "" && Number.isFinite(n)) out[d.key] = Math.min(d.max, Math.max(d.min, Math.round(n * 100) / 100));
  }
  for (const k of ["pageSize", "maxSameOwner", "clipSec", "edmEvery", "picksEvery", "edmMonthsBack", "edmMonthsAhead", "edmUndated", "guestPromoEvery", "mixWindow", "maxSameCourse", "maxSameSeries", "zoneRotate"] as const) out[k] = Math.round(out[k]);
  return out;
}

/** 前端送來的行為紀錄。 */
export const REEL_EVENT_KINDS = ["impression", "dwell", "open", "view", "start"] as const;
export type ReelEventKind = (typeof REEL_EVENT_KINDS)[number];

/** 網址上的「秒數-密碼」（例 2083-k7f；杜杜龍 2026-12-23，伺服器在 core/reel-pass.ts 檢查）。 */
export const clipAt = (it: { clipStart: number; pass?: string }): string => `${it.clipStart}${it.pass ? `-${it.pass}` : ""}`;
export function parseClipAt(at: string | null | undefined): { start: number; pass: string | null } | null {
  const m = /^(\d{1,6})(?:-([a-z0-9]{0,12}))?$/i.exec((at ?? "").trim());
  return m ? { start: Number(m[1]), pass: m[2]?.toLowerCase() || null } : null;
}

/** 在 [lo, hi] 之間挑一段 len 秒的片段起點（r＝0～1 的亂數）；影片比片段短就從 lo 開始。 */
export function clipRange(lo: number, hi: number | null, len: number, r: number): { start: number; end: number } {
  const from = Math.max(0, Math.floor(lo));
  // 不知道影片多長（YouTube 抓不到長度）：在開頭後 5 分鐘內挑，避免超過影片長度。
  const to = hi != null && hi > from ? Math.floor(hi) : from + len + 300;
  const room = Math.max(0, to - from - len);
  const start = from + Math.floor(room * Math.min(0.999, Math.max(0, r)));
  return { start, end: Math.min(to, start + len) };
}

/**
 * 短影音播放頻率（杜杜龍 2026-12-22，後台「短影音播放頻率」）：四大專區 → 系列 → 課程／清單卡 → 區塊，每一層可以調倍數。
 * 一支影片出現的機會＝專區倍數×系列倍數×課程倍數×區塊倍數（沒設定＝1，等於照上一層）；任何一層是 0＝不出現。
 * 專區倍數也決定四大專區輪流時各輪到幾次（2＝輪到兩次）。
 */
/** lesson＝單一教材（杜杜龍 2026-12-22 加「排除名單」：可以排除到單一教材）。 */
export type ReelTuneScope = "zone" | "series" | "course" | "block" | "lesson";
export const REEL_TUNE_SCOPES: readonly ReelTuneScope[] = ["zone", "series", "course", "block", "lesson"];
/** 可以選的倍數：不出現、較少、一般（預設）、較多、很多。 */
export const REEL_TUNE_LEVELS: readonly { w: number; label: string }[] = [
  { w: 0, label: "不出現" },
  { w: 0.5, label: "較少" },
  { w: 1, label: "一般" },
  { w: 2, label: "較多" },
  { w: 3, label: "很多" },
];
export type ReelTuneNode = {
  scope: ReelTuneScope;
  key: string;
  title: string;
  /** 這一層自己設定的倍數（null＝沒設定，照上一層）。 */
  w: number | null;
  /** 底下有幾支可以播的影片教材。 */
  count: number;
  /** 目前設定下，大約佔全部短影音的百分比（不算不重複上限，只是預估）。 */
  share: number;
  children?: ReelTuneNode[];
};
export type ReelTuneSet = { scope: ReelTuneScope; key: string; w: number };
/** 整理前端送來的倍數：只收四種層級、合法的倍數（0～5）。 */
export function cleanReelTune(v: unknown): ReelTuneSet[] {
  const out = new Map<string, ReelTuneSet>();
  for (const x of Array.isArray(v) ? v : []) {
    const o = (x ?? {}) as { scope?: unknown; key?: unknown; w?: unknown };
    const scope = REEL_TUNE_SCOPES.find((s) => s === o.scope);
    const key = typeof o.key === "string" ? o.key.trim().slice(0, 120) : "";
    const w = typeof o.w === "number" && Number.isFinite(o.w) ? Math.round(Math.min(5, Math.max(0, o.w)) * 100) / 100 : NaN;
    if (scope && key && !Number.isNaN(w)) out.set(`${scope}|${key}`, { scope, key, w });
  }
  return [...out.values()].slice(0, 5000);
}

/** 短影音「誰說讚」的一位（只有名字與頭像；me＝就是我，收回讚時畫面拿掉這一位）。 */
export type ReelLiker = { name: string; avatar: string | null; me?: boolean };
