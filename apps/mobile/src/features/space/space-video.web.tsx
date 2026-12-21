import { createElement } from "react";
import { STAGE_VIDEO_FIT } from "@/ui/stage-frame";

/** Line雲端頻道卡片的自動播放（網頁版）：畫面中央那一則影片靜音、循環、原地播放（不全螢幕）；比例照原始畫面。 */
export function SpaceVideo({ src, poster, muted }: { src: string; poster: string | null; muted: boolean }) {
  return createElement("video", {
    src,
    poster: poster ?? undefined,
    muted,
    autoPlay: true,
    playsInline: true,
    loop: true,
    preload: "metadata",
    controls: false,
    disablePictureInPicture: true,
    controlsList: "nodownload",
    onContextMenu: (e: Event) => e.preventDefault(),
    style: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: STAGE_VIDEO_FIT, backgroundColor: "#000" },
  });
}
