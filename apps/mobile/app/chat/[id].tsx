import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useKeyboardOwner } from "@/lib/keyboard";
import { Fragment, useCallback, useEffect, useRef, useState, type ElementRef } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, TextInput, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, CHAT_MEMBER_CODE_RE, CHAT_SECRETARY, CHAT_TEXT_MAX, type ChatBadge, type ChatFile, type ChatMsg, type ChatRoom, type LockerMine } from "@/api/client";
import { FileBubble, LinkCard, firstUrl } from "@/features/chat/chat-file";
import { ContactCard } from "@/features/chat/contact-card";
import { chatPickSupported, pickChatFiles } from "@/features/chat/chat-pick";
import { CHAT_FILE_ACCEPT, ChatCoursePick, ChatLockerPick, ChatPlusSheet, ChatStagePick, type ChatPlusPick } from "@/features/chat/chat-plus";
import { CHAT_IDLE_MS, CHAT_IDLE_POLL_MS, ChatAvatar, chatBadgeWidth, PushDot, clockLabel, dayKey, DayChip, UnreadDivider, useChatColors, useChatFont } from "@/features/chat/chat-ui";
import { ChatViewer } from "@/features/chat/chat-viewer";
import { countWord, DateJumpSheet, FindBar, FindHeader, Hl, scrollToCur, useRowScroll, useSettled } from "@/features/chat/chat-find";
import { uploadLockerFiles } from "@/features/locker/locker-upload";
import { startUploadTask } from "@/features/upload/upload-tasks";
import { leavePage } from "@/lib/nav-trail";
import { backToChatHome } from "@/features/chat/chat-return";
import { ChatTopBar, ChatTopFrame, TopTitle } from "@/features/chat/chat-topbar";
import { MsgMenu, type MsgAction } from "@/features/chat/chat-msg-menu";
import { StaticRankBadge } from "@/features/rank-badge";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { space } from "@/theme/tokens";
import { ErrorView, Icon, LoadingView, shareIconName } from "@/ui";
import { confirmDanger } from "@/features/confirm";
import { ChatForward, Check, ShareChoiceBar, shareOut } from "@/features/chat/chat-forward";
import { absoluteUrl } from "@/lib/share";
import { useBackToClose } from "@/lib/back-close";
import { CHAT_MSGS_ID, useNoBrowserLongPress } from "@/features/chat/chat-no-select";
import { NO_PULL } from "@/ui/screen";
import { ChatAdd } from "./add";
import { flashText } from "@/ui/flash-notice";

const URL_RE = /(https?:\/\/[^\s]+)/g;
/** 訊息文字：只有網址會變成可以點的連結（日期、時間、電話都不會，杜杜龍 2026-12-18）。 */
function MsgText({ text, mine, q, cur }: { text: string; mine: boolean; /** 搜尋中：關鍵字黃色底。 */ q?: string; /** 這一則裡第幾個是「目前這一筆」（橘色）。 */ cur?: number }) {
  const cc = useChatColors();
  const parts = text.split(URL_RE);
  // 每一段前面已經有幾個關鍵字（網址那一段也算，和伺服器的計數一致）。
  const before = parts.map((_, i) => (q ? parts.slice(0, i).reduce((a, p) => a + countWord(p, q), 0) : 0));
  const fs = useChatFont();
  return (
    <Text style={{ fontSize: fs, lineHeight: fs + 6, color: mine ? cc.mineInk : cc.ink }}>
      {parts.map((p, i) => (i % 2 ? <Text key={i} style={{ color: mine ? "#1155CC" : cc.link, textDecorationLine: "underline" }} onPress={() => void Linking.openURL(p)}>{p}</Text> : <Fragment key={i}>{q ? <Hl text={p} q={q} cur={cur == null ? undefined : cur - before[i]!} /> : p}</Fragment>))}
    </Text>
  );
}

// 我能不能傳檔案（有沒有自己的 Line雲端頻道）：這次開 App 只問一次。
let mineOnce: Promise<LockerMine> | null = null;
const lockerMine = () => (mineOnce ??= api<LockerMine>("GET", "/locker/mine").catch((e) => ((mineOnce = null), Promise.reject(e))));

