/** 字幕的字體（手機 App 版用系統的字，不下載；網頁版看 fonts.web.ts）。 */
import type { CcFont } from "./style.ts";

export type FontState = "ready" | "loading" | "error";
export const useCcFont = (_font: CcFont): FontState => "ready";
