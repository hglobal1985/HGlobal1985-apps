/** 伺服器先塞進頁面的第一批資料（window.__BOOT__），App 醒來直接用，不用再問一次。 */
import type { Run } from "./festival.ts";
import type { Viewer } from "./member.ts";
import type { PreviewInfo } from "./ops.ts";
import type { SettingKey, SettingValue } from "./settings/index.ts";

export type Boot = {
  /** 程式版本（git 編號）。 */
  sha: string;
  /** 伺服器做這一份的時間（毫秒）。手機裡存的頁也會拿來開，靠它知道是舊的、要在背後再問一次。 */
  at: number;
  viewer: Viewer | null;
  /** 有登入憑證，但這一刻還不知道是誰：不可以當成沒登入。 */
  unknown: boolean;
  /** 前台一打開就要用的設定（登記時 front=true 的那些）。 */
  front: Partial<{ [K in SettingKey]: SettingValue<K> }>;
  /** 網址（/api/v3 後面那一段）→ 內容。 */
  data: Record<string, unknown>;
  /** 接下來幾個月的節日佈景（算好的日期）：手機裡存的舊頁也靠它在對的時間換、換回來。舊的頁沒有這一格。 */
  festivals?: Run[];
  /** 現在的佈景記號（festival.ts 的 lookMark）：和這一頁的不一樣，就是佈景換新了。 */
  look?: string;
  /** 正在看預覽版（還沒上線的）：畫面最上面要有一條可以離開的橫幅。 */
  preview?: PreviewInfo;
  /** 只給超級管理員：有一個還沒上線的預覽版，他現在看的是正式版。畫面最上面提醒一條，按了就進去。 */
  fresh?: { id: string; note: string };
};
declare global {
  interface Window {
    __BOOT__?: Boot;
  }
}
/** 短網址是哪一種頁面。pick＝好幾個都對，請他選（夫妻共用一個會員編號）；none＝沒有這一頁。 */
export type AtKind = "course" | "series" | "brand" | "center" | "person" | "locker" | "list" | "recipe" | "pick" | "none";
/** 網址是什麼（GET /at?path=/013/5）：分享出去的短網址、舊網址都由伺服器回答，前台不用懂規則。 */
export type At = {
  kind: AtKind;
  id: string;
  /** 網址換過了：要改成這個（含問號後面的）。 */
  to: string | null;
  /** 這一頁接著要先拿的資料（/api/v3 的網址），伺服器會一起塞進網頁。 */
  first: string[];
  /** 工具列上的標題，頁面自己的資料還沒來時先顯示。 */
  title?: string;
  /** 再後面那一段：雲端檔案的資料夾路徑、單一檔案的編號。 */
  rest?: string;
  pick?: AtPick[];
};
export type AtPick = { name: string; sub: string; image: string | null; href: string };
export const NOWHERE: At = { kind: "none", id: "", to: null, first: [] };
