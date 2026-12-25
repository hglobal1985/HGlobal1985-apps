/** 手機 App 版：還沒有接語音辨識（網頁版見 recognizer.web.ts），請使用者按鍵盤上的麥克風。 */
import type { Recognizer } from "./listen.ts";

export const recognizer = (): (new () => Recognizer) | null => null;
