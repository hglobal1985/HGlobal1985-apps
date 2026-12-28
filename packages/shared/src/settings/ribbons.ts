/** 課程卡上的標記：左上角「已聽完」，右上角「倒數」「進行中」「已結束」。文字和開不開由後台決定；{n}＝還有幾天。 */
export type Ribbon = { on: boolean; text: string };
export type RibbonKey = "done" | "soon" | "now" | "over";
export type Ribbons = Record<RibbonKey, Ribbon>;
/** 「進行中」「已結束」「倒數」（2026-12-28）都是杜杜龍自己關掉的：每一張都標只會變成雜訊。要用再到後台「課程卡的標記」打開。 */
export const RIBBONS: Ribbons = {
  done: { on: true, text: "已聽完" },
  soon: { on: false, text: "倒數 {n} 天" },
  now: { on: false, text: "進行中" },
  over: { on: false, text: "已結束" },
};
export const RIBBON_MAX = 8;
export function cleanRibbons(v: unknown): Ribbons {
  const all = (v && typeof v === "object" ? v : {}) as Partial<Record<RibbonKey, Partial<Ribbon> | null>>;
  const one = (k: RibbonKey): Ribbon => {
    const x = all[k];
    const text = typeof x?.text === "string" ? [...x.text.trim()].slice(0, RIBBON_MAX).join("") : "";
    return { on: typeof x?.on === "boolean" ? x.on : RIBBONS[k].on, text: text || RIBBONS[k].text };
  };
  return { done: one("done"), soon: one("soon"), now: one("now"), over: one("over") };
}
