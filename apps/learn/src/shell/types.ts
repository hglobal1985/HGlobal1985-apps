/** 伺服器先畫的頁面要用到的資料格式。畫頁面的函式全部是純函式：給資料、回一段網頁碼，不碰資料庫。 */
import type { Boot } from "../../../../packages/shared/src/boot.ts";

/** 分享到 LINE、Facebook 時的預覽卡，也是瀏覽器分頁上的標題。 */
export type Meta = {
  title: string;
  description?: string;
  /** 這一頁的完整網址（https://…）。 */
  url: string;
  /** 預覽圖的完整網址；沒給就用網站的預覽卡。 */
  image?: string | null;
  /** false＝不讓搜尋引擎收錄（後台、個人資料）。 */
  index?: boolean;
};

/** 打包產生的（apps/app/stage/build.mjs 的 shell.json，App 的檔名由 apps/app/scripts/build.mjs 補上）。 */
export type ShellAssets = {
  /** 版本（git 編號）。 */
  v: string;
  /** 直接寫進網頁的：舞台的樣式與程式、外框的樣式與程式、開頭小程式、內建瀏覽器那一頁的程式。 */
  css: string;
  js: string;
  frameCss: string;
  frameJs: string;
  head: string;
  guide: string;
  /** 上面那些程式的內容編號（sha256-…）：安全設定只准這幾段執行（headers.ts）。 */
  hashes: string[];
  /** 用到才下載的檔案網址：單獨的舞台、串流播放程式。 */
  stage: string;
  hls: string;
  /** App 的程式和樣式。 */
  app: { js: string[]; css: string[] };
};

/** 一開機就給 App 的資料（window.__BOOT__）；格式的正本在 packages/shared/src/boot.ts。 */
export type BootData = Boot;
/**
 * 登入狀態：不知道的時候不可以畫成「請登入」。
 * unknown＝帶著登入憑證、但這一刻還不知道是誰（會員中心忙，或舊版網站的登入正在換新的）。
 */
export type Who = "unknown" | "guest" | "member";
export const whoOf = (b: Pick<Boot, "viewer" | "unknown">): Who => (b.viewer ? "member" : b.unknown ? "unknown" : "guest");
