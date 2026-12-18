import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { resolveUrl, type ChatFile } from "@/api/client";
import { useBackToClose } from "@/lib/back-close";
import { Icon } from "@/ui";

/**
 * 聊天室裡點照片、影片、聲音檔：全螢幕看（杜杜龍 2026-12-18，聊天第二階段）。上一頁／返回手勢＝關閉。
 * 影片、聲音檔沿用儲存櫃的規則：不提供下載（播放器的下載鈕、右鍵另存都關掉）。
 */
export function ChatViewer({ file, onClose }: { file: ChatFile; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  useBackToClose(onClose);
  const src = resolveUrl(file.url);
  const block = (e: { preventDefault: () => void }) => e.preventDefault();
  const audio = file.kind === "file";
  return (
    <View style={{ position: "fixed" as "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, backgroundColor: "#000000" }}>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        {file.kind === "image" ? (
          <img src={src} alt={file.name} onContextMenu={block} draggable={false} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", touchAction: "pinch-zoom" }} />
        ) : audio ? (
          <View style={{ width: "100%", paddingHorizontal: 20, gap: 16, alignItems: "center" }}>
            <Icon name="musical-notes-outline" size={56} color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontSize: 16, textAlign: "center" }}>{file.name}</Text>
            <audio src={src} controls autoPlay controlsList="nodownload noplaybackrate" onContextMenu={block} style={{ width: "100%" }} />
          </View>
        ) : (
          <video src={src} poster={file.thumbUrl ? resolveUrl(file.thumbUrl) : undefined} controls autoPlay playsInline controlsList="nodownload" disablePictureInPicture onContextMenu={block} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        )}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="關閉" onPress={onClose} hitSlop={8} style={{ position: "absolute", top: insets.top + 8, left: 8, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)" }}>
        <Icon name="close" size={28} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}
