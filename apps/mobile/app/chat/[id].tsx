import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Fragment, useCallback, useEffect, useRef, useState, type ElementRef } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, CHAT_SECRETARY, CHAT_TEXT_MAX, type ChatFile, type ChatMsg, type ChatRoom, type LockerMine } from "@/api/client";
import { FileBubble, LinkCard, firstUrl } from "@/features/chat/chat-file";
import { chatPickSupported, pickChatFiles } from "@/features/chat/chat-pick";
import { CHAT_COLOR, ChatAvatar, clockLabel, dayKey, dayLabel, useChatColors } from "@/features/chat/chat-ui";
import { ChatViewer } from "@/features/chat/chat-viewer";
import { uploadLockerFiles, type UploadStep } from "@/features/locker/locker-upload";
import { leavePage } from "@/lib/nav-trail";
import { backToChatHome } from "@/features/chat/chat-return";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { space } from "@/theme/tokens";
import { ErrorView, Icon, LoadingView } from "@/ui";
import { NO_PULL } from "@/ui/screen";
import { flashText } from "@/ui/flash-notice";

const URL_RE = /(https?:\/\/[^\s]+)/g;
/** 訊息文字：只有網址會變成可以點的連結（日期、時間、電話都不會，杜杜龍 2026-12-18）。 */
function MsgText({ text, mine }: { text: string; mine: boolean }) {
  const cc = useChatColors();
  const parts = text.split(URL_RE);
  return (
    <Text selectable style={{ fontSize: 16, lineHeight: 22, color: mine ? cc.mineInk : cc.ink }}>
      {parts.map((p, i) => (i % 2 ? <Text key={i} style={{ color: mine ? "#1155CC" : cc.link, textDecorationLine: "underline" }} onPress={() => void Linking.openURL(p)}>{p}</Text> : p))}
    </Text>
  );
}

// 我能不能傳檔案（有沒有自己的 LINE雲頻道）：這次開 App 只問一次。
let mineOnce: Promise<LockerMine> | null = null;
const lockerMine = () => (mineOnce ??= api<LockerMine>("GET", "/locker/mine").catch((e) => ((mineOnce = null), Promise.reject(e))));

function Bubble({ m, read, peerName, peerAvatar, showAvatar, secretary, onView }: { m: ChatMsg; read: boolean; peerName: string; peerAvatar: string | null; showAvatar: boolean; secretary: boolean; onView: (f: ChatFile) => void }) {
  const cc = useChatColors();
  const meta = (
    <View style={{ alignItems: m.mine ? "flex-end" : "flex-start", justifyContent: "flex-end", paddingBottom: 2 }}>
      {m.mine && read ? <Text style={{ fontSize: 11, color: cc.meta }}>已讀</Text> : null}
      <Text style={{ fontSize: 11, color: cc.meta }}>{clockLabel(m.at)}</Text>
    </View>
  );
  const link = m.file ? null : firstUrl(m.body);
  const bubble = m.file ? (
    <FileBubble file={m.file} mine={m.mine} onView={onView} />
  ) : (
    <View style={{ maxWidth: "72%", alignItems: m.mine ? "flex-end" : "flex-start" }}>
      <View style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: m.mine ? cc.mine : cc.theirs }}>
        <MsgText text={m.body} mine={m.mine} />
      </View>
      {link ? <LinkCard url={link} /> : null}
    </View>
  );
  return (
    <View style={{ flexDirection: "row", justifyContent: m.mine ? "flex-end" : "flex-start", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, marginTop: 6 }}>
      {m.mine ? <>{meta}{bubble}</> : <><View style={{ width: 36, alignSelf: "flex-start" }}>{showAvatar ? <ChatAvatar url={peerAvatar} name={peerName} size={36} secretary={secretary} /> : null}</View>{bubble}{meta}</>}
    </View>
  );
}

/**
 * 聊天室（杜杜龍 2026-12-18；仿 LINE：藍灰色背景、自己的訊息綠色靠右、旁邊顯示「已讀」與傳送時間、最新的訊息在最下面）。
 * 一次只讀一頁（40 則），往上按「看更早的訊息」再讀一頁；開著的時候每 3 秒只問「有沒有新的」。訊息不能刪除。
 */
