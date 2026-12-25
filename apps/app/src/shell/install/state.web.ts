/**
 * 加到手機主畫面（網頁版）。安卓的瀏覽器會自己說「可以安裝」，按一下就裝好；iPhone、iPad 沒有這回事，只能教他怎麼按。
 * 已經裝過的不可以再提：瀏覽器回答有、剛裝好、從主畫面打開過、或 iPhone 使用者自己說裝過了，都記在這支手機上。
 * 記號沿用舊網站的名字，換成新版不會又跳出來；只有瀏覽器真的又說「可以安裝」（代表移除過）才清掉（杜杜龍 2026-12-16、17）。
 */
import { fromHomeIcon } from "@kit/session/old";
import { createStore, kv } from "@kit/store";
import { inAppNow } from "../../../../../packages/server-shared/src/in-app-ua.ts";
import type { Installed } from "./state.ts";

type Ask = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
/** 網頁開頭的小程式先收下來的（stage/run/head.ts）。 */
const box = window as { hgInstall?: Ask | null };
const MARK = "hg_app_installed";

const ua = navigator.userAgent;
/** iPad 預設自稱是 Mac 電腦，只能從「有觸控螢幕」分辨。 */
export const isIpad = (): boolean => /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const isIos = (): boolean => /iPhone|iPod/.test(ua) || isIpad();
export const deviceNoun = (): "手機" | "平板" => (isIpad() || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "平板" : "手機");

const can = createStore(false);
const done = (): void => {
  kv.set(MARK, "1");
  can.set(false);
};
let begun = false;
/** 第一次有畫面要用才開始問。 */
function begin(): void {
  if (begun) return;
  begun = true;
  if (fromHomeIcon()) return done();
  if (!isIos() && !/Android/i.test(ua)) return;
  if (inAppNow()) return;
  window.addEventListener("appinstalled", () => {
    box.hgInstall = null;
    done();
  });
  const allowed = () => {
    kv.del(MARK);
    can.set(true);
  };
  window.addEventListener("hg-install", allowed);
  if (box.hgInstall) return allowed();
  if (kv.get(MARK) === "1") return;
  if (isIos()) return can.set(true);
  // 裝過的安卓不會再說「可以安裝」，所以直接問它有沒有裝；網站更新中問不到的時候等一下，不可以當成沒裝
  const ask = (navigator as { getInstalledRelatedApps?: () => Promise<unknown[]> }).getInstalledRelatedApps;
  void (ask ? ask.call(navigator) : Promise.resolve([])).then(
    (apps) => (apps.length ? done() : setTimeout(() => kv.get(MARK) !== "1" && can.set(true), 2500)),
    () => undefined,
  );
}
export function useCanInstall(): boolean {
  begin();
  return can.use();
}
/** iPhone、iPad 上他自己按「我已經安裝，不要再提醒」：蘋果不讓網頁知道裝過沒有。 */
export const saidInstalled = done;

/** 按「安裝」：done 裝好了、no 他按了取消、teach 這台只能照圖自己按。 */
export async function install(): Promise<Installed> {
  if (!box.hgInstall && !isIos())
    await new Promise<void>((ok) => {
      const t = setTimeout(ok, 3000);
      window.addEventListener("hg-install", () => (clearTimeout(t), ok()), { once: true });
    });
  const ask = box.hgInstall;
  if (!ask) return "teach";
  box.hgInstall = null;
  await ask.prompt();
  if ((await ask.userChoice).outcome !== "accepted") return "no";
  done();
  return "done";
}
