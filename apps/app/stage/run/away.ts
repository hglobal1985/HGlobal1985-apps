/** 離開短影音再回來：切到背景、按到別的分頁、換頁再按上一頁。預設離開就暫停，回來從同一秒接著播。 */
import { recall } from "./env.ts";
import { keep, type Spot } from "./memory.ts";

const BACK_KEY = "hg_reels_bg_audio"; // 「離開後繼續播放聲音」：沿用舊網站的名字，預設關（杜杜龍 2026-12-22）
export type Away = {
  sleep(): void;
  wake(): void;
  /** 真的停住了（沒有在背後繼續播聲音）。 */
  asleep(): boolean;
};
export function away(h: { shown(): boolean; /** 正有聲音在播。 */ loud(): boolean; spot(): Spot | null; stop(): void; back(gone: number): void }): Away {
  let since = 0;
  const remind = () => {
    const s = h.spot();
    if (s) keep(s);
  };
  const sleep = () => {
    remind();
    if (h.loud() && recall(BACK_KEY) === "1") return;
    since ||= Date.now();
    h.stop();
  };
  const wake = () => {
    if (!since) return;
    const gone = Date.now() - since;
    since = 0;
    h.back(gone);
  };
  document.addEventListener("visibilitychange", () => h.shown() && (document.hidden ? sleep() : wake()));
  addEventListener("pageshow", (e) => e.persisted && h.shown() && wake());
  addEventListener("pagehide", () => h.shown() && remind());
  return { sleep, wake, asleep: () => since > 0 };
}
