/** 打開別的 App：信箱、電話、LINE（手機 App 版）。網頁版是 outside.web.ts。 */
import { Linking } from "react-native";

export const openApp = (url: string): void => void Linking.openURL(url).catch(() => undefined);
