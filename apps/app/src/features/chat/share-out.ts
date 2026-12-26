/** 分享到其他 App：手機自己的分享選單（手機 App 版）。網頁版見 share-out.web.ts。 */
import { Share } from "react-native";

export async function shareOut(text: string): Promise<boolean> {
  try {
    return (await Share.share({ message: text })).action !== Share.dismissedAction;
  } catch {
    return false;
  }
}
