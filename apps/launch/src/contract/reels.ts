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
  /** 這一次截取的片段（秒）：從 clipStart 播到 clipEnd，播完從頭重播。 */
  clipStart: number;
  clipEnd: number;
  /** 讚數＝會員的讚＋訪客的讚。 */
  likes: number;
  liked: boolean;
  /** 觀看次數＝這門課的點閱數（和課程封面「N 點閱」同一個數字，含 688 起算）。 */
  views: number;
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
export type ReelFeed = { items: ReelItem[]; cursor: string | null; total: number; /** 每幾支穿插一組四格（0＝不穿插）與輪流方式（後台設定）。 */ gridEvery: number; gridMode: number; /** 訪客每滑幾支插一張「登入的好處」頁（0＝不插；會員不顯示）。 */ promoEvery: number };

/** 穿插的四格：為你推薦（課程／系列／清單）。 */
export type ReelPick = { kind: "course" | "series" | "list"; key: string; title: string; sub: string; imageUrl: string | null; href: string; subscribed: boolean };
/** 穿插的四格：當月中心課表＋三張 EDM。 */
export type ReelEdmCard = { kind: "schedule" | "edm"; key: string; url: string; title: string; href: string | null; date: string | null; /** 這張來自哪個中心（中央的中心名稱；畫面用 centerTitle 顯示）。 */ center: string };

/** 首頁短影音設定（後台「首頁短影音設定」）＝Line雲端頻道演算法的同一組推薦權重＋短影音專用的幾項。 */
export type ReelsSettings = SpaceSettings & {
  /** 每支截取幾秒。 */
  clipSec: number;
  /** 每幾支穿插一組四格（0＝不穿插）。 */
  gridEvery: number;
  /** 兩種四格怎麼輪流：1＝輪流（推薦→EDM→推薦…）、2＝隨機、3＝只放為你推薦、4＝只放課表與 EDM。 */
  gridMode: number;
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
};
export const DEFAULT_REELS_SETTINGS: ReelsSettings = { ...DEFAULT_SPACE_SETTINGS, pageSize: 8, clipSec: 60, gridEvery: 8, gridMode: 1, guestPromoEvery: 10, mixWindow: 10, maxSameCourse: 1, maxSameSeries: 2, zoneRotate: 1, randomPct: 60 };
/** 設定頁照這份畫：短影音專用的三項在最前面，其他沿用Line雲端頻道的推薦權重說明。 */
export const REELS_SETTING_DEFS: { key: keyof ReelsSettings; group: string; label: string; hint: string; unit: string; min: number; max: number }[] = [
  { key: "clipSec", group: "短影音", label: "每支截取幾秒", hint: "從課程影片中間隨機截這麼長的一段播放，播完從頭重播（要手動滑才換下一支）。", unit: "秒", min: 10, max: 600 },
  { key: "gridEvery", group: "短影音", label: "每幾支穿插一組四格", hint: "滑過這麼多支短影音後，穿插一頁四格（為你推薦，或當月課表＋EDM）；0＝不穿插。", unit: "支", min: 0, max: 100 },
  { key: "gridMode", group: "短影音", label: "兩種四格怎麼輪流", hint: "1＝輪流（為你推薦、課表與 EDM 交替）；2＝每次隨機挑一種；3＝只放為你推薦；4＝只放課表與 EDM。", unit: "", min: 1, max: 4 },
  { key: "guestPromoEvery", group: "短影音", label: "訪客每滑幾支出現登入介紹頁", hint: "沒登入的訪客每滑這麼多支，插一張「登入註冊的好處」介紹頁（可以照常滑走；會員不會看到）；0＝不顯示。", unit: "支", min: 0, max: 100 },
  { key: "mixWindow", group: "不重複", label: "不重複的範圍", hint: "在連續這麼多支之內，檢查下面兩項（同一門課、同一個系列不可以太多）。", unit: "支", min: 2, max: 50 },
  { key: "maxSameCourse", group: "不重複", label: "範圍內同一門課最多幾支", hint: "例：範圍 10 支、這裡 1＝同一門課 10 支內最多出現 1 支。教材特別多的課程不會一直出現。", unit: "支", min: 1, max: 10 },
  { key: "maxSameSeries", group: "不重複", label: "範圍內同一個系列最多幾支", hint: "例：範圍 10 支、這裡 2＝同一個系列 10 支內最多出現 2 支。", unit: "支", min: 1, max: 10 },
  { key: "zoneRotate", group: "不重複", label: "四大專區輪流", hint: "1＝寰宇課程、寰宇教育中心、安麗官方資源、安麗品牌館輪流出現，平均分配；0＝不輪流，只照推薦分數。", unit: "", min: 0, max: 1 },
  { key: "randomPct", group: "不重複", label: "隨機程度", hint: "0＝完全照推薦分數排；100＝完全隨機。數字越大，每次打開看到的越不一樣。", unit: "%", min: 0, max: 100 },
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
  for (const k of ["pageSize", "maxSameOwner", "clipSec", "gridEvery", "gridMode", "guestPromoEvery", "mixWindow", "maxSameCourse", "maxSameSeries", "zoneRotate"] as const) out[k] = Math.round(out[k]);
  return out;
}

/** 前端送來的行為紀錄。 */
export const REEL_EVENT_KINDS = ["impression", "dwell", "open", "view"] as const;
export type ReelEventKind = (typeof REEL_EVENT_KINDS)[number];

/** 在 [lo, hi] 之間挑一段 len 秒的片段起點（r＝0～1 的亂數）；影片比片段短就從 lo 開始。 */
export function clipRange(lo: number, hi: number | null, len: number, r: number): { start: number; end: number } {
  const from = Math.max(0, Math.floor(lo));
  // 不知道影片多長（YouTube 抓不到長度）：在開頭後 5 分鐘內挑，避免超過影片長度。
  const to = hi != null && hi > from ? Math.floor(hi) : from + len + 300;
  const room = Math.max(0, to - from - len);
  const start = from + Math.floor(room * Math.min(0.999, Math.max(0, r)));
  return { start, end: Math.min(to, start + len) };
}
