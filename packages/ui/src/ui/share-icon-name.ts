/**
 * 分享圖示名稱（純函式，不依賴 react-native，設定頁功能總表 features/settings/menu.ts 這種要能在測試裡直接跑的檔案用）。
 * 和 ShareIcon 同一個判斷：蘋果裝置（iPhone、iPad、Mac）＝share-outline，其他＝share-social-outline。
 * 手機 App（原生）請用 share-icon.tsx 的 shareIconName（它另外判斷原生 iOS）。
 */
export const shareIconNameByUa = (): "share-outline" | "share-social-outline" => {
  const ua = typeof navigator !== "undefined" && typeof navigator.userAgent === "string" ? navigator.userAgent : "";
  return /Mac|iPad|iPhone|iPod/.test(ua) ? "share-outline" : "share-social-outline";
};
