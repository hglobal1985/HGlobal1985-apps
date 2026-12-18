import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Fragment, useCallback, useEffect, useRef, useState, type ElementRef } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, CHAT_TEXT_MAX, type ChatMsg, type ChatRoom } from "@/api/client";
import { CHAT_COLOR, ChatAvatar, clockLabel, dayKey, dayLabel } from "@/features/chat/chat-ui";
import { leavePage } from "@/lib/nav-trail";
import { space } from "@/theme/tokens";
import { ErrorView, Icon, LoadingView } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const URL_RE = /(https?:\/\/[^\s]+)/g;
/** 訊息文字：只有網址會變成可以點的連結（日期、時間、電話都不會，杜杜龍 2026-12-18）。 */
function MsgText({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <Text selectable style={{ fontSize: 16, lineHeight: 22, color: CHAT_COLOR.ink }}>
      {parts.map((p, i) => (i % 2 ? <Text key={i} style={{ color: "#1155CC", textDecorationLine: "underline" }} onPress={() => void Linking.openURL(p)}>{p}</Text> : p))}
    </Text>
  );
}

function Bubble({ m, read, peerName, peerAvatar, showAvatar }: { m: ChatMsg; read: boolean; peerName: string; peerAvatar: string | null; showAvatar: boolean }) {
  const meta = (
    <View style={{ alignItems: m.mine ? "flex-end" : "flex-start", justifyContent: "flex-end", paddingBottom: 2 }}>
      {m.mine && read ? <Text style={{ fontSize: 11, color: CHAT_COLOR.meta }}>已讀</Text> : null}
      <Text style={{ fontSize: 11, color: CHAT_COLOR.meta }}>{clockLabel(m.at)}</Text>
    </View>
  );
  const bubble = (
    <View style={{ maxWidth: "72%", paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: m.mine ? CHAT_COLOR.mine : CHAT_COLOR.theirs }}>
      <MsgText text={m.body} />
    </View>
  );
  return (
    <View style={{ flexDirection: "row", justifyContent: m.mine ? "flex-end" : "flex-start", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, marginTop: 6 }}>
      {m.mine ? <>{meta}{bubble}</> : <><View style={{ width: 36, alignSelf: "flex-start" }}>{showAvatar ? <ChatAvatar url={peerAvatar} name={peerName} size={36} /> : null}</View>{bubble}{meta}</>}
    </View>
  );
}

/**
 * 聊天室（杜杜龍 2026-12-18；仿 LINE：藍灰色背景、自己的訊息綠色靠右、旁邊顯示「已讀」與傳送時間、最新的訊息在最下面）。
 * 一次只讀一頁（40 則），往上按「看更早的訊息」再讀一頁；開著的時候每 3 秒只問「有沒有新的」。訊息不能刪除。
 */
