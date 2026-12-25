/**
 * 選了圓體、細明體…而這台裝置沒有內建時，自動下載免費的開源字型（都放在自己的網站，授權檔在旁邊）。
 * 下載過的留在這台裝置，之後不用再下載。黑體用系統的，不下載。
 */
import { useEffect } from "react";
import { createStore } from "@kit/store";
import type { CcFont } from "./style.ts";

export type FontState = "ready" | "loading" | "error";
const WEB: Partial<Record<CcFont, { family: string; url: string; local: readonly string[] }>> = {
  yuan: { family: "HG Huninn", url: "/fonts/huninn-tc.woff2", local: ["Yuanti TC", "jf-openhuninn-2.0"] },
  ming: { family: "HG Noto Serif TC", url: "/fonts/noto-serif-tc.woff2", local: ["Songti TC", "PMingLiU", "Noto Serif TC", "Noto Serif CJK TC"] },
  kai: { family: "HG WenKai TC", url: "/fonts/lxgw-wenkai-tc.woff2", local: ["LXGW WenKai TC", "Kaiti TC", "BiauKai", "DFKai-SB"] },
  pixel: { family: "HG Cubic 11", url: "/fonts/cubic-11.woff2", local: ["Cubic 11"] },
  poster: { family: "HG Lubrifont TC", url: "/fonts/wdxl-lubrifont-tc.woff2", local: ["WDXL Lubrifont TC"] },
};
const states = createStore<Partial<Record<CcFont, FontState>>>({});
const put = (f: CcFont, s: FontState) => states.set((old) => ({ ...old, [f]: s }));

/** 這台有沒有這個字：畫同一個字，和只用備用字體畫的比一比（中文每個字一樣寬，不能量寬度）。 */
function has(name: string): boolean {
  const draw = (font: string): string => {
    const cv = Object.assign(document.createElement("canvas"), { width: 96, height: 48 });
    const g = cv.getContext("2d")!;
    g.font = `32px ${font}`;
    g.textBaseline = "top";
    g.fillText("永體", 4, 4);
    return cv.toDataURL();
  };
  return ["sans-serif", "serif"].every((x) => draw(`"${name}", ${x}`) !== draw(x));
}
async function fetchFont(f: CcFont): Promise<void> {
  const w = WEB[f];
  if (!w || states.get()[f] === "ready" || states.get()[f] === "loading") return;
  try {
    if (w.local.some(has)) return put(f, "ready");
    put(f, "loading");
    const box = await globalThis.caches?.open("hg-caption-fonts").catch(() => null);
    const res = (await box?.match(w.url).catch(() => null)) ?? (await fetch(w.url));
    if (!res.ok) throw new Error("下載失敗");
    void box?.put(w.url, res.clone()).catch(() => undefined);
    document.fonts.add(await new FontFace(w.family, await res.arrayBuffer()).load());
    put(f, "ready");
  } catch {
    put(f, "error");
  }
}
export function useCcFont(f: CcFont): FontState {
  useEffect(() => void fetchFont(f), [f]);
  return states.use((s) => (WEB[f] ? (s[f] ?? "loading") : "ready"));
}
