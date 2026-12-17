import type { CaptionFont } from "./caption-style";

/** 手機 App 版：字幕用系統字，不下載字型（網頁版在 caption-fonts.web.ts）。 */
export type FontStatus = { state: "idle" | "local" | "loading" | "ready" | "error"; pct: number };
export const captionFontLabel = (_f: CaptionFont) => "";
export function ensureCaptionFont(_f: CaptionFont) {}
export function useCaptionFont(_f: CaptionFont): FontStatus {
  return { state: "ready", pct: 100 };
}
