import { useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, CHAT_TAB_LABEL, type ChatFriends, type ChatHome, type ChatPerson } from "@/api/client";
import { ChatAvatar, CHAT_COLOR, personTitle } from "@/features/chat/chat-ui";
import { useBackToClose } from "@/lib/back-close";
import { useTheme } from "@/theme/theme";
import { Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Cat = "all" | "friend" | "center" | "amg" | "up" | "down";
const CATS: Cat[] = ["all", "friend", "center", "amg", "up", "down"];

/**
 * 分享（轉傳）給聊天好友（杜杜龍 2026-12-18，仿 LINE）：上方分類膠囊（和聊天首頁一樣）、「勾選全部」、頭像格子可以複選，
 * 下面可以打一句話一起送出；按「分享」就把選的訊息依序送給每一位（檔案不另存，對方看的還是傳送者 Line雲端頻道的同一個檔）。
 */
export function ChatForward({ convPath, seqs, texts, pickOnly, onClose, onDone }: { /** 例：/chat/convs/12（秘書身分要帶 ?as=sec，放在 query）。 */ convPath?: string; seqs?: number[]; /** 只能看的聊天畫面（AI助理等）：直接分享這幾段原文（POST /chat/forward-text）。 */ texts?: string[]; /** 只選人（例：傳聯絡人名片，杜杜龍 2026-12-19）：同一個選人畫面，按右上角按鈕把選到的人交給 onPick；沒有「勾選全部」和打字欄。 */ pickOnly?: { title: string; button: string; onPick: (subs: string[]) => Promise<void> }; onClose: () => void; onDone: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  useBackToClose(onClose);
  const [lists, setLists] = useState<Record<Cat, ChatPerson[]> | null>(null);
  const [cat, setCat] = useState<Cat>("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([api<ChatFriends>("GET", "/chat/friends"), api<ChatHome>("GET", "/chat/home?tab=all").catch(() => null)])
      .then(([f, h]) => {
        if (!alive) return;
        const seen = new Map<string, ChatPerson>();
        const add = (p: ChatPerson) => !p.sub.startsWith("@") && !seen.has(p.sub) && seen.set(p.sub, p);
        (h?.convs ?? []).forEach((v) => add(v.peer));
        [f.friends, f.center, f.amg, f.up, f.down].forEach((l) => l.forEach(add));
        setLists({ all: [...seen.values()], friend: f.friends, center: f.center, amg: f.amg, up: f.up, down: f.down });
      })
      .catch((e) => alive && flashText((e as Error).message));
    return () => {
      alive = false;
    };
  }, []);
  const shown = lists?.[cat] ?? [];
  const allOn = shown.length > 0 && shown.every((p) => picked.has(p.sub));
  const toggle = (sub: string) =>
    setPicked((o) => {
      const n = new Set(o);
      if (n.has(sub)) n.delete(sub);
      else n.add(sub);
      return n;
    });
  const toggleAll = () =>
    setPicked((o) => {
      const n = new Set(o);
      shown.forEach((p) => (allOn ? n.delete(p.sub) : n.add(p.sub)));
      return n;
    });
  const names = useMemo(() => new Map((lists?.all ?? []).map((p) => [p.sub, p.name])), [lists]);
  const go = async () => {
    if (!picked.size || busy) return;
    setBusy(true);
    try {
      if (pickOnly) {
        await pickOnly.onPick([...picked]);
        onDone();
        return;
      }
      const [base, query] = (convPath ?? "").split("?");
      const r = texts
        ? await api<{ sent: number; background: boolean }>("POST", "/chat/forward-text", { texts, to: [...picked], note: note.trim() })
        : await api<{ sent: number; background: boolean }>("POST", `${base}/forward${query ? `?${query}` : ""}`, { seqs, to: [...picked], note: note.trim() });
      const one = picked.size === 1 ? names.get([...picked][0]!) : "";
      flashText(r.background ? `正在分享給 ${picked.size} 位，會在背景送完` : one ? `已分享給${one}` : `已分享給 ${r.sent} 位`);
      onDone();
    } catch (e) {
      flashText((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.background, paddingTop: insets.top }}>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 56, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <Pressable accessibilityRole="button" accessibilityLabel="關閉" onPress={onClose} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
            <Icon name="close" size={28} color={c.text} />
          </Pressable>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: "700", color: c.text }}>{picked.size ? `已選（${picked.size}）` : (pickOnly?.title ?? "選擇分享對象")}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`${pickOnly?.button ?? "分享"}給 ${picked.size} 位`} disabled={!picked.size || busy} onPress={() => void go()} style={{ minWidth: 72, height: 40, marginRight: 8, borderRadius: 20, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: CHAT_COLOR.green, opacity: !picked.size || busy ? 0.4 : 1 }}>
            <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "700" }}>{busy ? `${pickOnly?.button ?? "分享"}中…` : (pickOnly?.button ?? "分享")}</Text>
          </Pressable>
        </View>
        {/* 分類膠囊：和聊天首頁一樣（同一列，放不下就縮） */}
        <View style={{ flexDirection: "row", gap: 6, paddingHorizontal: 10, paddingVertical: 10 }}>
          {CATS.map((t) => {
            const on = cat === t;
            return (
              <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setCat(t)} style={{ flex: 1, minWidth: 0, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.text : "transparent", borderWidth: 1, borderColor: on ? c.text : c.border }}>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 14, fontWeight: "600", color: on ? c.background : c.text }}>{CHAT_TAB_LABEL[t]}</Text>
              </Pressable>
            );
          })}
        </View>
        {pickOnly ? null : (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: allOn, disabled: !shown.length }} disabled={!shown.length} onPress={toggleAll} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 16, opacity: shown.length ? 1 : 0.4 }}>
          <Check on={allOn} />
          <Text style={{ fontSize: 16, color: c.text }}>勾選全部{shown.length ? `（${shown.length}）` : ""}</Text>
        </Pressable>
        )}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 6, paddingBottom: 16 }}>
          {!lists ? <Text style={{ padding: 16, color: c.textMuted }}>讀取中…</Text> : !shown.length ? <Text style={{ padding: 16, color: c.textMuted }}>這一類還沒有人</Text> : null}
          {shown.map((p) => {
            const on = picked.has(p.sub);
            return (
              <Pressable key={p.sub} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name} onPress={() => toggle(p.sub)} style={{ width: "25%", alignItems: "center", paddingVertical: 10, gap: 6 }}>
                <View>
                  <ChatAvatar sub={p.sub} url={p.avatarUrl} name={p.name} size={58} badge={p.badge} />
                  <View style={{ position: "absolute", right: -2, bottom: -2 }}>
                    <Check on={on} />
                  </View>
                </View>
                <Text numberOfLines={1} style={{ fontSize: 13, color: c.text, maxWidth: "92%" }}>{personTitle(p)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {pickOnly ? <View style={{ height: insets.bottom }} /> : (
        <View style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8 + insets.bottom, borderTopWidth: 1, borderTopColor: c.border }}>
          <TextInput
            accessibilityLabel="可以打字在這裡，會和分享的內容一起送出"
            value={note}
            onChangeText={setNote}
            placeholder="可以打字在這裡"
            placeholderTextColor={c.textMuted}
            multiline
            maxLength={2000}
            style={[{ minHeight: 44, maxHeight: 110, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, fontSize: 16, backgroundColor: c.surface, color: c.text, borderWidth: 1, borderColor: c.border }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
          />
        </View>
        )}
      </View>
    </Modal>
  );
}

/** 勾選圓圈（LINE 的綠色勾勾）。 */
export function Check({ on }: { on: boolean }) {
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: on ? CHAT_COLOR.green : "#B0B4BA", backgroundColor: on ? CHAT_COLOR.green : "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" }}>
      {on ? <Icon name="checkmark" size={18} color="#FFFFFF" /> : null}
    </View>
  );
}

