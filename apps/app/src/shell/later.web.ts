/** 畫面好了、手機有空時才需要的事（網頁版）：不放第一包。 */
import { router } from "expo-router";
import { api } from "@kit/data";
import { warmData } from "@kit/layers";
import { serverVersion } from "@kit/session";
import { watchResume } from "./resume";
import { ahead, tabNow } from "./slots.ts";
import { warmShort } from "./warm";
import { ASK_EVERY, isNewer } from "./watch.web.ts";

type Net = Navigator & { connection?: { saveData?: boolean } };

export function later(): void {
  watchVersion();
  watchResume();
  // 手指長按照片、影片不跳「儲存圖片」；電腦按右鍵照常。
  document.addEventListener("contextmenu", (e) => (e as PointerEvent).pointerType !== "mouse" && /^(IMG|VIDEO)$/.test((e.target as Element).tagName) && e.preventDefault());
  // 從短影音打開的：首頁的資料先拿好、在背後先畫好，按過去馬上有。
  if (location.pathname === "/" && !(navigator as Net).connection?.saveData)
    void warmData("/home").then(() => {
      if (tabNow.get() !== "reels") return;
      ahead.set(true);
      router.prefetch("/home");
    }, () => undefined);
  // 最常點進去的那幾種頁也先下載好：點下去馬上有，沒網路時看過的也打得開。
  setTimeout(() => void warmShort(), 4000);
}
/** 離開一陣子又回來時，問一次有沒有新版：不會一直去吵伺服器。知道有新版以後怎麼做看 watch.web.ts。 */
let asked = Date.now();
function watchVersion(): void {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || isNewer(serverVersion.get()) || Date.now() - asked < ASK_EVERY) return;
    asked = Date.now();
    void api<{ sha: string }>("GET", "/version").then((v) => v.sha && serverVersion.set(v.sha), () => undefined);
  });
}
