/** 分享、複製（手機 App 版）。網頁版是 share.web.ts。 */
import { Platform, Share } from "react-native";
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
export async function copyText(_text: string, _said = "已複製"): Promise<boolean> {
  flashText("這個版本還不能複製", "bad");
  return false;
}
/** 分享的圖示照每支手機自己的習慣：蘋果是方框箭頭，其他是三個點。 */
export const shareIcon = (): IconName => (Platform.OS === "ios" ? "share-outline" : "share-social-outline");