export default function ChatRoomScreen() {
  // as=sec＝用「寰宇總部秘書」的身分（秘書信箱；只有目前擔任秘書的會員進得來）。
  const { id, as } = useLocalSearchParams<{ id: string; as?: string }>();
  const sec = as === "sec";
  const q = sec ? "as=sec" : "";
  const insets = useSafeAreaInsets();
  const cc = useChatColors();
  const { member } = useSession();
  const { config } = useUiConfig();
  const [view, setView] = useState<ChatFile | null>(null);
  const [step, setStep] = useState<UploadStep | null>(null);
  const [canFile, setCanFile] = useState<{ ok: boolean; why: string } | null>(null);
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
    api<ChatRoom>("GET", q ? `${path}?${q}` : path)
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
        api<ChatRoom>("GET", `${path}?after=${lastSeq.current}${q ? `&${q}` : ""}`)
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
      const r = await api<ChatRoom>("GET", `${path}?before=${msgs[0]!.seq}${q ? `&${q}` : ""}`);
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
      const r = await api<{ msg: ChatMsg }>("POST", `${path}/send${q ? `?${q}` : ""}`, { text: body });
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
  // 能不能傳檔案：檔案只存在自己的 LINE雲頻道，所以要先有雲頻道（還沒有的人按鈕是灰色的，按了說明原因）。
  useEffect(() => {
    if (!chatPickSupported) return setCanFile({ ok: false, why: "手機 App 版還不能傳檔案，請用瀏覽器打開行動大學" });
    let alive = true;
    lockerMine()
      .then((m) => alive && setCanFile(m.locker?.can.edit ? { ok: true, why: "" } : { ok: false, why: m.eligibleUnsure ? "還在確認你的 LINE雲頻道資格，請稍後再試" : `傳送的檔案會存進你自己的 LINE雲頻道。你目前還沒有 LINE雲頻道（${m.minRankName || "指定獎銜"}以上才有），所以暫時不能傳檔案` }))
      .catch(() => alive && setCanFile(null));
    return () => {
      alive = false;
    };
  }, []);
  const attach = async () => {
    if (!room || step || !member) return;
    if (canFile && !canFile.ok) return flashText(canFile.why);
    const files = await pickChatFiles();
    if (!files.length) return;
    // 先存進自己的 LINE雲頻道（只有自己看得到；同一個檔案已經存過就直接用那一個），再把檔案編號傳進聊天室。
    const up = await uploadLockerFiles(member.sub, "", files, config.app.lockerFileMaxMb, setStep, "private", undefined, true);
    for (const itemId of up.ids) {
      try {
        const r = await api<{ msg: ChatMsg }>("POST", `${path}/send${q ? `?${q}` : ""}`, { itemId });
        merge([r.msg]);
      } catch (e) {
        up.errors.push((e as Error).message);
      }
    }
    stick.current = true;
    toEnd(true);
    if (up.errors.length) flashText(up.errors[0]!);
  };
  // 左上角返回：秘書代回的對話回秘書信箱；其他一律回聊天首頁「全部」並捲到這一位（杜杜龍 2026-12-18，features/chat/chat-return.ts）。
  const back = () => (sec ? leavePage("/chat/secretary") : backToChatHome(Number(id)));
  const peer = room?.peer;
  const peerIsSec = peer?.sub === CHAT_SECRETARY;
  return (
    // 聊天室不要「往下拉就重新整理」（杜杜龍 2026-12-18）：往上翻舊訊息時很容易誤觸。
    <View style={{ flex: 1, backgroundColor: cc.room }} {...NO_PULL}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ paddingTop: insets.top, backgroundColor: cc.room }}>
        <View style={{ height: 52, flexDirection: "row", alignItems: "center", paddingHorizontal: 4, gap: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={back} hitSlop={6} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Icon name="chevron-back" size={28} color={cc.ink} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={peer ? `看${peer.name}的個人頁` : "對方"} disabled={!peer || peerIsSec} onPress={() => peer && router.push(`/people?sub=${encodeURIComponent(peer.sub)}` as never)} style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: "700", color: cc.ink }}>{peer?.name ?? ""}{sec && peer ? "（秘書信箱）" : ""}</Text>
          </Pressable>
        </View>
      </View>
      {!room ? (
        <View style={{ flex: 1, backgroundColor: cc.dark ? cc.room : "#FFFFFF" }}>{error ? <ErrorView message={error} onRetry={back} /> : <LoadingView />}</View>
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
            <Pressable accessibilityRole="button" onPress={() => void loadOlder()} disabled={older} style={{ alignSelf: "center", paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14, backgroundColor: cc.chip }}>
              <Text style={{ color: "#FFFFFF", fontSize: 13 }}>{older ? "載入中…" : "看更早的訊息"}</Text>
            </Pressable>
          ) : null}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
            return (
              <Fragment key={m.seq}>
                {newDay ? (
                  <View style={{ alignSelf: "center", marginTop: 12, marginBottom: 4, paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12, backgroundColor: cc.chip }}>
                    <Text style={{ color: "#FFFFFF", fontSize: 12 }}>{dayLabel(m.at)}</Text>
                  </View>
                ) : null}
                <Bubble m={m} read={m.seq <= peerRead} peerName={room.peer.name} peerAvatar={room.peer.avatarUrl} showAvatar={newDay || !prev || prev.mine !== m.mine} secretary={peerIsSec} onView={setView} />
              </Fragment>
            );
          })}
        </ScrollView>
      )}
      {step ? (
        <View style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: cc.bar, gap: 4 }}>
          <Text numberOfLines={1} style={{ fontSize: 13, color: cc.meta }}>{step.label}{step.pct != null ? `　${step.pct}%` : ""}</Text>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: cc.field, overflow: "hidden" }}>
            <View style={{ width: `${step.pct ?? 5}%`, height: 4, backgroundColor: CHAT_COLOR.green }} />
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, paddingHorizontal: 6, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 8), backgroundColor: cc.bar }}>
        <Pressable accessibilityRole="button" accessibilityLabel={canFile && !canFile.ok ? `傳照片、影片或檔案（目前不能用：${canFile.why}）` : "傳照片、影片或檔案"} disabled={!room || !!step} onPress={() => void attach()} style={{ width: 44, height: 40, alignItems: "center", justifyContent: "center", opacity: !room || step || (canFile && !canFile.ok) ? 0.35 : 1 }}>
          <Icon name="add" size={30} color={cc.ink} />
        </Pressable>
        <TextInput
          accessibilityLabel="輸入訊息"
          value={text}
          onChangeText={setText}
          placeholder="輸入訊息"
          placeholderTextColor={cc.hint}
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
          style={[{ flex: 1, minHeight: 40, maxHeight: 120, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: 16, lineHeight: 22, backgroundColor: cc.field, color: cc.ink }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="傳送" disabled={!text.trim() || sending} onPress={() => void send()} style={{ width: 44, height: 40, alignItems: "center", justifyContent: "center", opacity: !text.trim() || sending ? 0.35 : 1 }}>
          <Icon name="send" size={26} color="#3478F6" />
        </Pressable>
      </View>
      {view ? <ChatViewer file={view} onClose={() => setView(null)} /> : null}
    </View>
  );
}
