import { Modal, Pressable, Text, View, useWindowDimensions } from "react-native";
import type { ChatMsg } from "@/api/client";
import { Icon, shareIconName } from "@/ui";
import type { IconName } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";
import { useBackToClose } from "@/lib/back-close";
import { CHAT_MENU_ID } from "./chat-no-select";

export type MsgAction = "copy" | "recall" | "reply" | "share";

/**
 * 長按聊天室裡的訊息跳出的選單（杜杜龍 2026-12-18，仿 LINE 的深色小視窗）：只保留「複製、收回、回覆、分享」四個，**不要貼圖／表情列**。
 * 不能用的保持顯示、灰色，按了說明原因（全站規則）。出現在按住的那一則旁邊（上面放不下就放下面）。
 */
export function MsgMenu({ m, y, onPick, onClose }: { m: ChatMsg; /** 按住的位置（畫面座標）。 */ y: number; onPick: (a: MsgAction) => void; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  useBackToClose(onClose);
  const text = !m.file && m.kind !== "image" && m.kind !== "video" && m.kind !== "file";
  const items: { a: MsgAction; label: string; icon: IconName; why?: string }[] = [
    { a: "copy", label: "複製", icon: "copy-outline", why: text ? undefined : "照片、影片、檔案不能複製文字" },
    { a: "recall", label: "收回", icon: "arrow-undo-circle-outline", why: m.mine ? undefined : "只能收回自己傳的訊息" },
    { a: "reply", label: "回覆", icon: "return-up-back-outline" },
    // 分享＝勾選訊息後分享給聊天好友（每一種訊息都可以，杜杜龍 2026-12-18）。
    { a: "share", label: "分享", icon: shareIconName() },
  ];
  const W = Math.min(width - 24, 360);
  const H = 92;
  const top = y - H - 24 > 60 ? y - H - 24 : Math.min(y + 24, height - H - 20);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable nativeID={CHAT_MENU_ID} accessibilityLabel="關閉選單" onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.25)" }}>
        <View style={{ position: "absolute", top, left: (width - W) / 2, width: W, height: H, borderRadius: 14, backgroundColor: "#2B2B2B", flexDirection: "row", overflow: "hidden" }}>
          {items.map((it, i) => (
            <Pressable
              key={it.a}
              accessibilityRole="button"
              accessibilityLabel={it.why ? `${it.label}（目前不能用：${it.why}）` : it.label}
              onPress={() => (it.why ? flashText(it.why) : onPick(it.a))}
              style={({ pressed }) => ({ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, borderLeftWidth: i ? 1 : 0, borderLeftColor: "#3D3D3D", backgroundColor: pressed && !it.why ? "#3A3A3A" : "transparent", opacity: it.why ? 0.35 : 1 })}
            >
              <Icon name={it.icon} size={28} color="#FFFFFF" />
              <Text style={{ color: "#FFFFFF", fontSize: 14 }}>{it.label}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}
