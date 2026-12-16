import { createElement } from "react";
import { Modal, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { YouTubePlayer } from "@/features/player/youtube-player";
import { useBackToClose } from "@/lib/back-close";
import { AppText, Icon } from "@/ui";
import { useDimLayer } from "@/ui/dim-backdrop";

/**
 * 儲存櫃的 YouTube 影片檢視（杜杜龍 2026-12-16：大影片放會員自己的 YouTube，連結存進儲存櫃後直接在行動大學裡播放）。
 * 全黑全螢幕、右上 ✕ 關閉；瀏覽器／手機「上一頁」＝關閉。播放用全站同一個 YouTube 內嵌播放元件（食譜影片同款）。
 */
export function YouTubeViewer({ videoId, title, onClose }: { videoId: string; title?: string; onClose: () => void }) {
  useDimLayer();
  useBackToClose(onClose);
  const ins = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: "#000", paddingTop: ins.top, paddingBottom: ins.bottom }} {...({ dataSet: { noPullRefresh: "" } } as object)}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, minHeight: 52 }}>
          <AppText numberOfLines={1} style={{ flex: 1, minWidth: 0, color: "#fff", fontWeight: "700" }}>{title ?? ""}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="關閉影片" hitSlop={8} onPress={onClose} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" }}>
            <Icon name="close" size={26} color="#fff" />
          </Pressable>
        </View>
        <View style={{ flex: 1, justifyContent: "center" }}>
          {Platform.OS === "web" ? (
            // 網頁：影片佔滿標題列以下的整個畫面（直式短影片、橫式影片都由 YouTube 自己置中），不用課程頁那個固定高度的小框。
            createElement("iframe", {
              src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1&autoplay=1&playsinline=1`,
              title: title ?? "YouTube 影片",
              allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen",
              allowFullScreen: true,
              referrerPolicy: "strict-origin-when-cross-origin",
              style: { width: "100%", height: "100%", border: 0 },
            })
          ) : (
            <YouTubePlayer videoId={videoId} />
          )}
        </View>
      </View>
    </Modal>
  );
}
