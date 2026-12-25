/** 伺服器先塞進頁面的第一批資料（window.__BOOT__），App 醒來直接用，不用再問一次。 */
import type { Viewer } from "./member.ts";
import type { SettingKey, SettingValue } from "./settings/index.ts";

export type Boot = {
  /** 程式版本（git 編號）。 */
  sha: string;
  viewer: Viewer | null;
  /** 有登入憑證，但這一刻還不知道是誰：不可以當成沒登入。 */
  unknown: boolean;
  /** 前台一打開就要用的設定（登記時 front=true 的那些）。 */
  front: Partial<{ [K in SettingKey]: SettingValue<K> }>;
  /** 網址（/api/v3 後面那一段）→ 內容。 */
  data: Record<string, unknown>;
};
declare global {
  interface Window {
    __BOOT__?: Boot;
  }
}
/** 短網址是什麼（GET /at?path=/013/5）。first＝這一頁接著要先拿的資料，伺服器會一起塞。 */
export type At = { kind: "course" | "series" | "center" | "person" | "none"; id: string; /** 網址換過了：要改成這個。 */ to: string | null; first: string[] };
