import { HOME_NAME } from "@shared/tab-title.ts";

/** 伺服器說送到了、手機卻沒跳出來時要檢查的地方。會員的通知設定只列他這一台的；後台三種都列。 */
export const CHECK: Record<"ios" | "android" | "desk", string[]> = {
  ios: ["「設定 › 通知 › 行動大學」要打開「允許通知」和「橫幅」", "同一頁的「即時通知摘要」要關掉，不然會集中到固定時間才一起出現", "「勿擾」「專注模式」要關掉", "要從主畫面的圖示打開，不是從 Safari"],
  android: ["手機的「設定 › 應用程式 › Chrome（或行動大學）› 通知」要打開", "同一頁的「電池」要選「不受限制」，不然螢幕關著時會很晚才跳出來", "Chrome 右上角 ⋮ › 設定 › 通知：這個網站要「允許」", "「勿擾模式」要關掉"],
  desk: ["電腦的「系統設定 › 通知 › Chrome」要允許，樣式選「橫幅」或「提示」", "Chrome 網址列左邊的圖示 › 通知：要「允許」", "「勿擾」「專注模式」要關掉", "Chrome 要開著（縮小沒關係），整個關掉就收不到"],
};

/** 之前按過「不允許」：網站不能再問一次，只能請他自己去打開。依手機、瀏覽器寫清楚按哪裡。 */
export type Browser = "app" | "samsung" | "edge" | "firefox" | "safari" | "chrome";
export function browserOf(ua: string, fromHome: boolean): Browser {
  if (fromHome) return "app";
  return /SamsungBrowser/.test(ua) ? "samsung" : /Edg(A|iOS)?\//.test(ua) ? "edge" : /Firefox|FxiOS/.test(ua) ? "firefox" : /Chrome|CriOS/.test(ua) ? "chrome" : /Safari/.test(ua) ? "safari" : "chrome";
}
export function unblockSteps(os: "ios" | "android" | "desk", b: Browser): string[] {
  if (os === "ios") return ["打開手機的「設定」", `點「通知」，往下找到「${HOME_NAME}」`, "打開「允許通知」"];
  if (os === "android") {
    if (b === "app") return [`在桌面長按「${HOME_NAME}」的圖示`, "點「應用程式資訊」（有的手機是一個驚嘆號）", "點「通知」，打開「允許通知」"];
    if (b === "samsung") return ["點瀏覽器右下角的「三條線」，再點「設定」", "點「網站和下載」，再點「網站通知」", "找到這個網站，打開它"];
    if (b === "firefox") return ["點網址列左邊的「鎖頭」", "點「通知」，改成「允許」"];
    return ["點網址列左邊的圖示", "點「權限」，再點「通知」", "打開「允許通知」"];
  }
  if (b === "safari") return ["點螢幕最上面的「Safari」，再點「設定」", "點「網站」，再點左邊的「通知」", "找到這個網站，改成「允許」"];
  if (b === "app") return ["點視窗最上面的「⋮」或「⋯」，再點「應用程式資訊」", "把「通知」改成「允許」"];
  return ["點網址列左邊的圖示", "把「通知」改成「允許」"];
}
