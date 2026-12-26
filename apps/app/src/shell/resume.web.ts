/**
 * 縮小以後第一次回來整片白、點了沒反應（杜杜龍 2026-12-20 安卓主畫面 App 實測：要再縮小、再打開一次才正常）。
 * 那時候網頁的程式其實還在跑，只是手機系統沒有把新畫面交給瀏覽器：
 *  1. 回來的那一刻先輕輕碰一下整頁（透明度 0.999 → 1），逼瀏覽器重畫一次。
 *  2. 兩秒內畫面都沒有更新＝卡住了：再碰一次；再一秒半還是不動就自動重新載入。
 *     停在哪一頁、捲到哪、播到第幾秒都存好了（@kit/layers 的 stay），所以會回到原處；一分鐘最多一次。
 *  3. 每次回來多久有畫面都記一次速度（後台「網站健康」）；超過一秒半、或卡住，另外送一則回報（只有時間和頁面，不記是誰）。
 */
import { api } from "@kit/data";
import { tabKv } from "@kit/store";
import { speed } from "@/features/ops/speed";

const KEY = "hg-resume-stall";
function nudge(): void {
  const r = document.documentElement;
  r.style.opacity = "0.999";
  setTimeout(() => (r.style.opacity = ""), 60);
}
const tell = (kind: "resume_slow" | "resume_stall", ms: number): void =>
  void api("POST", "/client-errors", { page: window.location.pathname, kind, message: `回到畫面後 ${ms} 毫秒才有畫面` }, { keepalive: true }).catch(() => undefined);

function back(): void {
  const begin = Date.now();
  let drawn = false;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      drawn = true;
      const ms = Date.now() - begin;
      speed("back", ms);
      if (ms > 1500) tell("resume_slow", ms);
    }),
  );
  nudge();
  setTimeout(() => {
    if (drawn || document.hidden) return;
    nudge();
    setTimeout(() => {
      if (drawn || document.hidden) return;
      tell("resume_stall", Date.now() - begin);
      if (Date.now() - Number(tabKv.get(KEY) ?? 0) < 60_000) return;
      tabKv.set(KEY, String(Date.now()));
      speed("saved", 1);
      window.location.reload();
    }, 1500);
  }, 2000);
}
export const watchResume = (): void => document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && back());
