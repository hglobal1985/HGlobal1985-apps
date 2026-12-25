/** 伺服器先畫的頁面要用到的資料格式。畫頁面的函式全部是純函式：給資料、回一段網頁碼，不碰資料庫。 */
import type { Viewer } from "../../../../packages/shared/src/member.ts";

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
  /** 用到才下載的檔案網址：單獨的舞台、串流播放程式。 */
  stage: string;
  hls: string;
  /** App 的程式和樣式。 */
  app: { js: string[]; css: string[] };
};

/** 一開機就給 App 的資料（window.__BOOT__）：第一頁要的內容一起帶過去，App 不用再問一次。 */
export type BootData = {
  viewer: Viewer | null;
  /** 前台一打開就要用到的設定。 */
  front?: Record<string, unknown>;
  /** { "/centers/1": 內容 }，鍵是 useApi() 用的路徑。 */
  data?: Record<string, unknown>;
};
/**
 * 登入狀態：不知道的時候不可以畫成「請登入」。
 * unknown＝這次請求還沒辦法確定（例如帶著舊版網站的登入，正在換新的）。
 */
export type Who = "unknown" | "guest" | "member";
