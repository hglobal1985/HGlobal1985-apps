import { useEffect, useSyncExternalStore } from "react";
import type { CaptionFont } from "./caption-style";

/**
 * 字幕字體自動下載（杜杜龍 2026-12-17）：選了圓體／細明體，而這台裝置沒有內建那種字，就自動下載免費開源字型（SIL OFL 授權）：
 * 圓體＝jf open 粉圓（Huninn）、細明體＝Noto Serif TC（思源宋體）、楷體＝霞鶩文楷、像素體＝俐方體11號、海報體＝WDXL 潤飾字體。檔案放在網站自己的 /fonts/（存在雲端儲存空間，見 apps/launch/big-static）（各約 1.3～2MB，常用字），
 * 下載一次後存在這台裝置（Cache Storage），之後不用再下載。黑體用系統字，不下載。
 */
export type FontStatus = { state: "idle" | "local" | "loading" | "ready" | "error"; pct: number };
const WEB: Record<Exclude<CaptionFont, "hei">, { family: string; url: string; local: string[]; label: string; size?: number }> = {
  yuan: { family: "HG Huninn", url: "/fonts/huninn-tc.woff2", local: ["Yuanti TC", "jf-openhuninn-2.0", "jf-openhuninn-2.1", "Huninn"], label: "jf open 粉圓" },
  ming: { family: "HG Noto Serif TC", url: "/fonts/noto-serif-tc.woff2", local: ["Songti TC", "PMingLiU", "MingLiU", "Noto Serif TC", "Noto Serif CJK TC", "Source Han Serif TC"], label: "思源宋體" },
  kai: { family: "HG WenKai TC", url: "/fonts/lxgw-wenkai-tc.woff2", local: ["LXGW WenKai TC", "Kaiti TC", "BiauKai", "DFKai-SB"], label: "霞鶩文楷", size: 1_952_032 },
  pixel: { family: "HG Cubic 11", url: "/fonts/cubic-11.woff2", local: ["Cubic 11"], label: "俐方體11號", size: 400_228 },
  poster: { family: "HG Lubrifont TC", url: "/fonts/wdxl-lubrifont-tc.woff2", local: ["WDXL Lubrifont TC"], label: "潤飾字體", size: 1_380_340 },
};
export const captionFontLabel = (f: CaptionFont) => (f === "hei" ? "" : WEB[f].label);
const READY: FontStatus = { state: "ready", pct: 100 };
const IDLE: FontStatus = { state: "idle", pct: 0 };
const status: Partial<Record<CaptionFont, FontStatus>> = {};
const listeners = new Set<() => void>();
const set = (f: CaptionFont, s: FontStatus) => {
  status[f] = s;
  listeners.forEach((l) => l());
};

/** 裝置有沒有內建這個字：畫同一個字，和只用備用字體時的圖比一比（中文字每個一樣寬，不能用量寬度的老方法）。 */
function hasLocal(name: string): boolean {
  try {
    const draw = (font: string) => {
      const cv = document.createElement("canvas");
      cv.width = 96;
      cv.height = 48;
      const g = cv.getContext("2d")!;
      g.font = `32px ${font}`;
      g.textBaseline = "top";
      g.fillText("永體", 4, 4);
      return cv.toDataURL();
    };
    return draw(`"${name}", sans-serif`) !== draw("sans-serif") && draw(`"${name}", serif`) !== draw("serif");
  } catch {
    return false;
  }
}

async function download(url: string, size: number, onPct: (p: number) => void): Promise<ArrayBuffer> {
  const cache = await globalThis.caches?.open("hg-caption-fonts").catch(() => null);
  const hit = await cache?.match(url).catch(() => null);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error("download failed");
  const total = Number(res.headers.get("content-length")) || size;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onPct(Math.min(99, Math.round((got / total) * 100)));
  }
  const buf = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    buf.set(c, at);
    at += c.length;
  }
  void cache?.put(url, new Response(buf, { headers: { "content-type": "font/woff2" } })).catch(() => undefined);
  return buf.buffer;
}

/** 確保這個字體可以用（沒有就下載）。重複呼叫沒關係；失敗後再呼叫＝重試。 */
export function ensureCaptionFont(f: CaptionFont) {
  if (f === "hei") return;
  const now = status[f]?.state;
  if (now && now !== "error") return;
  const w = WEB[f];
  if (w.local.some(hasLocal)) return set(f, { state: "local", pct: 100 });
  set(f, { state: "loading", pct: 0 });
  download(w.url, w.size ?? 1_350_000, (pct) => set(f, { state: "loading", pct }))
    .then(async (buf) => {
      const face = new FontFace(w.family, buf);
      await face.load();
      document.fonts.add(face);
      set(f, READY);
    })
    .catch(() => set(f, { state: "error", pct: 0 }));
}

/** 這個字體目前的狀態（會自動開始準備）。 */
export function useCaptionFont(f: CaptionFont): FontStatus {
  const all = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => status[f], () => undefined);
  useEffect(() => ensureCaptionFont(f), [f]);
  return f === "hei" ? READY : (all ?? IDLE);
}