export default function ChatRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [more, setMore] = useState(false);
  const [peerRead, setPeerRead] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState(false);
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  const lastSeq = useRef(0);
  const stick = useRef(true); // 目前停在最下面：有新訊息就自動捲到最下面
  const path = `/chat/convs/${id}`;
  const merge = (list: ChatMsg[]) =>
    setMsgs((old) => {
      const have = new Set(old.map((m) => m.seq));
      const add = list.filter((m) => !have.has(m.seq));
      if (!add.length) return old;
      const all = [...old, ...add].sort((a, b) => a.seq - b.seq);
      lastSeq.current = all[all.length - 1]!.seq;
      return all;
    });
  const toEnd = (animated = false) => setTimeout(() => scroller.current?.scrollToEnd({ animated }), 30);
  useEffect(() => {
    let alive = true;
    setRoom(null);
    setMsgs([]);
    lastSeq.current = 0;
    api<ChatRoom>("GET", path)
      .then((r) => {
        if (!alive) return;
        setRoom(r);
        setMore(r.more);
        setPeerRead(r.peerRead);
        merge(r.msgs);
        toEnd();
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  // 開著聊天室時每 3 秒問一次「這一則之後有沒有新的」（很輕的查詢）；順便更新對方的已讀。
  useFocusEffect(
    useCallback(() => {
      const t = setInterval(() => {
        if (!lastSeq.current && !room) return;
        if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
        api<ChatRoom>("GET", `${path}?after=${lastSeq.current}`)
          .then((r) => {
            setPeerRead(r.peerRead);
            if (r.msgs.length) {
              merge(r.msgs);
              if (stick.current) toEnd(true);
            }
          })
          .catch(() => undefined);
      }, 3000);
      return () => clearInterval(t);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [path, !!room]),
  );
  const loadOlder = async () => {
    if (older || !msgs.length) return;
    setOlder(true);
    try {
      const r = await api<ChatRoom>("GET", `${path}?before=${msgs[0]!.seq}`);
      setMore(r.more);
      merge(r.msgs);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setOlder(false);
    }
  };
  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const r = await api<{ msg: ChatMsg }>("POST", `${path}/send`, { text: body });
      setText("");
      merge([r.msg]);
      stick.current = true;
      toEnd(true);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const back = () => leavePage("/notices");
  const peer = room?.peer;
  return (
    <View style={{ flex: 1, backgroundColor: CHAT_COLOR.room }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ paddingTop: insets.top, backgroundColor: CHAT_COLOR.room }}>
        <View style={{ height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 4, gap: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={back} hitSlop={6} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Icon name="chevron-back" size={28} color={CHAT_COLOR.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={peer ? `看${peer.name}的個人頁` : "對方"} disabled={!peer} onPress={() => peer && router.push(`/people?sub=${encodeURIComponent(peer.sub)}` as never)} style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: "700", color: CHAT_COLOR.ink }}>{peer?.name ?? ""}</Text>
          </Pressable>
        </View>
      </View>
      {!room ? (
        <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>{error ? <ErrorView message={error} onRetry={back} /> : <LoadingView />}</View>
      ) : (
        <ScrollView
          ref={scroller}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingVertical: space.md }}
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={100}
          onScroll={(e) => {
            const n = e.nativeEvent;
            stick.current = n.contentOffset.y + n.layoutMeasurement.height >= n.contentSize.height - 80;
          }}
        >
          {more ? (
            <Pressable accessibilityRole="button" onPress={() => void loadOlder()} disabled={older} style={{ alignSelf: "center", paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.25)" }}>
              <Text style={{ color: "#FFFFFF", fontSize: 13 }}>{older ? "載入中…" : "看更早的訊息"}</Text>
            </Pressable>
          ) : null}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
            return (
              <Fragment key={m.seq}>
                {newDay ? (
                  <View style={{ alignSelf: "center", marginTop: 12, marginBottom: 4, paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.22)" }}>
                    <Text style={{ color: "#FFFFFF", fontSize: 12 }}>{dayLabel(m.at)}</Text>
                  </View>
                ) : null}
                <Bubble m={m} read={m.seq <= peerRead} peerName={room.peer.name} peerAvatar={room.peer.avatarUrl} showAvatar={newDay || !prev || prev.mine !== m.mine} />
              </Fragment>
            );
          })}
        </ScrollView>
      )}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 10, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 8), backgroundColor: "#FFFFFF" }}>
        <TextInput
          accessibilityLabel="輸入訊息"
          value={text}
          onChangeText={setText}
          placeholder="輸入訊息"
          placeholderTextColor="#9AA0A6"
          multiline
          maxLength={CHAT_TEXT_MAX}
          editable={!!room}
          onKeyPress={(e) => {
            // 電腦：Enter 送出、Shift＋Enter 換行；手機鍵盤的換行鍵照樣是換行。
            const ev = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean };
            if (Platform.OS === "web" && ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches) {
              e.preventDefault();
              void send();
            }
          }}
          style={[{ flex: 1, minHeight: 40, maxHeight: 120, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: 16, lineHeight: 22, backgroundColor: "#F1F3F5", color: CHAT_COLOR.ink }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="傳送" disabled={!text.trim() || sending} onPress={() => void send()} style={{ width: 44, height: 40, alignItems: "center", justifyContent: "center", opacity: !text.trim() || sending ? 0.35 : 1 }}>
          <Icon name="send" size={26} color="#3478F6" />
        </Pressable>
      </View>
    </View>
  );
}
