/** 剪 50 秒（手機 App）：App 裡沒有瀏覽器的影片工具，請用瀏覽器打開這一頁。 */
import type { OpenTape } from "./cutter-types.ts";

export type { Piece, Tape } from "./cutter-types.ts";
export const canCut = (): boolean => false;
export const openTape: OpenTape = () => Promise.reject(new Error("請用手機或電腦的瀏覽器打開這一頁，就可以剪影片"));
