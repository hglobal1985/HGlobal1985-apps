import { useRef, useState, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Modal, Pressable, Text, View, useWindowDimensions, type GestureResponderEvent } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { ChatMsg } from "@/api/client";
import { Icon, shareIconName } from "@/ui";
import type { IconName } from "@/ui/icon";
import { flashText } from "@/ui/flash-notice";
import { useBackToClose } from "@/lib/back-close";
import { CHAT_MENU_ID } from "./chat-no-select";
import { useChatColors } from "./chat-ui";
import { ChatForward, Check, ShareChoiceBar, shareOut } from "./chat-forward";

export type MsgAction = "copy" | "recall" | "reply" | "share" | "erase";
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
export function MsgMenu({ m, why: whyIn, y, onPick, onClose, erase }: { m?: ChatMsg; /** 秘書信箱：廣播訊息的「收回」換成「無痕收回廣播訊息」（杜杜龍 2026-12-22）；其他聊天沒有。 */ erase?: boolean; /** 直接指定哪些不能用（沒給 m 時用）。 */ why?: MsgMenuWhy; /** 按住的位置（畫面座標）。 */ y: number; onPick: (a: MsgAction) => void; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  useBackToClose(onClose);
  const why = { ...(m ? msgWhy(m) : {}), ...whyIn };
  // 秘書信箱裡的廣播（群發）訊息（杜杜龍 2026-12-22）：「收回」換成「無痕收回廣播訊息」（同一格、字很小、按鈕大小不變）；一般訊息沒有這個鈕。
  const bcErase = !!(erase && m?.bc && m.mine);
  const items: { a: MsgAction; label: string; icon: IconName; why?: string; small?: boolean }[] = [
    { a: "copy", label: "複製", icon: "copy-outline", why: why.copy },
    bcErase ? { a: "erase", label: "無痕收回廣播訊息", icon: "trash-outline", small: true } : { a: "recall", label: "收回", icon: "arrow-undo-circle-outline", why: why.recall },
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
              <Text numberOfLines={2} style={it.small ? { color: "#FFFFFF", fontSize: 10, lineHeight: 12, textAlign: "center", paddingHorizontal: 2 } : { color: "#FFFFFF", fontSize: 14 }}>{it.label}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

/**
 * 只能看、不能打字的聊天畫面（AI助理(LINE)、系統、留言）共用的長按選單與分享（杜杜龍 2026-12-18：要和真人聊天室同一套）：
 * 長按＝同一個四鈕選單：複製＝這則的文字；收回、回覆灰色、按了說原因；分享＝進入勾選模式（可以再勾別則），
 * 底部換成共用 ShareChoiceBar「取消｜站內｜其他App」：站內＝分享給聊天好友（POST /chat/forward-text），其他App＝手機的分享選單；
 * 兩種送出的都是畫面上看到的原文（通知的「前往查看」網址不在文字裡才接在最後），不套分享範本、不加其他文字。
 * 用法：const mm = useReadOnlyMsgMenu("不能回覆的原因")；每一則用 mm.wrap(鍵, 文字, 網址, 那一列)；
 * 勾選中（mm.selecting）把自己的底部列換成 mm.bar；畫面最後放 {mm.menu}。
 */
export function useReadOnlyMsgMenu(replyWhy: string) {
  const cc = useChatColors();
  const insets = useSafeAreaInsets();
  const [act, setAct] = useState<{ key: string; y: number } | null>(null);
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [fwd, setFwd] = useState(false);
  useBackToClose(() => setSel(null), !!sel && !fwd);
  const items = useRef(new Map<string, { text: string; order: number }>());
  const order = useRef(0);
  const full = (text: string, url?: string) => (url && !text.includes(url) ? `${text}\n${url}` : text);
  const picked = () => [...(sel ?? [])].map((k) => items.current.get(k)).filter((x): x is { text: string; order: number } => !!x).sort((a, b) => a.order - b.order).map((x) => x.text);
  const toggle = (key: string) =>
    setSel((o) => {
      const n = new Set(o ?? []);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const pick = (a: MsgAction) => {
    const cur = act;
    setAct(null);
    if (!cur) return;
    const text = items.current.get(cur.key)?.text ?? "";
    if (a === "copy") void Clipboard.setStringAsync(text).then(() => flashText("已複製"), () => flashText("無法複製"));
    else if (a === "share") setSel(new Set([cur.key]));
  };
  if (order.current > 100000) order.current = 0;
  /** 包住一則訊息：記下原文、長按跳選單；勾選模式時左邊加勾選圓圈，點整列就勾／取消。 */
  const wrap = (key: string, text: string, url: string | undefined, row: (onLong?: (e: GestureResponderEvent) => void) => ReactNode): ReactNode => {
    items.current.set(key, { text: full(text, url), order: order.current++ });
    if (!sel) return row((e) => setAct({ key, y: e.nativeEvent.pageY }));
    const on = sel.has(key);
    return (
      <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => toggle(key)} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 10, backgroundColor: on ? "rgba(6,199,85,0.12)" : "transparent" }}>
        <Check on={on} />
        <View pointerEvents="none" style={{ flex: 1 }}>{row()}</View>
      </Pressable>
    );
  };
  const bar = sel ? (
    <ShareChoiceBar count={sel.size} bottom={insets.bottom} bar={cc.bar} ink={cc.ink} line={cc.meta} onCancel={() => setSel(null)} onInner={() => setFwd(true)} onOther={() => { shareOut(picked()); setSel(null); }} />
  ) : null;
  const menu = (
    <>
      {act ? <MsgMenu why={{ recall: "這裡的訊息不能收回", reply: replyWhy }} y={act.y} onPick={pick} onClose={() => setAct(null)} /> : null}
      {sel && fwd ? <ChatForward texts={picked()} onClose={() => setFwd(false)} onDone={() => { setFwd(false); setSel(null); }} /> : null}
    </>
  );
  return { wrap, menu, bar, selecting: !!sel };
}