function Bubble({ m, read, peerName, peerSub, peerAvatar, peerBadge, showAvatar, secretary, onView, q, cur, onLayout, onMenu, onQuote, onShare, sel, onToggle }: { m: ChatMsg; read: boolean; peerName: string; peerSub?: string; peerAvatar: string | null; /** 對方頭像右上角的獎章。 */ peerBadge?: ChatBadge | null; showAvatar: boolean; secretary: boolean; onView: (f: ChatFile) => void; q?: string; /** 搜尋：這一則裡第幾個是目前這一筆。 */ cur?: number; onLayout?: (e: LayoutChangeEvent) => void; /** 長按＝訊息選單。 */ onMenu?: (e: GestureResponderEvent) => void; /** 點回覆的引用＝跳到原訊息。 */ onQuote?: (seq: number) => void; /** 旁邊的分享圓鈕（非純文字才有）。 */ onShare?: () => void; /** 分享選取模式：這一則有沒有勾（undefined＝不在選取模式）。 */ sel?: boolean; onToggle?: () => void }) {
  const cc = useChatColors();
  const link = m.file || m.recalled ? null : firstUrl(m.body);
  // 照片、影片、檔案、連結（純文字以外）旁邊都有分享圓鈕，對方傳的在右邊、自己傳的在左邊，垂直置中；圖示跟著手機系統（杜杜龍 2026-12-18，照 LINE）。
  const shareBtn = !m.recalled && sel === undefined && onShare && (m.file || link) ? (
    <Pressable accessibilityRole="button" accessibilityLabel="分享這一則給聊天好友" onPress={onShare} hitSlop={4} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: cc.dark ? "#2B2B2E" : "rgba(0,0,0,0.32)" }}>
      <Icon name={shareIconName()} size={24} color="#FFFFFF" />
    </Pressable>
  ) : null;
  const meta = (
    <View style={{ alignSelf: "stretch", alignItems: m.mine ? "flex-end" : "flex-start", justifyContent: "flex-end", paddingBottom: 2 }}>
      {shareBtn ? <View style={{ flex: 1, justifyContent: "center", paddingVertical: 6 }}>{shareBtn}</View> : null}
      {/* 多位秘書共用秘書信箱（杜杜龍 2026-12-21）：秘書彼此看得到這則是哪一位傳的；會員那邊後端不給，看不到。 */}
      {m.by ? <Text numberOfLines={1} style={{ fontSize: 11, color: cc.meta, fontWeight: "700", maxWidth: 72 }}>{m.by}</Text> : null}
      {/* 廣播（群發）訊息標一個小喇叭（杜杜龍 2026-12-22）：只有送出的人看得到（後端只給送出的人 bc）。 */}
      {m.bc ? <Icon name="megaphone-outline" size={13} color={cc.meta} /> : null}
      {m.mine && read ? <Text style={{ fontSize: 11, color: cc.meta }}>已讀</Text> : null}
      <Text style={{ fontSize: 11, color: cc.meta }}>{clockLabel(m.at)}</Text>
    </View>
  );
  const ink = m.mine ? cc.mineInk : cc.ink;
  const bubble = m.recalled ? (
    // 收回的訊息：兩邊都只顯示「已收回訊息」（資料庫原文永久保留）
    <View style={{ maxWidth: "72%", paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: cc.meta }}>
      <Text style={{ fontSize: 16, color: cc.meta }}>{m.mine ? "你已收回訊息" : `${peerName}已收回訊息`}</Text>
    </View>
  ) : m.kind === "contact" ? (
    <ContactCard m={m} onLongPress={onMenu} />
  ) : m.file ? (
    <FileBubble file={m.file} mine={m.mine} onView={onView} onLongPress={onMenu} />
  ) : (
    <Pressable onLongPress={onMenu} delayLongPress={400} accessibilityHint="長按可以複製、收回、回覆、分享" style={{ maxWidth: "72%", alignItems: m.mine ? "flex-end" : "flex-start" }}>
      <View style={{ paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: m.mine ? cc.mine : cc.theirs, gap: 6 }}>
        {m.reply ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`回覆${m.reply.name}：${m.reply.text}，點一下跳到原訊息`} onPress={() => onQuote?.(m.reply!.seq)} style={{ borderLeftWidth: 3, borderLeftColor: m.mine ? "rgba(0,0,0,0.3)" : cc.meta, paddingLeft: 8 }}>
            <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "700", color: ink, opacity: 0.8 }}>{m.reply.name}</Text>
            <Text numberOfLines={2} style={{ fontSize: 15, color: ink, opacity: 0.7 }}>{m.reply.text}</Text>
          </Pressable>
        ) : null}
        <MsgText text={m.body} mine={m.mine} q={q} cur={cur} />
        {link ? <LinkCard url={link} ink={ink} /> : null}
      </View>
    </Pressable>
  );
  const row = (
    <View onLayout={sel === undefined ? onLayout : undefined} pointerEvents={sel === undefined ? "auto" : "none"} style={{ flex: sel === undefined ? undefined : 1, flexDirection: "row", justifyContent: m.mine ? "flex-end" : "flex-start", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, marginTop: 6 }}>
      {m.mine ? <>{meta}{bubble}</> : <><View style={{ width: 36, alignSelf: "flex-start" }}>{showAvatar ? <ChatAvatar sub={peerSub} url={peerAvatar} name={peerName} size={36} secretary={secretary} badge={peerBadge} /> : null}</View>{bubble}{meta}</>}
    </View>
  );
  if (sel === undefined) return row;
  // 分享選取模式：左邊勾選圓圈，點整列就勾／取消（收回的不能選）。
  return (
    <Pressable onLayout={onLayout} accessibilityRole="checkbox" accessibilityState={{ checked: sel, disabled: !!m.recalled }} disabled={m.recalled} onPress={onToggle} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 10, backgroundColor: sel ? "rgba(6,199,85,0.12)" : "transparent" }}>
      <View style={{ opacity: m.recalled ? 0.3 : 1 }}><Check on={sel} /></View>
      {row}
    </Pressable>
  );
}

