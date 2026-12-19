import { router } from "expo-router";
import { Pressable, Text, View, type GestureResponderEvent } from "react-native";
import type { ChatMsg } from "@/api/client";
import { ChatAvatar, useChatColors } from "./chat-ui";

/**
 * 聯絡人名片泡泡（杜杜龍 2026-12-19，仿 LINE「聯絡資訊」）：頭像（照全站頭像規則：手動上傳的頭像庫優先、輪播）、名字、中心・獎銜，
 * 下面一顆「查看個人檔案」（到「認識他」頁，那裡可以加好友、聊天）。資料是那位會員目前的資料，不是傳送當下的快照；讀不到就只顯示名字。
 */
export function ContactCard({ m, onLongPress }: { m: ChatMsg; onLongPress?: (e: GestureResponderEvent) => void }) {
  const cc = useChatColors();
  const p = m.contact;
  const name = p?.name || m.body || "會員";
  const ink = m.mine ? cc.mineInk : cc.ink;
  const sub = [p?.center, p?.rankLabel].filter(Boolean).join("・");
  const open = () => (p ? router.push(`/people?sub=${encodeURIComponent(p.sub)}` as never) : undefined);
  return (
    <Pressable onLongPress={onLongPress} delayLongPress={400} onPress={open} accessibilityRole="button" accessibilityLabel={`聯絡資訊：${name}，按一下查看個人檔案`} style={{ width: 240, maxWidth: "72%", borderRadius: 18, paddingHorizontal: 14, paddingTop: 16, paddingBottom: 12, alignItems: "center", gap: 8, backgroundColor: m.mine ? cc.mine : cc.theirs }}>
      <ChatAvatar sub={p?.sub} url={p?.avatarUrl ?? null} name={name} size={64} badge={p?.badge} />
      <Text numberOfLines={2} style={{ fontSize: 16, fontWeight: "700", color: ink, textAlign: "center" }}>{name}</Text>
      {sub ? <Text numberOfLines={1} style={{ fontSize: 13, color: ink, opacity: 0.7 }}>{sub}</Text> : null}
      <View style={{ alignSelf: "stretch", minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: m.mine ? "rgba(0,0,0,0.08)" : cc.dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.06)", opacity: p ? 1 : 0.4 }}>
        <Text style={{ fontSize: 15, fontWeight: "700", color: ink }}>{p ? "查看個人檔案" : "找不到這位會員"}</Text>
      </View>
    </Pressable>
  );
}
