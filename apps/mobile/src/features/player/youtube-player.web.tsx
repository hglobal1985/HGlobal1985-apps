import { createElement } from "react";
import { StyleSheet, View } from "react-native";
import { radius } from "@/theme/tokens";
import { useStageBoxStyle } from "@/ui/stage-frame";

/**
 * YouTube 內嵌播放（Web：iframe，使用不追蹤 Cookie 的網域）。
 * muted＋fill：Line雲端頻道卡片滑到畫面中自動靜音播放（杜杜龍 2026-12-21），鋪滿外框、不用舞台高度；離開畫面由呼叫端拿掉元件＝停止。
 */
export function YouTubePlayer({ videoId, start, end, muted, fill }: { videoId: string; start?: number | null; end?: number | null; muted?: boolean; fill?: boolean }) {
  const stageBox = useStageBoxStyle();
  const range = `${start ? `&start=${start}` : ""}${end ? `&end=${end}` : ""}${muted ? `&mute=1&playsinline=1&controls=0&loop=1&playlist=${encodeURIComponent(videoId)}` : ""}`;
  return (
    <View style={fill ? [StyleSheet.absoluteFill, { backgroundColor: "#000" }] : [styles.frame, stageBox]}>
      {createElement("iframe", {
        src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1&autoplay=1${range}`,
        title: "課程影片",
        allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen",
        allowFullScreen: true,
        referrerPolicy: "strict-origin-when-cross-origin",
        style: { width: "100%", height: "100%", border: 0 },
      })}
    </View>
  );
}

const styles = StyleSheet.create({ frame: { width: "100%", borderRadius: radius.md, overflow: "hidden", backgroundColor: "#000" } });
