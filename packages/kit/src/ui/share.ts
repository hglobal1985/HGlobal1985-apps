/** 分享、複製（手機 App 版）。網頁版是 share.web.ts。 */
import { Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { apiUrl } from "../data/client.ts";
import { flashText } from "./flash.ts";
import type { IconName } from "./icon-types.ts";

export type ShareWhat = { title: string; /** 網址或站內路徑。 */ url: string; text?: string };
/** 站內路徑 → 整個網址（畫行動條碼、複製用）。 */
export const fullUrl = (url: string): string => apiUrl(url);
export async function shareLink({ title, url, text }: ShareWhat): Promise<boolean> {
  const full = fullUrl(url);
  const r = await Share.share({ title, message: [text ?? title, full].join("\n") }).catch(() => null);
  return r?.action === Share.sharedAction;
}
export async function copyText(text: string, said = "已複製"): Promise<boolean> {
  const ok = await Clipboard.setStringAsync(text).catch(() => false);
  flashText(ok ? said : "這支手機不能複製", ok ? "good" : "bad");
  return ok;
}
/** 剛剛在別的地方複製的文字；拿不到是 null。 */
export const pasteText = (): Promise<string | null> => Clipboard.getStringAsync().catch(() => null);
/** 分享的圖示照每支手機自己的習慣：蘋果是方框箭頭，其他是三個點。 */
export const shareIcon = (thin?: "thin"): IconName => (Platform.OS === "ios" ? "share-outline" : thin ? "hg-share-dots" : "share-social-outline");
