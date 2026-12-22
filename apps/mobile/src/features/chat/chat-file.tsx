import { useEffect, useState } from "react";
import { Image, Linking, Pressable, Text, View, type GestureResponderEvent } from "react-native";
import { api, resolveUrl, type ChatFile, type ChatLinkOg } from "@/api/client";
import { bytesText, durationText, fileIcon, openExternal } from "@/features/locker/locker-util";
import { Icon } from "@/ui";
import { useChatColors } from "./chat-ui";

const isAudio = (f: ChatFile) => f.kind === "file" && (f.mime.startsWith("audio/") || /\.(mp3|m4a|wav|aac|ogg)$/i.test(f.name));
/** 這個檔案點了是不是在聊天室裡全螢幕看（照片、影片、聲音檔）；其他檔案＝交給手機／瀏覽器打開。 */
export const viewsInChat = (f: ChatFile) => !f.gone && (f.kind !== "file" || isAudio(f));

/**
 * 訊息裡的檔案（杜杜龍 2026-12-18，聊天第二階段）：照片、影片顯示縮圖，其他檔案顯示檔名與大小。
 * 檔案只存在傳送者自己的 Line雲端頻道；他刪掉之後這裡顯示「已刪除」（訊息本身還在）。
 */
export function FileBubble({ file, mine, onView, onLongPress }: { file: ChatFile; mine: boolean; onView: (f: ChatFile) => void; /** 長按＝訊息選單（複製、收回、回覆、分享）。 */ onLongPress?: (e: GestureResponderEvent) => void }) {
  const cc = useChatColors();
  const ink = mine ? cc.mineInk : cc.ink;
  if (file.gone)
    return (
      <View style={{ maxWidth: "72%", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: cc.dark ? cc.theirs : "rgba(255,255,255,0.55)" }}>
        <Icon name="trash-outline" size={18} color={cc.meta} />
        <Text style={{ flexShrink: 1, fontSize: 14, color: cc.meta }}>傳送者已經把這個檔案從 Line雲端頻道刪除（{file.name}）</Text>
      </View>
    );
  if (file.kind === "image" || file.kind === "video") {
    const ratio = file.width > 0 && file.height > 0 ? file.width / file.height : file.kind === "video" ? 16 / 9 : 1;
    const w = ratio >= 1 ? 220 : Math.max(130, Math.round(240 * ratio));
    const h = Math.max(110, Math.min(300, Math.round(w / ratio)));
    const thumb = file.thumbUrl ?? (file.kind === "image" ? file.url : null);
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={file.kind === "image" ? `照片：${file.name}，點一下放大` : `影片：${file.name}，點一下播放`} onPress={() => onView(file)} onLongPress={onLongPress} delayLongPress={400} style={{ width: w, height: h, borderRadius: 14, overflow: "hidden", backgroundColor: "#22262E" }}>
        {thumb ? <Image source={{ uri: resolveUrl(thumb) }} resizeMode="cover" style={{ width: "100%", height: "100%" }} accessibilityIgnoresInvertColors /> : null}
        {file.kind === "video" ? (
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}>
              <Icon name="play" size={28} color="#FFFFFF" />
            </View>
            {file.durationSec > 0 ? <Text style={{ position: "absolute", right: 8, bottom: 6, color: "#FFFFFF", fontSize: 12, fontWeight: "700", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 3 }}>{durationText(file.durationSec)}</Text> : null}
          </View>
        ) : null}
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`檔案：${file.name}，點一下打開`}
      onPress={() => (viewsInChat(file) ? onView(file) : openExternal(resolveUrl(file.downloadUrl ?? file.url)))}
      onLongPress={onLongPress}
      delayLongPress={400}
      style={{ maxWidth: "72%", flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 14, backgroundColor: mine ? cc.mine : cc.theirs }}
    >
      <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: mine || !cc.dark ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" }}>
        <Icon name={isAudio(file) ? "musical-notes-outline" : fileIcon({ kind: "file", name: file.name, mime: file.mime })} size={24} color={ink} />
      </View>
      <View style={{ flexShrink: 1, gap: 2 }}>
        <Text numberOfLines={2} style={{ fontSize: 15, fontWeight: "600", color: ink }}>{file.name}</Text>
        <Text style={{ fontSize: 12, color: mine ? "#3F4E6B" : cc.meta }}>{bytesText(file.bytes)}</Text>
      </View>
    </Pressable>
  );
}

// 同一個網址這次開 App 只問伺服器一次（伺服器那邊全站也只抓一次）。
const ogCache = new Map<string, Promise<ChatLinkOg | null>>();
const ogOf = (url: string) => {
  let p = ogCache.get(url);
  if (!p) {
    p = api<{ og: ChatLinkOg | null }>("GET", `/chat/link?u=${encodeURIComponent(url)}`).then((r) => r.og).catch(() => null);
    ogCache.set(url, p);
  }
  return p;
};
/** 訊息文字裡第一個 https 網址（預覽用）。 */
export const firstUrl = (text: string): string | null => /https:\/\/[^\s]+/.exec(text)?.[0] ?? null;

/**
 * 連結預覽卡（標題、網域、右邊小縮圖）：讀得到才顯示，讀不到就只有文字裡的連結。
 * 杜杜龍 2026-12-19「太巨大了，調整成像 LINE 那樣小小的」：左邊一條綠色細線＋標題兩行＋網域，預覽圖縮成右邊 56 的小方圖。
 */
/** ink：放在泡泡裡時跟泡泡的字同色（自己傳的綠泡泡用深色字）。 */
export function LinkCard({ url, ink }: { url: string; ink?: string }) {
  const cc = useChatColors();
  const [og, setOg] = useState<ChatLinkOg | null>(null);
  useEffect(() => {
    let alive = true;
    void ogOf(url).then((v) => alive && setOg(v));
    return () => {
      alive = false;
    };
  }, [url]);
  if (!og) return null;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`打開連結：${og.title || og.host}`} onPress={() => void Linking.openURL(url)} style={{ width: 240, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2, paddingLeft: 8, borderLeftWidth: 3, borderLeftColor: "#3FA45B" }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {og.title ? <Text numberOfLines={2} style={{ fontSize: 14, lineHeight: 19, fontWeight: "700", color: ink ?? cc.ink }}>{og.title}</Text> : null}
        <Text numberOfLines={1} style={{ fontSize: 12, color: ink ?? cc.cardSub, opacity: ink ? 0.6 : 1 }}>{og.host}</Text>
      </View>
      {og.image ? <Image source={{ uri: og.image }} resizeMode="cover" style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: "#E9ECEF" }} accessibilityIgnoresInvertColors /> : null}
    </Pressable>
  );
}

