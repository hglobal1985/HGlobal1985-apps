/** 伺服器先畫的頁面要用到的資料格式。畫頁面的函式全部是純函式：給資料、回一段網頁碼，不碰資料庫。 */
import type { AtKind, Boot } from "../../../../packages/shared/src/boot.ts";

/** 分享到 LINE、Facebook 時的預覽卡，也是瀏覽器分頁上的標題。 */
export type Meta = {
  /** 分享預覽卡的標題。 */
  title: string;
  /** 只有這一頁自己的名字（不含站名）；相簿的每一層用它當工具列的標題。 */
  name?: string;
  /** 瀏覽器分頁上的標題（tabTitle）；沒給就用預覽卡的。 */
  tab?: string;
  description?: string;
  /** 這一頁的完整網址（https://…）。 */
  url: string;
  /** 預覽圖的完整網址；沒給就用網站的預覽卡。 */
  image?: string | null;
  /** 第一眼看到的圖（分享的短影音的封面），寫在檔頭先抓。 */
  first?: string | null;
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
  /** 經典校園以外的佈景：外框和舞台多出來的樣式、內建瀏覽器那一頁的程式。舊的 shell.json 沒有。 */
  skins?: Record<string, { css: string; guide: string }>;
  /** 佈景的檔案是哪一份（內容編號）：佈景有改才會變。舊的 shell.json 沒有。 */
  look?: string;
  /** 先畫的真內容要用的圖示：名稱 → SVG 內容。舊的 shell.json 沒有。 */
  icons?: Record<string, string>;
  /** 用到才下載的檔案網址：單獨的舞台、串流播放程式。 */
  stage: string;
  hls: string;
  /** App 的程式和樣式；pages＝哪個網址要先下載哪些程式檔（apps/app/scripts/pages-map.mjs 產生，越明確的越前面）。 */
  app: { js: string[]; css: string[]; pages?: [match: string, files: string[]][]; /** 短網址查到是哪一種頁以後，還要這些。 */ kinds?: Partial<Record<AtKind, string[]>>; /** 經典校園以外的佈景要的程式檔。 */ skins?: Record<string, string[]> };
};

/** 這一頁自己要用的程式檔：跟著網頁一起先叫瀏覽器下載，不用等 App 跑起來才去抓。 */
export function pageFiles(a: Pick<ShellAssets, "app">, path: string, kind?: AtKind): string[] {
  const [re, own] = a.app.pages?.find(([x]) => new RegExp(x).test(path)) ?? ["", []];
  // 沒有自己的路由檔、什麼網址都收的那一個（短網址）：真正要畫的是裡面那一種頁。
  const more = kind && re === ANY ? a.app.kinds?.[kind] : undefined;
  return more ? [...new Set([...own, ...more])] : own;
}

/** app/[...path].tsx 的比對式（apps/app/src/shell/match.ts 產生的）。 */
const ANY = "^\\/.+\\/?$";

/** 一開機就給 App 的資料（window.__BOOT__）；格式的正本在 packages/shared/src/boot.ts。 */
export type BootData = Boot;
/**
 * 登入狀態：不知道的時候不可以畫成「請登入」。
 * unknown＝帶著登入憑證、但這一刻還不知道是誰（會員中心忙，或舊版網站的登入正在換新的）。
 */
export type Who = "unknown" | "guest" | "member";
export const whoOf = (b: Pick<Boot, "viewer" | "unknown">): Who => (b.viewer ? "member" : b.unknown ? "unknown" : "guest");
