import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { inAppBrowser } from "./in-app-browser";

/**
 * 「加入主畫面」（杜杜龍 2026-11-18）：安裝成 App 後，手機推播的來源會顯示「寰宇行動大學」而不是網址，也開啟得更快。
 * Android Chrome 會送出 beforeinstallprompt，我們存起來，按鈕一按就跳出系統的安裝視窗；iPhone Safari 沒有這個事件，只能教使用者用「分享 → 加入主畫面」。
 * 這個檔案要在根版面最早 import（事件只會送一次）。
 */
type Deferred = { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: Deferred | null = null;
/**
 * 已安裝的記號（杜杜龍 2026-12-16 回報：手機早就安裝了，但每次程式更新期間重新整理，又跳出安裝橫幅；更新完再整理就沒有）。
 * 原因：更新期間瀏覽器向本站問「有沒有安裝」問不到（安裝資訊檔讀不到或回應慢），就當成沒安裝。
 * 修正：①一旦確認過已安裝（瀏覽器回答有、裝好當下、或從 App 本身開啟），就存在這台手機（localStorage `hg_app_installed`），之後一律當已安裝；
 * 只有瀏覽器真的送出「可以安裝」的事件（代表已經解除安裝）才清掉。②還沒問完瀏覽器之前先不顯示橫幅（最多等 2.5 秒）。
 */
const INSTALLED_KEY = "hg_app_installed";
const readMark = () => {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
};
const writeMark = (on: boolean) => {
  try {
    if (on) localStorage.setItem(INSTALLED_KEY, "1");
    else localStorage.removeItem(INSTALLED_KEY);
  } catch {
    /* 無痕模式等存不了：照舊判斷 */
  }
};
let installed = Platform.OS === "web" && readMark();
let checked = Platform.OS !== "web";
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const markInstalled = () => {
  installed = true;
  writeMark(true);
  emit();
};

if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as unknown as Deferred;
    // 瀏覽器願意讓你安裝＝這台目前沒裝：清掉已安裝的記號。
    installed = false;
    writeMark(false);
    checked = true;
    emit();
  });
  const done = () => {
    if (checked) return;
    checked = true;
    emit();
  };
  setTimeout(done, 2500);
  if (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true) markInstalled();
  // 這支手機已經把本站安裝成 App（例如從超派模式裝過）：Chrome 不會再送安裝許可事件，所以先問瀏覽器，已安裝就不再顯示安裝邀請（杜杜龍 2026-11-24 回報按了沒反應）。
  (navigator as unknown as { getInstalledRelatedApps?: () => Promise<unknown[]> }).getInstalledRelatedApps?.()
    .then((apps) => {
      if (apps.length) markInstalled();
      done();
    })
    .catch(() => done());
  if (!(navigator as unknown as { getInstalledRelatedApps?: unknown }).getInstalledRelatedApps) done();
  window.addEventListener("appinstalled", () => {
    deferred = null;
    markInstalled();
  });
}

export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
/**
 * iPad 的 Safari 預設「以電腦版網站瀏覽」，瀏覽器身分會寫成 Mac 電腦（Macintosh），只能從「有觸控螢幕」分辨出是 iPad（杜杜龍 2026-11-18：iPad 也要顯示安裝提醒）。
 */
export const isIpad = () =>
  typeof navigator !== "undefined" && (/iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && (navigator.maxTouchPoints ?? 0) > 1));
export const isIos = () => typeof navigator !== "undefined" && (/iPhone|iPod/.test(navigator.userAgent) || isIpad());
/** 這台是「平板」還是「手機」（杜杜龍 2026-11-26：iPad 上不要寫「手機」）：iPad、沒有 Mobile 字樣的 Android 算平板，其餘算手機。 */
export const deviceNoun = (): "平板" | "手機" =>
  typeof navigator !== "undefined" && (isIpad() || (/Android/i.test(navigator.userAgent) && !/Mobile/i.test(navigator.userAgent))) ? "平板" : "手機";
/** 手機或平板（Android 手機與平板、iPhone、iPad）；一般電腦不算。 */
const isMobile = () => typeof navigator !== "undefined" && (/Android|iPhone|iPod/i.test(navigator.userAgent) || isIpad());

/**
 * iPhone／iPad 在教學第一個畫面按「我已經安裝，不要再提醒」＝當作已安裝（同日改：原本是關掉教學就算，改成由使用者自己按大按鈕）（杜杜龍 2026-12-17 回報：iPad 明明裝了三次，Safari 還是每頁跳安裝橫幅）。
 * 原因：蘋果不讓 Safari 知道主畫面有沒有裝過（Safari 和主畫面的 App 各存各的），所以在 Safari 永遠判斷成「還沒裝」。
 * 做法：使用者按了那顆大按鈕，就在這個瀏覽器記下已安裝，之後不再跳橫幅與邀請卡。Android 不受影響（瀏覽器自己會回答）。
 */
export function markIosInstallDone(): void {
  if (Platform.OS === "web" && isIos()) markInstalled();
}

/** 這個瀏覽器能不能（也值得）請使用者加入主畫面：手機或平板網頁（含 iPad）、還沒安裝、不是 App 內建瀏覽器（那裡裝不了，另有紅色警示條）。 */
export function canSuggestInstall(): boolean {
  return Platform.OS === "web" && checked && isMobile() && !isStandalone() && !installed && !inAppBrowser();
}

/** Android：跳出系統安裝視窗；回傳 true＝使用者同意。沒有事件（iPhone 等）回傳 null，呼叫端改顯示教學。 */
export async function installNative(): Promise<boolean | null> {
  // Android 的安裝許可事件有時要等幾秒才送來（杜杜龍 2026-11-24：至尊頁按了卻變成要手動操作）：還沒收到就先等最多 3 秒，收到就直接跳出系統安裝視窗。
  if (!deferred && !isIos() && isMobile()) {
    await new Promise<void>((resolve) => {
      const done = () => {
        subs.delete(done);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, 3000);
      subs.add(done);
    });
  }
  if (!deferred) return null;
  const d = deferred;
  deferred = null;
  await d.prompt();
  const r = await d.userChoice;
  emit();
  return r.outcome === "accepted";
}

export function useInstallState(): { suggest: boolean; native: boolean } {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
  return { suggest: canSuggestInstall(), native: !!deferred };
}

/** 這次沒等到系統安裝視窗：Android 多半是「已經裝過了」，呼叫端要提醒從桌面開啟。 */
export const likelyInstalledAndroid = () => !isIos() && isMobile();
