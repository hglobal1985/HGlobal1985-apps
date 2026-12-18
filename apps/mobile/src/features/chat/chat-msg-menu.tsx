import { useState, type ReactNode } from "react";
import { Modal, Pressable, Text, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { ChatMsg } from "@/api/client";
import { Icon, shareIconName } from "@/ui";
import type { IconName } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";
import { useBackToClose } from "@/lib/back-close";
import { CHAT_MENU_ID } from "./chat-no-select";

export type MsgAction = "copy" | "recall" | "reply" | "share";
/** 每個動作「目前不能用」的原因（沒寫＝可以用）。 */
export type MsgMenuWhy = Partial<Record<MsgAction, string>>;
/** 真人聊天室的一則訊息：哪些動作不能用。 */
export const msgWhy = (m: ChatMsg): MsgMenuWhy => ({
  copy: !m.file && m.kind !== "image" && m.kind !== "video" && m.kind !== "file" ? undefined : "照片、影片、檔案不能複製文字",
  recall: m.mine ? undefined : "只能收回自己傳的訊息",
});

/**
 * 長按聊天室裡的訊息跳出的選單（杜杜龍 2026-12-18，仿 LINE 的深色小視窗）：只保留「複製、收回、回覆、分享」四個，**不要貼圖／表情列**。
 * 不能用的保持顯示、灰色，按了說明原因（全站規則）。出現在按住的那一則旁邊（上面放不下就放下面）。
 *
 * 共用模組（杜杜龍 2026-12-18：AI助理、系統、留言、秘書…不論哪一個聊天畫面，長按都是這同一個選單）：
 * 真人聊天室傳 m（自動算哪些不能用）；只能看的聊天畫面用下面的 useReadOnlyMsgMenu。
 */
export function MsgMenu({ m, why: whyIn, y, onPick, onClose }: { m?: ChatMsg; /** 直接指定哪些不能用（沒給 m 時用）。 */ why?: MsgMenuWhy; /** 按住的位置（畫面座標）。 */ y: number; onPick: (a: MsgAction) => void; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  useBackToClose(onClose);
  const why = { ...(m ? msgWhy(m) : {}), ...whyIn };
  const items: { a: MsgAction; label: string; icon: IconName; why?: string }[] = [
    { a: "copy", label: "複製", icon: "copy-outline", why: why.copy },
    { a: "recall", label: "收回", icon: "arrow-undo-circle-outline", why: why.recall },
    { a: "reply", label: "回覆", icon: "return-up-back-outline", why: why.reply },
    // 分享＝勾選訊息後分享給聊天好友（每一種訊息都可以，杜杜龍 2026-12-18）；只能看的聊天畫面＝系統分享選單。
    { a: "share", label: "分享", icon: shareIconName(), why: why.share },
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

/**
 * 只能看、不能打字的聊天畫面（AI助理(LINE)、系統、留言）共用的長按選單（杜杜龍 2026-12-18：要和真人聊天室同一個選單）：
 * 複製＝複製這則的文字；分享＝系統分享選單，送出的就是畫面上這則的內容（不套分享範本）；收回、回覆保持顯示、灰色，按了說明原因。
 * 用法：const mm = useReadOnlyMsgMenu("…不能回覆的原因"); 泡泡加 onLongPress={mm.open(文字, 網址)}；畫面最後放 {mm.menu}。
 */
export function useReadOnlyMsgMenu(replyWhy: string): { open: (text: string, url?: string) => (e: GestureResponderEvent) => void; menu: ReactNode } {
  const [act, setAct] = useState<{ text: string; url?: string; y: number } | null>(null);
  const open = (text: string, url?: string) => (e: GestureResponderEvent) => setAct({ text, url, y: e.nativeEvent.pageY });
  const pick = (a: MsgAction) => {
    const cur = act;
    setAct(null);
    if (!cur) return;
    if (a === "copy") void Clipboard.setStringAsync(cur.text).then(() => flashText("已複製"), () => flashText("無法複製"));
    // 分享＝畫面上看到的這則內容原封不動送出（杜杜龍 2026-12-18：不套分享範本、不加其他文字）；通知的「前往查看」網址不在文字裡才接在最後。
    else if (a === "share") void import("@/lib/share").then(({ shareText }) => shareText("", cur.url && !cur.text.includes(cur.url) ? `${cur.text}\n${cur.url}` : cur.text));
  };
  const menu = act ? (
    <MsgMenu why={{ recall: "這裡的訊息不能收回", reply: replyWhy }} y={act.y} onPick={pick} onClose={() => setAct(null)} />
  ) : null;
  return { open, menu };
}
