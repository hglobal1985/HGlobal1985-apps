import { useEffect } from "react";
import { Platform } from "react-native";
import { api, cachedGet, type DeviceRaw } from "@/api/client";
import { isStandalone } from "@/api/central";
import { useSession } from "@/state/session";

/**
 * 會員裝置登記（杜杜龍 2026-12-22：排除程式問題用；規則見 docs/rules/member-central.md）：登入後在背景送一次瀏覽器、型號、系統、螢幕。
 * 同一位會員在同一個瀏覽器一天最多送一次；沒有畫面、不詢問、失敗不影響使用。測試身分、檢視別人身分時不送。
 */
const KEY = "hglobal:learn:device-report";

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
    const mark = `${sub}|${new Date().toISOString().slice(0, 10)}`;
    try {
      if (localStorage.getItem(KEY) === mark) return;
    } catch {
      /* 無痕模式讀不到就照送 */
    }
    // 等開站的重要請求先跑完再送，不搶網路。
    const t = setTimeout(() => {
      void collect()
        .then((d) => api("POST", "/me/device", d))
        .then(() => localStorage.setItem(KEY, mark))
        .catch(() => undefined);
    }, 8000);
    return () => clearTimeout(t);
  }, [sub]);
  return null;
}
