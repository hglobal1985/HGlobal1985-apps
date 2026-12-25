/** 把圖存到手機（手機 App 版）：先用系統的分享選單，裡面有「儲存影像」。網頁版是 save-image.web.ts。 */
import { Share } from "react-native";
import { apiUrl } from "../data/client.ts";

export async function saveImage(url: string, name: string): Promise<boolean> {
  return (await Share.share({ title: name, url: apiUrl(url) })).action !== Share.dismissedAction;
}
