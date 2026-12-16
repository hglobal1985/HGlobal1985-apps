import { useEffect, useState } from "react";
import { Platform } from "react-native";

/**
 * 影片、音檔的長度（秒）。伺服器有記（LINE 傳來、App 上傳時量到的）就直接用；
 * 舊檔案沒記長度時，網頁版只讀檔案開頭的資訊算出長度（不會下載整個檔，杜杜龍 2026-12-16：影片、音檔顯示幾分幾秒）。
 */
export function useMediaDuration(url: string | null | undefined, known: number, media: boolean): number {
  const [sec, setSec] = useState(known);
  useEffect(() => {
    setSec(known);
    if (known > 0 || !media || !url || Platform.OS !== "web" || typeof document === "undefined") return;
    const el = document.createElement("video");
    el.preload = "metadata";
    el.muted = true;
    const done = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setSec(el.duration);
    };
    el.addEventListener("loadedmetadata", done, { once: true });
    el.src = url;
    return () => {
      el.removeEventListener("loadedmetadata", done);
      el.removeAttribute("src");
      el.load();
    };
  }, [url, known, media]);
  return sec;
}

/** 幾分幾秒（例：1分05秒、45秒、1小時2分）。 */
export function minSecText(sec: number): string {
  const s = Math.round(sec);
  if (s <= 0) return "";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h}小時${m}分`;
  return m ? `${m}分${String(r).padStart(2, "0")}秒` : `${r}秒`;
}