/**
 * 勾選訊息後的底部按鈕列（杜杜龍 2026-12-18，所有聊天畫面同一套）：取消｜站內（分享給聊天好友）｜其他App（手機的分享選單）。
 * 其他App 送出的內容＝畫面上看到的原文（照片、影片、檔案送網址），不套分享範本、不加其他文字。
 */
export function ShareChoiceBar({ count, bottom, bar, ink, line, onCancel, onInner, onOther }: { count: number; bottom: number; /** 底色、字色、框線色（聊天室配色）。 */ bar: string; ink: string; line: string; onCancel: () => void; onInner: () => void; onOther: () => void }) {
  const off = !count;
  const n = count ? `（${count}）` : "";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8 + bottom, backgroundColor: bar }}>
      <Pressable accessibilityRole="button" onPress={onCancel} style={{ flex: 1, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: line }}>
        <Text style={{ fontSize: 16, color: ink }}>取消</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`站內分享${n}：分享給聊天好友`} disabled={off} onPress={onInner} style={{ flex: 1.3, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: CHAT_COLOR.green, opacity: off ? 0.4 : 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "700", color: "#FFFFFF" }}>{`站內${n}`}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`其他App分享${n}：用手機的分享選單`} disabled={off} onPress={onOther} style={{ flex: 1.3, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: CHAT_COLOR.green, opacity: off ? 0.4 : 1 }}>
        <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: "700", color: CHAT_COLOR.green }}>{`其他App${n}`}</Text>
      </Pressable>
    </View>
  );
}
/** 其他App：把幾段原文用手機的分享選單送出（一段一行）。 */
export const shareOut = (texts: string[]) => {
  const t = texts.map((x) => x.trim()).filter(Boolean).join("\n");
  if (t) void import("@/lib/share").then(({ shareText }) => shareText("", t));
};
