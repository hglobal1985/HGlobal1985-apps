import { router } from "expo-router";
import { Linking, Platform } from "react-native";

/**
 * 開啟教材／附件的連結（杜杜龍 2026-12-19）：本站的檔案頁（檔案總管的檔案 /f/編號——課程用連結引用它）直接在 App 裡切過去，
 * 不另開瀏覽器視窗（上一頁就回到課程）；其他網址照舊開新視窗。
 */
export const libraryPathOf = (url: string): string | null => {
  try {
    const u = new URL(url);
    if (Platform.OS === "web" && typeof location !== "undefined" && u.origin !== location.origin) return null;
    if (Platform.OS !== "web" && !/(^|\.)hglobal1985\.com$/.test(u.hostname)) return null;
    return /^\/f\/[A-Za-z0-9_-]{4,40}$/.test(u.pathname) ? u.pathname : null;
  } catch {
    return null;
  }
};
export function openLinkUrl(url: string): Promise<void> {
  const path = libraryPathOf(url);
  if (path) {
    router.push(path as never);
    return Promise.resolve();
  }
  return Linking.openURL(url).then(() => undefined);
}
