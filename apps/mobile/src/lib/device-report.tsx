import { useEffect } from "react";
import { Platform } from "react-native";
import { api, cachedGet, type DeviceRaw } from "@/api/client";
import { isStandalone } from "@/api/central";
import { useSession } from "@/state/session";

/**
 * 會員裝置登記（杜杜龍 2026-12-22：排除程式問題用；規則見 docs/rules/member-central.md）：登入後在背景送一次瀏覽器、型號、系統、螢幕。
 * 沒有畫面、不詢問、失敗不影響使用。測試身分、檢視別人身分時不送。
 * 「最近使用」要準（杜杜龍 2026-12-23）：以前一天只送一次、而且只在整個 App 重新開啟時才送，手機從背景切回來都不算，時間停在很久以前。
 * 現在開啟、從背景切回來、一直開著用，只要離上次登記超過一小時就再送一次。
 */
const KEY = "hglobal:learn:device-report";
const EVERY = 3600_000;

async function collect(): Promise<DeviceRaw> {
  const nav = navigator as Navigator & {
    userAgentData?: { getHighEntropyValues?: (k: string[]) => Promise<{ model?: string; platform?: string; platformVersion?: string }> };
    connection?: { effectiveType?: string };
    deviceMemory?: number;
  };
  // 安卓 Chrome、三星瀏覽器把型號藏在這裡（網址列的瀏覽器代號只寫「K」）；iPhone 沒有這個功能。
  const hint = await nav.userAgentData?.getHighEntropyValues?.(["model", "platformVersion"]).catch(() => null);
  const v = await cachedGet<{ sha?: string | null }>("/version", 60_000).catch(() => null);
  return {
    ua: nav.userAgent,
    w: screen.width,
    h: screen.height,
    dpr: window.devicePixelRatio || 1,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    standalone: isStandalone(),
    model: hint?.model ?? "",
    osVer: hint?.platform === "Android" ? (hint.platformVersion ?? "") : "",
    touch: nav.maxTouchPoints > 1,
    lang: nav.language,
    net: nav.connection?.effectiveType ?? "",
    memory: nav.deviceMemory ?? 0,
    app: v?.sha?.slice(0, 7) ?? "",
  };
}

export function DeviceReport() {
  const { member } = useSession();
  const sub = member && !member.demo && !member.viewAs ? member.sub : null;
  useEffect(() => {
    if (Platform.OS !== "web" || !sub) return;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const last = () => {
      try {
        const [who, at] = (localStorage.getItem(KEY) ?? "").split("|");
        return who === sub ? Number(at) || 0 : 0;
      } catch {
        return 0; // 無痕模式讀不到就照送
      }
    };
    const send = () => {
      if (busy || document.visibilityState !== "visible" || Date.now() - last() < EVERY) return;
      busy = true;
      void collect()
        .then((d) => api("POST", "/me/device", d))
        .then(() => localStorage.setItem(KEY, `${sub}|${Date.now()}`))
        .catch(() => undefined)
        .finally(() => (busy = false));
    };
    // 等開站（或切回來）的重要請求先跑完再送，不搶網路。
    const soon = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(send, ms);
    };
    const seen = () => document.visibilityState === "visible" && soon(3000);
    soon(8000);
    document.addEventListener("visibilitychange", seen);
    const again = setInterval(send, EVERY / 4);
    return () => {
      clearTimeout(timer);
      clearInterval(again);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [sub]);
  return null;
}