/**
 * 聊天室（杜杜龍 2026-12-18；仿 LINE：藍灰色背景、自己的訊息綠色靠右、旁邊顯示「已讀」與傳送時間、最新的訊息在最下面）。
 * 一次只讀一頁（40 則），往上按「看更早的訊息」再讀一頁；開著的時候每 3 秒只問「有沒有新的」。訊息不能刪除。
 */
export default function ChatRoomScreen() {
  // `/chat/TW9475831`＝加好友網址（chat/ 後面是會員編號代碼，不是聊天室編號；杜杜龍 2026-12-18）。
  const { id } = useLocalSearchParams<{ id: string }>();
  return CHAT_MEMBER_CODE_RE.test(id ?? "") ? <ChatAdd code={id!.toUpperCase()} /> : <ChatRoom />;
}
function ChatRoom() {
  // as=sec＝用「寰宇總部祕書」的身分（秘書信箱；只有目前擔任秘書的會員進得來）。
  // find／seq：從聊天首頁的搜尋結果點進來＝直接進入搜尋、跳到那一則（杜杜龍 2026-12-18）。
  const { id, as, find, seq: seqParam } = useLocalSearchParams<{ id: string; as?: string; find?: string; seq?: string }>();
  const sec = as === "sec";
  const q = sec ? "as=sec" : "";
  const insets = useSafeAreaInsets();
  const cc = useChatColors();
  const chatFs = useChatFont();
  // 輸入框：平常一列高，打到第二列才長高，最高 120（杜杜龍 2026-12-19：只要一列的高度）。
  const oneLine = chatFs + 6 + 18;
  const [inH, setInH] = useState(0);
  const { member } = useSession();
  const { config } = useUiConfig();
  const [view, setView] = useState<ChatFile | null>(null);

  const [canFile, setCanFile] = useState<{ ok: boolean; why: string } | null>(null);
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [more, setMore] = useState(false);
  const [peerRead, setPeerRead] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState(false);
  // ── 長按訊息的選單（杜杜龍 2026-12-18：只留複製、收回、回覆、分享，不要貼圖） ──
  const [act, setAct] = useState<{ m: ChatMsg; y: number } | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMsg | null>(null);
  // ── 分享給聊天好友（杜杜龍 2026-12-18，照 LINE）：先勾要分享的訊息（可以複選），再選要分享給誰。 ──
  useNoBrowserLongPress();
  const [sel, setSel] = useState<Set<number> | null>(null);
  const [fwd, setFwd] = useState(false);
  // 傳聯絡人名片（杜杜龍 2026-12-19，仿 LINE）：輸入列的名片鈕 → 選好友（可以複選）→ 一人一張名片。
  const [contactPick, setContactPick] = useState(false);
  // 左下角「＋」＝上拉選單五顆按鈕（杜杜龍 2026-12-19）：照片、檔案、好友名片、課程教材、雲頻道。
  const [plus, setPlus] = useState(false);
  const [lockerPick, setLockerPick] = useState(false);
  const [coursePick, setCoursePick] = useState(false);
  const [stagePick, setStagePick] = useState(false);
  useBackToClose(() => setSel(null), !!sel && !fwd);
  const startShare = (seq: number) => {
    setReplyTo(null);
    setSel(new Set([seq]));
  };
  const toggleSel = (seq: number) =>
    setSel((o) => {
      const n = new Set(o ?? []);
      if (n.has(seq)) n.delete(seq);
      else n.add(seq);
      return n;
    });
  const input = useRef<ElementRef<typeof TextInput>>(null);
  // 打字時鍵盤上方那一列由輸入列自己負責（杜杜龍 2026-12-22：全站浮動的「⌄ 收起鍵盤」會蓋住輸入框與送出鈕）；點空白處照樣可以收鍵盤。
  const [typing, setTyping] = useState(false);
  useKeyboardOwner(typing ? { inline: true } : null);
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  const lastSeq = useRef(0);
  // 省力詢問（杜杜龍 2026-12-19，聊天擴充到 20 萬人、穩定第一）：最近 1 分鐘有人說話或在打字＝每 3 秒問一次；安靜下來＝每 10 秒問一次。
  const lastActive = useRef(Date.now());
  const lastPoll = useRef(0);
  const stick = useRef(true); // 目前停在最下面：有新訊息就自動捲到最下面
  const path = `/chat/convs/${id}`;
  // ── 放大鏡搜尋（杜杜龍 2026-12-18，照 LINE）：只搜尋這個對話的紀錄；︿＝更舊的、﹀＝更新的；日曆跳到某一天。 ──
  const [finding, setFinding] = useState(!!find);
  const [fq, setFq] = useState(find ?? "");
  const settled = useSettled(fq);
  const [hits, setHits] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [dateSheet, setDateSheet] = useState(false);
  const want = useRef<number | null>(Number(seqParam) || null);
  const msgsRef = useRef<ChatMsg[]>([]);
  const { place, go } = useRowScroll(scroller as never);
  // 「以下為尚未閱讀的訊息」分隔列（杜杜龍 2026-12-22，照 LINE）：進來時第一則還沒讀的訊息；這次進來期間固定在那裡，下次進來重新算。
  const [unreadSeq, setUnreadSeq] = useState<number | null>(null);
  const merge = (list: ChatMsg[]) =>
    setMsgs((old) => {
      msgsRef.current = old;
      const have = new Set(old.map((m) => m.seq));
      const add = list.filter((m) => !have.has(m.seq));
      if (!add.length) return old;
      const all = [...old, ...add].sort((a, b) => a.seq - b.seq);
      lastSeq.current = all[all.length - 1]!.seq;
      msgsRef.current = all;
      return all;
    });
  /** 真的在看：畫面在前景、而且這個視窗有焦點（瀏覽器縮到背景、切到別的 App 或分頁都不算）。只有這時候才讓伺服器算已讀。 */
  const lookingNow = () => typeof document === "undefined" || (document.visibilityState === "visible" && document.hasFocus());
  const toEnd = (animated = false) => setTimeout(() => scroller.current?.scrollToEnd({ animated }), 30);
  useEffect(() => {
    let alive = true;
    setRoom(null);
    setMsgs([]);
    setUnreadSeq(null);
    lastSeq.current = 0;
    api<ChatRoom>("GET", `${path}?${[lookingNow() ? "seen=1" : "", q].filter(Boolean).join("&")}`)
      .then(async (r) => {
        if (!alive) return;
        // 進來之前有 N 則未讀＝對方最後傳的 N 則：分隔列放在其中第一則上面。這一頁（40 則）放不下就把中間的一次讀進來。
        const need = r.unreadWas ?? 0;
        let list = r.msgs;
        let moreNow = r.more;
        if (need > list.filter((m) => !m.mine).length && r.more && list.length) {
          try {
            const older = await api<ChatRoom>("GET", `${path}?before=${list[0]!.seq}&from=${Math.max(1, list[0]!.seq - (need - list.length) - 5)}${q ? `&${q}` : ""}`);
            list = [...older.msgs, ...list];
            moreNow = older.more;
          } catch {
            // 讀不到就照這一頁有的放
          }
          if (!alive) return;
        }
        let first: number | null = null;
        for (let i = list.length - 1, n = 0; i >= 0 && n < need; i--) if (!list[i]!.mine) (n++, (first = list[i]!.seq));
        setUnreadSeq(first);
        setRoom(r);
        setMore(moreNow);
        setPeerRead(r.peerRead);
        merge(list);
        if (want.current) return;
        // 進聊天室的定位（杜杜龍 2026-12-22）：「寰宇總部」永遠停在最新一則；其他聊天停在未讀分隔列，沒有未讀才停在最新一則。
        if (first != null && r.peer.sub !== CHAT_SECRETARY) (stick.current = false), go("unread", 10, { top: 8, animated: false });
        else toEnd();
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
        if (Date.now() - lastActive.current > CHAT_IDLE_MS && Date.now() - lastPoll.current < CHAT_IDLE_POLL_MS) return;
        lastPoll.current = Date.now();
        // 真的在看（畫面在前景、而且這個視窗有焦點）才算已讀；App 縮到背景時照樣收新訊息，但不讓對方看到「已讀」（杜杜龍 2026-12-18）。
        api<ChatRoom>("GET", `${path}?after=${lastSeq.current}${lookingNow() ? "&seen=1" : ""}${q ? `&${q}` : ""}`)
          .then((r) => {
            setPeerRead(r.peerRead);
            if (r.recalled?.length) {
              const gone = new Set(r.recalled);
              setMsgs((old) => (old.some((m) => gone.has(m.seq) && !m.recalled) ? old.map((m) => (gone.has(m.seq) ? { seq: m.seq, mine: m.mine, kind: "text", body: "", at: m.at, recalled: true } : m)) : old));
            }
            if (r.erased?.length) {
              const del = new Set(r.erased);
              setMsgs((old) => (old.some((m) => del.has(m.seq)) ? old.filter((m) => !del.has(m.seq)) : old));
            }
            if (r.msgs.length) {
              lastActive.current = Date.now();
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
  /** 捲到某一則；還沒讀進來（太舊）就先把中間的訊息一次讀進來。 */
  const jump = async (seq: number, exact = false) => {
    stick.current = false;
    const first = msgsRef.current[0]?.seq;
    if (first != null && seq < first) {
      try {
        const r = await api<ChatRoom>("GET", `${path}?before=${first}&from=${seq}${q ? `&${q}` : ""}`);
        setMore(r.more);
        merge(r.msgs);
      } catch (e) {
        return flashText((e as Error).message);
      }
    }
    if (exact) scrollToCur(() => go(seq));
    else go(seq);
  };
  // 打字停 0.3 秒就搜尋；預設跳到最新的那一則（從首頁點進來的就跳到點的那一則）。
  useEffect(() => {
    if (!finding || !room) return;
    const k = settled.trim();
    if (!k) return setHits([]), setPos(0);
    let alive = true;
    api<{ seqs: number[] }>("GET", `${path}/find?q=${encodeURIComponent(k)}${q ? `&${q}` : ""}`)
      .then((r) => {
        if (!alive) return;
        setHits(r.seqs);
        if (!r.seqs.length) return setPos(0);
        const w = want.current;
        want.current = null;
        const idx = w != null && r.seqs.includes(w) ? r.seqs.indexOf(w) : r.seqs.length - 1;
        setPos(r.seqs.length - idx);
        void jump(r.seqs[idx]!, true);
      })
      .catch((e: Error) => alive && flashText(e.message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finding, settled, !!room]);
  const hop = (d: 1 | -1) => {
    const p = pos + d;
    if (p < 1 || p > hits.length) return;
    setPos(p);
    void jump(hits[hits.length - p]!, true);
  };
  // 目前這一筆：哪一則、那一則裡第幾個（同一則出現兩次＝兩筆，伺服器把編號重複給）。
  const curIdx = pos > 0 ? hits.length - pos : -1;
  const curHit = curIdx >= 0 && hits[curIdx] != null ? { seq: hits[curIdx]!, n: hits.slice(0, curIdx).filter((x) => x === hits[curIdx]).length } : null;
  const toDate = async (ymd: string) => {
    try {
      const r = await api<{ seq: number | null }>("GET", `${path}/find?date=${ymd}${q ? `&${q}` : ""}`);
      if (r.seq == null) return flashText("這個對話還沒有訊息");
      void jump(r.seq);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const endFind = () => {
    setFinding(false);
    setFq("");
    setHits([]);
    setPos(0);
  };
  const send = async () => {
    lastActive.current = Date.now();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const r = await api<{ msg: ChatMsg }>("POST", `${path}/send${q ? `?${q}` : ""}`, { text: body, ...(replyTo ? { replyTo: replyTo.seq } : {}) });
      setText("");
      setReplyTo(null);
      merge([r.msg]);
      stick.current = true;
      toEnd(true);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  // 能不能傳檔案：檔案只存在自己的 Line雲端頻道，所以要先有雲頻道（還沒有的人按鈕是灰色的，按了說明原因）。
  useEffect(() => {
    if (!chatPickSupported) return setCanFile({ ok: false, why: "手機 App 版還不能傳檔案，請用瀏覽器打開行動大學" });
    let alive = true;
    lockerMine()
      .then((m) => alive && setCanFile(m.locker?.can.edit ? { ok: true, why: "" } : { ok: false, why: m.eligibleUnsure ? "還在確認你的 Line雲端頻道資格，請稍後再試" : `傳送的檔案會存進你自己的 Line雲端頻道。你目前還沒有 Line雲端頻道（${m.minRankName || "指定獎銜"}以上才有），所以暫時不能傳檔案` }))
      .catch(() => alive && setCanFile(null));
    return () => {
      alive = false;
    };
  }, []);
  const attach = async (accept?: string) => {
    if (!room || !member) return;
    if (canFile && !canFile.ok) return flashText(canFile.why);
    const files = await pickChatFiles(accept);
    if (!files.length) return;
    // 先存進自己的 Line雲端頻道（只有自己看得到；同一個檔案已經存過就直接用那一個），再把檔案編號傳進聊天室。
    // 放進 Line雲端頻道的「聊天檔案」資料夾（固定私密，杜杜龍 2026-12-18）。
    let folder = "";
    try {
      folder = (await api<{ id: string }>("POST", "/locker/chat-folder")).id;
    } catch (e) {
      return flashText((e as Error).message);
    }
    // 背景上傳（杜杜龍 2026-12-18）：登記成全站上傳工作，離開這個聊天室也繼續傳、傳完照樣送進聊天室；進度在上方工具列正下方的狀態列。
    const job = startUploadTask(`上傳中：${files[0]!.name}`);
    const up = await uploadLockerFiles(member.sub, folder, files, config.app.lockerFileMaxMb, job.update, "private", undefined, true, job.signal).finally(job.done);
    if (job.signal.aborted) flashText("已取消上傳");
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
  // 雲頻道裡已經存好的檔案直接傳（不重新上傳、不多存一份）。
  const sendItems = async (ids: string[]) => {
    const errs: string[] = [];
    for (const itemId of ids) {
      try {
        const r = await api<{ msg: ChatMsg }>("POST", `${path}/send${q ? `?${q}` : ""}`, { itemId });
        merge([r.msg]);
      } catch (e) {
        errs.push((e as Error).message);
      }
    }
    stick.current = true;
    toEnd(true);
    if (errs.length) flashText(errs[0]!);
  };
  // 課程教材：傳「名稱＋網址」，聊天裡自動長出連結小卡。
  const sendText = async (body: string) => {
    lastActive.current = Date.now();
    const r = await api<{ msg: ChatMsg }>("POST", `${path}/send${q ? `?${q}` : ""}`, { text: body });
    merge([r.msg]);
    stick.current = true;
    toEnd(true);
  };
  const onPlus = (k: ChatPlusPick) => {
    setPlus(false);
    // 照片、影片直接打開手機的照片／影片挑選（不出現「檔案」等其他選項）。
    if (k === "photo") void attach("image/*");
    else if (k === "video") void attach("video/*");
    // 檔案：只列文件類（不給相機、攝影機選項，直接進手機的檔案選擇頁）。
    else if (k === "file") void attach(CHAT_FILE_ACCEPT);
    else if (k === "contact") setContactPick(true);
    else if (k === "course") setCoursePick(true);
    else if (k === "stage") setStagePick(true);
    else setLockerPick(true);
  };
  const sendContacts = async (subs: string[]) => {
    for (const contact of subs) {
      const r = await api<{ msg: ChatMsg }>("POST", `${path}/send${q ? `?${q}` : ""}`, { contact });
      merge([r.msg]);
    }
    stick.current = true;
    toEnd(true);
  };
  const pick = async (a: MsgAction) => {
    const m = act?.m;
    setAct(null);
    if (!m) return;
    if (a === "copy") return void Clipboard.setStringAsync(m.body).then(() => flashText("已複製"), () => flashText("無法複製"));
    if (a === "share") return startShare(m.seq);
    if (a === "reply") {
      setReplyTo(m);
      setTimeout(() => input.current?.focus(), 50);
      return;
    }
    // 刪除（秘書信箱，杜杜龍 2026-12-22）：整筆刪掉、不留痕跡（不是收回）。群發的那則＝這次群發從所有收到的人那邊一起刪。刪了救不回來，要打 ok。
    if (a === "erase") {
      const bc = m.bc;
      if (!bc) return;
      const ok = await confirmDanger("收回廣播訊息", "會從所有收到這次廣播的會員聊天室裡一起刪除，對方畫面上完全看不到、也不會顯示「已收回」。刪了就救不回來。", "收回");
      if (!ok) return;
      try {
        await api("POST", `${path}/erase${q ? `?${q}` : ""}`, { bc });
        setMsgs((old) => old.filter((x) => x.bc !== bc));
        if (replyTo?.seq === m.seq) setReplyTo(null);
        flashText("已收回廣播訊息，其他會員那邊也會在一分鐘內一起刪掉");
      } catch (e) {
        flashText((e as Error).message);
      }
      return;
    }
    // 收回：按了就收回（不再多問，App 最高原則：盡量減少打擾）
    try {
      await api("POST", `${path}/msgs/${m.seq}/recall${q ? `?${q}` : ""}`);
      setMsgs((old) => old.map((x) => (x.seq === m.seq ? { seq: x.seq, mine: x.mine, kind: "text", body: "", at: x.at, recalled: true } : x)));
      if (replyTo?.seq === m.seq) setReplyTo(null);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 左上角返回：秘書代回的對話回秘書信箱；其他一律回聊天首頁「全部」並捲到這一位（杜杜龍 2026-12-18，features/chat/chat-return.ts）。
  const back = () => (sec ? leavePage("/chat/secretary") : backToChatHome(Number(id)));
  const peer = room?.peer;
  const peerIsSec = peer?.sub === CHAT_SECRETARY;
  return (
    // 聊天室不要「往下拉就重新整理」（杜杜龍 2026-12-18）：往上翻舊訊息時很容易誤觸。
    <View style={{ flex: 1, backgroundColor: cc.room }} {...NO_PULL}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* 上方工具列外框和聊天其他畫面同一個 ChatTopFrame（杜杜龍 2026-12-19：不要陰影，和「AI助理(網友留言)」一樣）。 */}
      <ChatTopFrame>
      {finding ? <FindHeader value={fq} onChange={setFq} onBack={endFind} /> : (
      // 上方工具列和聊天首頁一模一樣（杜杜龍 2026-12-18），只有左邊「聊天▾」換成對方的名字＋獎銜徽章圖；按分類膠囊＝回聊天首頁那個分類。
      <ChatTopBar
        current={null}
        onTab={(t) => (sec ? leavePage("/chat/secretary") : backToChatHome(Number(id), t))}
        onSearch={() => room && setFinding(true)}
        title={
          <>
          {/* 左上角返回一律回聊天首頁「全部」（杜杜龍 2026-12-18，chat-return.ts）；返回鈕是共用的 ChatBackButton（TopTitle 的 onBack）。 */}
          <TopTitle
            onBack={back}
            name={`${peer?.name ?? ""}${sec && peer ? "（祕書代回）" : ""}`}
            label={peer ? `看${peer.name}的個人頁` : "對方"}
            after={peer && !peerIsSec ? <PushDot on={peer.push} size={18} /> : undefined}
            onPress={peer && !peerIsSec ? () => router.push(`/people?sub=${encodeURIComponent(peer.sub)}` as never) : undefined}
            badge={room?.peerBadge ? <StaticRankBadge url={room.peerBadge.url} art={room.peerBadge.art} label={room.peerBadge.label} width={chatBadgeWidth(26, room.peerBadge.art)} maxHeight={40} /> : undefined}
          />
          </>
        }
      />
      )}
      </ChatTopFrame>
      {!room ? (
        <View style={{ flex: 1, backgroundColor: cc.dark ? cc.room : "#FFFFFF" }}>{error ? <ErrorView message={error} onRetry={back} /> : <LoadingView />}</View>
      ) : (
        <ScrollView
          ref={scroller}
          style={{ flex: 1 }}
          nativeID={CHAT_MSGS_ID}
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
                {m.seq === unreadSeq && !finding ? <UnreadDivider onLayout={place("unread")} /> : null}
                {newDay ? <DayChip at={m.at} /> : null}
                <Bubble onLayout={place(m.seq)} q={finding ? settled : undefined} cur={finding && curHit && curHit.seq === m.seq ? curHit.n : undefined} onMenu={finding || sel || m.recalled ? undefined : (e) => setAct({ m, y: e.nativeEvent.pageY })} onShare={finding ? undefined : () => startShare(m.seq)} sel={sel ? sel.has(m.seq) : undefined} onToggle={() => toggleSel(m.seq)} onQuote={(s2) => void jump(s2)} m={m} read={m.seq <= peerRead} peerName={room.peer.name} peerSub={room.peer.sub} peerAvatar={room.peer.avatarUrl} peerBadge={room.peerBadge} showAvatar={newDay || !prev || prev.mine !== m.mine} secretary={peerIsSec} onView={setView} />
              </Fragment>
            );
          })}
        </ScrollView>
      )}
      {finding ? <FindBar pos={pos} total={hits.length} onOlder={() => hop(1)} onNewer={() => hop(-1)} onDate={() => setDateSheet(true)} bottom={insets.bottom} /> : null}
      {dateSheet ? <DateJumpSheet onClose={() => setDateSheet(false)} onPick={(d) => void toDate(d)} /> : null}
      {sel ? (
        // 選取模式：輸入框換成「取消／站內／其他App」（共用 ShareChoiceBar，杜杜龍 2026-12-18）
        <ShareChoiceBar count={sel.size} bottom={insets.bottom} bar={cc.bar} ink={cc.ink} line={cc.meta} onCancel={() => setSel(null)} onInner={() => setFwd(true)} onOther={() => { shareOut(msgs.filter((m) => sel.has(m.seq) && !m.recalled).sort((a, b) => a.seq - b.seq).map((m) => (m.file ? absoluteUrl(m.file.url) : m.body))); setSel(null); }} />
      ) : null}
      {plus ? <ChatPlusSheet canFile={canFile} onPick={onPlus} onClose={() => setPlus(false)} /> : null}
      {lockerPick && member ? <ChatLockerPick owner={member.sub} onSend={sendItems} onClose={() => setLockerPick(false)} /> : null}
      {stagePick && member ? <ChatStagePick me={member.sub} onSend={sendText} onClose={() => setStagePick(false)} /> : null}
      {coursePick ? <ChatCoursePick onSend={sendText} onClose={() => setCoursePick(false)} /> : null}
      {contactPick ? <ChatForward pickOnly={{ title: "選擇要傳的聯絡人", button: "傳送", onPick: sendContacts }} onClose={() => setContactPick(false)} onDone={() => setContactPick(false)} /> : null}
      {sel && fwd ? <ChatForward convPath={`${path}${q ? `?${q}` : ""}`} seqs={[...sel].sort((a, b) => a - b)} onClose={() => setFwd(false)} onDone={() => { setFwd(false); setSel(null); }} /> : null}
      {finding || sel || !replyTo ? null : (
        // 回覆中：輸入框上方顯示要回覆的那一則，✕ 取消
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 14, paddingRight: 4, paddingTop: 6, backgroundColor: cc.bar }}>
          <Icon name="return-up-back-outline" size={20} color={cc.meta} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "700", color: cc.ink }}>回覆 {replyTo.mine ? (member?.name ?? "自己") : (room?.peer.name ?? "")}</Text>
            <Text numberOfLines={1} style={{ fontSize: 13, color: cc.meta }}>{replyTo.file ? replyTo.file.name : replyTo.body}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="取消回覆" onPress={() => setReplyTo(null)} hitSlop={6} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Icon name="close" size={22} color={cc.meta} />
          </Pressable>
        </View>
      )}
      {finding || sel ? null : (
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, paddingHorizontal: 6, paddingTop: 8, paddingBottom: 8, backgroundColor: cc.bar }}>
        <Pressable accessibilityRole="button" accessibilityLabel="傳照片、影片、檔案、我的雲端、我的上台、課程教材、好友名片" disabled={!room} onPress={() => setPlus(true)} style={{ width: 44, height: 40, alignItems: "center", justifyContent: "center", opacity: !room ? 0.35 : 1 }}>
          <Icon name="add" size={30} color={cc.ink} />
        </Pressable>
        <TextInput
          ref={input}
          accessibilityLabel="輸入訊息"
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          value={text}
          onChangeText={(t) => ((lastActive.current = Date.now()), setText(t))}
          placeholder="輸入訊息"
          placeholderTextColor={cc.hint}
          multiline
          rows={1}
          onContentSizeChange={(e) => setInH(Math.round(e.nativeEvent.contentSize.height))}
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
          style={[{ flex: 1, height: text ? Math.min(120, Math.max(oneLine, inH)) : oneLine, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: chatFs, lineHeight: chatFs + 6, backgroundColor: cc.field, color: cc.ink }, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="傳送" disabled={!text.trim() || sending} onPress={() => void send()} style={{ width: 44, height: 40, alignItems: "center", justifyContent: "center", opacity: !text.trim() || sending ? 0.35 : 1 }}>
          <Icon name="send" size={26} color="#3478F6" />
        </Pressable>
      </View>
      )}
      {view ? <ChatViewer file={view} onClose={() => setView(null)} /> : null}
      {act ? <MsgMenu m={act.m} erase={sec} y={act.y} onPick={(a) => void pick(a)} onClose={() => setAct(null)} /> : null}
    </View>
  );
}
