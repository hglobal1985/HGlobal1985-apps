import { router } from "expo-router";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { AlbumThemed } from "@/features/courses/album-ink";
import { AlbumViewer } from "@/features/courses/edm-viewer";
import { LockerAddFab } from "@/features/locker/locker-fab";
import { AlbumAddFab } from "@/features/uploads/add-fab";
import { setAlbumDirect } from "@/lib/album-memory";
import { ALBUM_ZONE_NAME } from "@/lib/album-open";
import { useTheme } from "@/theme/theme";
import { HeaderSlotScreen } from "@/ui/header-slot";

/**
 * 「檔案與相簿」專區的頁面（杜杜龍 2026-11-26；2026-12-11 拆成共用元件）：/album 與 /album/上一層…/這一層 兩種網址都顯示這一頁。
 * 一般頁面——上方有工具列、下方有綠色主選單列。上方工具列的返回鍵＝先退一層（食譜、資料夾…，見 `lib/page-back.ts`），
 * 已在首頁就回上一頁，沒有上一頁（直接開網址）就回課程頁。
 */
export function AlbumPage() {
  const { c } = useTheme();
  useEffect(() => () => setAlbumDirect(null), []); // 離開相簿頁：清掉「從中心卡直接開」的標記
  const leave = () => {
    if (router.canGoBack()) return router.back();
    if (Platform.OS === "web" && typeof window !== "undefined") return window.location.replace("/courses");
    router.replace("/courses");
  };
  return (
    // 相簿頁跟著全站配色（杜杜龍 2026-12-09：預設不要黑色系，系統切暗色才變暗；單張看圖仍是黑底）。
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <HeaderSlotScreen title={ALBUM_ZONE_NAME} backTo="/courses" />
      <AlbumThemed>
        <AlbumViewer inline onClose={leave} />
      </AlbumThemed>
      {/* 右下角綠色＋（杜杜龍 2026-12-09）：依目前開著的資料夾顯示上傳選項（共用 features/uploads/add-fab.tsx），取代資料夾裡的長條上傳鈕。 */}
      <AlbumAddFab />
      {/* 打開某位會員的 Line儲存櫃時：＋換成儲存櫃的上傳、新增連結、新增資料夾（杜杜龍 2026-12-11）。 */}
      <LockerAddFab />
    </View>
  );
}
