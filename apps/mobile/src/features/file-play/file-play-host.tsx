import { VideoViewer } from "@/ui/video-viewer";
import { stopFile, useFilePlay, useFileStageHosts } from "./store";

/** 全站掛一份（app/_layout.tsx）：頁面上方沒有封面舞台時，附件影音改用全螢幕播放器（右上 ✕ 或上一頁關閉）。 */
export function FilePlayHost() {
  const cur = useFilePlay();
  const hosts = useFileStageHosts();
  if (!cur || hosts > 0) return null;
  return <VideoViewer key={cur.key} uri={cur.uri} title={cur.title} onClose={stopFile} />;
}
