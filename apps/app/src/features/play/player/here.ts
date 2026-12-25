/** 現在看不看得到畫面、離開時怎麼送出最後一筆（手機 App 版；網頁版是 here.web.ts）。 */
import { AppState } from "react-native";

export const hidden = (): boolean => AppState.currentState !== "active";
/** 手機 App 切到背景時程式還會跑一下，照平常的方法送就好。 */
export const sendLast = (_path: string, _body: unknown): boolean => false;
