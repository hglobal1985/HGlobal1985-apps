import Ionicons from "@expo/vector-icons/Ionicons";
import type { ReactNode } from "react";
import { Pressable } from "react-native";
import type { Attachment, Lesson } from "@/api/client";
import { downloadMaterial, isDownloadUrl } from "@/lib/download-material";
import { trackFeature } from "@/lib/feature-track";
import { useTheme } from "@/theme/theme";
import { NowPlayingIcon } from "@/ui/now-playing-icon";
import { currentFileKey, playFile, toggleFile, useFilePlay, useFileState, type FileMediaKind } from "./store";

/**
 * 附件影音的列零件（杜杜龍 2026-12-12，全站統一）：教材列 `MaterialRow`、附件列 `ExtraRow` 都用這一份。
 * - 左側圖示：影片＝播放三角形、音檔＝音符（`LessonLead` 收到 kind 後畫，不放分享者大頭照、不放檔案 Logo）。
 * - 點整列＝在上方封面處播放（`playFile`）；右側「加入我的最愛」左邊多一顆下載鈕（`DownloadButton`）。
 */

/** 教材本身是上傳的影音檔，而且有權限（有 dl:// 網址）＝可以直接播放；回傳影片／音檔。 */
export function lessonFileMedia(l: Pick<Lesson, "fileMedia" | "linkUrl" | "full" | "section">): FileMediaKind | undefined {
  return !l.full && !l.section && l.fileMedia && isDownloadUrl(l.linkUrl) ? l.fileMedia : undefined;
}
/** 附件是上傳的影音檔且有權限。 */
export function extraFileMedia(x: Attachment): FileMediaKind | undefined {
  return x.kind === "file" && x.media && isDownloadUrl(x.url) ? x.media : undefined;
}
/** 點一下播放；正在播的那一列再點＝播放／暫停（和課程影片列同一個做法）。 */
export function playFileItem(key: string, url: string, title: string, media: FileMediaKind) {
  if (currentFileKey() === key) return toggleFile();
  void playFile({ key, url, title, media });
}
/** 播放中那一列的左側圖示：全站同一個 NowPlayingIcon（播放中＝暫停圖示＋呼吸動畫、強調色；讀取中＝瓢蟲），狀態來自附件播放器。 */
export function FileNowPlaying({ size, face }: { size: number; face?: ReactNode }) {
  return <NowPlayingIcon size={size} state={useFileState()} face={face} />;
}
/** 這個檔案是不是正在播放（列要標成播放中）。 */
export function useFilePlaying(key: string): boolean {
  return useFilePlay()?.key === key;
}

/** 右側下載鈕（和分享鈕同大小、綠色圖示）：一樣先檢查權限、拿一次性下載連結。 */
export function DownloadButton({ url, title }: { url: string; title: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`下載：${title}`}
      onPress={() => (trackFeature("open_material"), void downloadMaterial(url))}
      hitSlop={{ top: 8, bottom: 8, left: 6, right: 3 }}
      style={({ pressed }) => [{ width: 30, height: 28, alignItems: "center", justifyContent: "center" }, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name="download-outline" size={22} color={c.accent} />
    </Pressable>
  );
}
