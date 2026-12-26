/** 離開短影音再回來：切到背景、按到別的分頁、換頁再按上一頁。預設離開就暫停，回來從同一秒接著播。 */
import { REEL_KEYS } from "../../../../packages/shared/src/stage.ts";
import { recall } from "./env.ts";
import { keep, type Spot } from "./memory.ts";

export type Away = {
  /** quiet＝就算打開了「離開以後繼續播聲音」也要停。 */
  sleep(quiet?: boolean): void;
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
  const sleep = (quiet = false) => {
    remind();
    if (!quiet && h.loud() && recall(REEL_KEYS.back) === "1") return;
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
