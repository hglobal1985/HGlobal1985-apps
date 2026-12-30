/** 一間聊天室的畫面：上面是對方、中間是訊息、下面是輸入列。大的東西（長按選單、搜尋、＋、分享）用到才下載。 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { api } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { shadow } from "@kit/theme/tokens.ts";
import { type Anchor, choiceSheet, confirmDanger, copyText, EmptyState, ErrorView, flashFail, flashText, Icon, lazyPart, Lightbox, Loading, Press, shareIcon, Text, TopBar, TopBarButton, usePageTitle } from "@kit/ui";
import { chatPreview, type ChatMsg, type ChatPeer, type ChatReply, HQ_ID } from "@shared/chat.ts";
import { kindOfFile } from "@shared/links.ts";
import { centerShort } from "@shared/walk/center.ts";
import { viewFile } from "@/features/files/view.ts";
import { Backdrop } from "./backdrop.tsx";
import { Bubble, DayPill, NewLine, type Acts } from "./bubble.tsx";
import { Composer, type ComposerHandle } from "./composer.tsx";
import { countWord, isHq, quoteOf, type Out, type Sec } from "./core.ts";
import { Face } from "./face.tsx";
import type { FindState } from "./find-bar.tsx";
import { hideChat } from "./hide.ts";
import { tellHome } from "./home-store.ts";
import { useChatColors } from "./look.ts";
import { isPic } from "./media.tsx";
import { type MenuPick, shotPick } from "./menu-pick.ts";
import { openUrl } from "./open-url.ts";
import { dropOut, retry, sendText } from "./outbox.ts";
import { chatSink } from "./sink.ts";
import { blanked, olderRoom, putHidden, putMsgs, reach, syncRoom } from "./room-store.ts";
import { Scroller } from "./scroll";
import type { ScrollerHandle } from "./scroll-types.ts";
import { Sealed } from "./sealed.tsx";
import type { Shot as Range } from "./shot-core.ts";
import { spanOf, tapped } from "./shot-core.ts";
import { ShotLayer } from "./shot-layer";
import { useRoom } from "./use-room.ts";

const MsgMenu = lazyPart(() => import("./msg-menu"));
const FindBar = lazyPart(() => import("./find-bar"));
const Plus = lazyPart(() => import("./plus"));
const Forward = lazyPart(() => import("./forward"));
const ShareBar = lazyPart(() => import("./share-bar"));
const Shot = lazyPart(() => import("./shot"));
const NO_FIND: FindState = { q: "", seqs: [], at: 0 };
/** 沒網路又沒存過這一間：先不知道對方是誰，自己還沒傳出去的照樣看得到。 */
const NOBODY: ChatPeer = { id: "", name: "", avatar: null, code: null, rankName: null, badge: null, center: null, registered: true };

export function Room({ conv, sec, find: firstFind, at }: { conv: number; sec: Sec; find?: string; at?: string }) {
  const { c, sp } = useTheme();
  const colors = useChatColors();
  const viewer = useViewer();
  const { store, room, lines } = useRoom(conv, sec);
  const { info } = room;
  const box = useRef<ScrollerHandle>(null);
  const input = useRef<ComposerHandle>(null);
  const [away, setAway] = useState(false);
  const [reply, setReply] = useState<ChatReply | null>(null);
  const [menu, setMenu] = useState<{ at: Anchor; picks: MenuPick[] } | null>(null);
  const [find, setFind] = useState<FindState | null>(firstFind ? { ...NO_FIND, q: firstFind, want: Number(at) || undefined } : null);
  const [flash, setFlash] = useState(0);
  const [plus, setPlus] = useState(false);
  const sink = useMemo(() => chatSink({ conv, sec }), [conv, sec]);
  /** 正在選截圖範圍；undefined＝沒有在截圖。 */
  const [shot, setShot] = useState<Range | undefined>(undefined);
  const [picked, setPicked] = useState<number[] | null>(null);
  const [send, setSend] = useState<number[] | null>(null);
  const [big, setBig] = useState<number | null>(null);
  const title = info ? info.peer.name : "聊天";
  // 第二行寫中心，不寫「中心」兩個字和代碼（杜杜龍 2026-12-28）。
  const from = info?.peer.center && !isHq(info.peer) ? centerShort(info.peer.center.name) : undefined;
  usePageTitle(title);

  /** 跳到第 seq 則：還沒載入就先拿回來，畫好了再捲過去。 */
  const jump = useCallback(
    async (seq: number, blink = true) => {
      if (!(await reach(store, seq))) return flashText("現在連不上，請再試一次", "bad");
      const m = store.get().items.find((x) => x.seq >= seq);
      if (!m) return;
      const key = m.mine && m.cid ? m.cid : `s${m.seq}`;
      for (let i = 0; i < 12 && !box.current?.toRow(key); i++) await new Promise((ok) => setTimeout(ok, 30));
      if (!blink) return;
      setFlash(m.seq);
      setTimeout(() => setFlash(0), 1200);
    },
    [store],
  );
  // 從搜尋結果、別的地方點進來：直接停在那一則。
  const target = Number(at) || 0;
  const loaded = !!info && !room.old;
  useEffect(() => {
    if (target && loaded) void jump(target);
  }, [target, loaded, jump]);

  const peerName = info?.peer.name ?? "";
  /** 對方已經刪除帳號：只能看。 */
  const gone = !!info?.peer.gone;
  const recall = useCallback(
    async (m: ChatMsg) => {
      const as = sec ? { as: sec } : {};
      const show = (x: ChatMsg) => {
        putMsgs(store, [x]);
        tellHome({ t: "fix", c: conv, m: x, ...as });
      };
      show(blanked(m));
      try {
        show((await api<{ item: ChatMsg }>("POST", `/chat/${conv}/recall`, { seq: m.seq, ...as })).item);
      } catch (e) {
        putMsgs(store, [m]);
        tellHome({ t: "fix", c: conv, m, ...as });
        flashFail(e);
      }
    },
    [store, conv, sec],
  );
  const eraseBc = useCallback(async (bc: number) => {
    const ok = await confirmDanger("收回廣播訊息", "會從所有收到這次廣播的會員聊天室裡一起刪除，對方畫面上完全看不到、也不會顯示「已收回」。刪了就救不回來。", "收回");
    if (!ok) return;
    try {
      await api("POST", `/chat/broadcast/${bc}/erase`);
      flashText("已收回", "good");
    } catch (e) {
      flashFail(e);
    }
  }, []);
  const names = useMemo(() => ({ me: sec ? (info?.self ?? "寰宇總部") : (viewer?.name ?? "我"), peer: peerName }), [sec, info?.self, viewer?.name, peerName]);
  const outFail = useCallback(async (o: Out) => {
    const k = await choiceSheet({ title: o.state === "fail" ? "這一則沒有傳出去" : "這一則還在傳", message: o.why, options: [...(o.state === "fail" ? [{ key: "again", label: "再傳一次", icon: "refresh" as const, tone: "primary" as const }] : []), { key: "drop", label: o.state === "fail" ? "刪除這一則" : "取消傳送", icon: "trash-outline", tone: "danger" }] });
    if (k === "again") retry(o.cid);
    if (k === "drop") dropOut(o.cid);
  }, []);
  const acts = useMemo<Acts>(
    () => ({
      jump: (seq) => void jump(seq),
      pick: (seq) => setPicked((l) => (l?.includes(seq) ? l.filter((x) => x !== seq) : [...(l ?? []), seq])),
      fail: (o) => void outFail(o),
      share: (m) => setPicked([m.seq]),
      view: (m) => {
        const f = m.file;
        if (!f || f.gone) return;
        if (f.link) return openUrl(f.link);
        if (!f.url) return flashText("還在處理，請過一會兒再打開", "plain");
        const type = kindOfFile(f.name).kind;
        // 照片、影片、聲音：在大圖裡看，可以左右滑到下一個。
        if (isPic(m) || type === "audio") return setBig(m.seq);
        viewFile({ name: f.name, type, size: f.size, ask: () => Promise.resolve({ url: f.url!, name: f.name, type, size: f.size }) });
      },
      menu: (m, spot, out) => {
        if (out) return void outFail(out);
        if (m.recalled) return;
        const hq = sec || m.bc !== undefined;
        const picks: MenuPick[] = [
          { key: "copy", label: "複製", icon: "hg-copy", why: m.kind === "text" ? undefined : "照片、影片、檔案不能複製文字", act: () => void copyText(m.body) },
          hq && m.mine && m.bc
            ? { key: "erase", label: "收回廣播", icon: "hg-recall", act: () => void eraseBc(m.bc!) }
            : { key: "recall", label: "收回", icon: "hg-recall", why: m.mine ? undefined : "只能收回自己傳的訊息", act: () => void recall(m) },
          {
            key: "reply",
            label: "回覆",
            icon: "hg-reply",
            why: gone ? "他已經刪除帳號，不能再回覆" : undefined,
            act: () => {
              setReply(quoteOf(m, names));
              input.current?.focus();
            },
          },
          { key: "share", label: "分享", icon: shareIcon("thin"), why: m.file?.gone ? "這個檔案已經刪除了" : undefined, act: () => setPicked([m.seq]) },
          shotPick(() => {
            const k = m.mine && m.cid ? m.cid : `s${m.seq}`;
            setPlus(false);
            setFind(null);
            setShot({ a: k, b: k });
          }),
        ];
        setMenu({ at: spot, picks });
      },
    }),
    [jump, names, recall, eraseBc, outFail, sec, gone],
  );
  const more = async () => {
    if (!info) return;
    const { peer, hidden } = info;
    const why = isHq(peer) && peer.id === HQ_ID ? "寰宇總部固定在最上面，不能隱藏" : undefined;
    const k = await choiceSheet({ title, options: [hidden ? { key: "show", label: "恢復顯示這個對話", sub: "回到聊天清單", icon: "eye-outline" } : { key: "hide", label: "隱藏這個對話", sub: "從清單收起來，訊息都還在；他再傳來會自己回到清單", icon: "eye-off-outline", why }] });
    if (k && (await hideChat({ id: peer.id, name: peer.name }, k === "hide", () => putHidden(store, k !== "hide")))) putHidden(store, k === "hide");
  };
  const text = (t: string) => {
    sendText({ conv, sec }, t, reply ?? undefined);
    setReply(null);
    box.current?.toEnd();
  };
  const read = info?.peerRead ?? 0;
  const q = find?.q ?? "";
  // 目前停在哪一則的第幾個：同一則出現兩次算兩筆。
  const hit = find?.seqs[find.at];
  const nth = find && hit !== undefined ? find.at - find.seqs.indexOf(hit) : -1;
  const pics = big === null ? [] : room.items.filter((m) => isPic(m) || m.seq === big);
  const last = room.items.at(-1);
  const keys = useMemo(() => lines.flatMap((l) => (l.t === "msg" ? [l.key] : [])), [lines]);
  const span = spanOf(keys, shot ?? null);
  const shots = { keys, shot: shot ?? null, onShot: setShot, onClose: () => setShot(undefined), head: { face: <Face peer={info?.peer ?? NOBODY} size={40} />, title } };

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: colors.back }}>
      <Backdrop />
      {shot !== undefined ? (
        <Shot part="top" {...shots} />
      ) : find ? (
        <FindBar conv={conv} sec={sec} find={find} onFind={setFind} onJump={(seq) => void jump(seq, false)} part="top" />
      ) : (
        <TopBar
          title={title}
          subtitle={gone ? "已刪除帳號" : from}
          up={sec ? `/chat?as=${sec}` : "/chat"}
          leading={info ? <Face peer={info.peer} size={36} bell={isHq(info.peer) || gone ? undefined : info.bell} href={isHq(info.peer) ? undefined : `/people/${info.peer.id}`} /> : undefined}
          right={
            <>
              <TopBarButton icon="search" label="搜尋這裡的訊息" tone="text" onPress={() => setFind(NO_FIND)} />
              {sec ? null : <TopBarButton icon="ellipsis-vertical" label="更多" tone="text" onPress={() => void more()} />}
            </>
          }
        />
      )}
      {!room.items.length && !lines.length ? (
        <View style={{ flex: 1, justifyContent: "center", padding: sp(20) }}>
          {room.fail && !info ? (
            <View style={{ borderRadius: 20, backgroundColor: c.surface, padding: sp(16) }}>
              <ErrorView fail={room.fail} onRetry={() => void syncRoom(store)} />
            </View>
          ) : info && !room.old ? (
            <View style={{ alignSelf: "center", borderRadius: 20, backgroundColor: c.surface, padding: sp(8) }}>
              <EmptyState compact icon="chatbubbles-outline" title={gone ? "這裡沒有訊息" : isHq(info.peer) ? `有任何問題，都可以在這裡問${info.peer.id === HQ_ID ? "秘書" : "中心"}` : `和${peerName}說聲哈囉吧`} />
            </View>
          ) : (
            <Loading />
          )}
        </View>
      ) : (
        <View style={{ flex: 1, minHeight: 0 }}>
          <Scroller ref={box} turn={room.turn} start={room.newFrom && !target ? "new" : null} onTop={() => void olderRoom(store)} onAway={setAway} label={`和${peerName}的對話`} over={shot === undefined ? null : <ShotLayer ends={span ? [keys[span[0]]!, keys[span[1]]!] : null} onTap={(k) => setShot(tapped(keys, shot, k))} />}>
            {lines.map((l) =>
              l.t === "day" ? (
                <View key={l.key} {...({ dataSet: { k: l.key } } as object)}>
                  <DayPill text={l.text} colors={colors} />
                </View>
              ) : l.t === "new" ? (
                <NewLine key="new" colors={colors} />
              ) : (
                <Bubble key={l.key} k={l.key} m={l.m} first={l.first} out={l.out} read={l.m.mine && l.m.seq > 0 && l.m.seq <= read} peer={info?.peer ?? NOBODY} colors={colors} acts={acts} q={q && countWord(l.m.body, q) ? q : ""} now={l.m.seq === hit ? nth : -1} pick={shot !== undefined ? "bare" : picked ? (picked.includes(l.m.seq) ? "yes" : "no") : "off"} flash={flash === l.m.seq && flash > 0} />
              ),
            )}
          </Scroller>
          {away && shot === undefined ? (
            <Press label="到最新的訊息" onPress={() => box.current?.toEnd()} style={{ position: "absolute", right: 12, bottom: 12, minHeight: 44, maxWidth: "80%", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 22, paddingHorizontal: 12, backgroundColor: c.surface, boxShadow: shadow.float }}>
              {last && !last.mine && last.seq > (info?.read ?? 0) - 1 && room.newFrom && last.seq >= room.newFrom ? (
                <Text variant="caption" lines={1} style={{ flexShrink: 1 }}>
                  {last.recalled ? "最新訊息" : chatPreview(last)}
                </Text>
              ) : null}
              <Icon name="chevron-down" size={24} color={c.text} />
            </Press>
          ) : null}
        </View>
      )}
      {shot !== undefined ? (
        <Shot part="bottom" {...shots} />
      ) : picked ? (
        <ShareBar msgs={room.items.filter((m) => picked.includes(m.seq))} onClose={() => setPicked(null)} onInside={() => setSend(picked)} />
      ) : find ? (
        <FindBar conv={conv} sec={sec} find={find} onFind={setFind} onJump={(seq) => void jump(seq, false)} part="bottom" />
      ) : gone ? (
        <Sealed />
      ) : info ? (
        <>
          <Composer ref={input} room={room.key} colors={colors} reply={reply} onDropReply={() => setReply(null)} onSend={text} plusOn={plus} onPlus={() => setPlus((x) => !x)} />
          {plus ? <Plus to={sink} onClose={() => setPlus(false)} onSent={() => box.current?.toEnd()} /> : null}
        </>
      ) : null}
      {menu ? <MsgMenu at={menu.at} picks={menu.picks} onClose={() => setMenu(null)} /> : null}
      {send ? (
        <Forward
          from={{ id: conv, seqs: send }}
          as={sec || undefined}
          onClose={(done) => {
            setSend(null);
            if (done) setPicked(null);
          }}
        />
      ) : null}
      {big !== null && pics.length ? (
        <Lightbox
          items={pics.map((m) => (m.kind === "image" ? { url: m.file!.url ?? m.file!.thumb!, w: 220 } : { url: m.file!.thumb ?? "/icon-512.png", video: m.file!.url, caption: m.kind === "video" ? undefined : m.file!.name, w: 220 }))}
          start={Math.max(0, pics.findIndex((m) => m.seq === big))}
          onClose={() => setBig(null)}
          menu={(_, i) => [{ key: "send", label: "分享給別人", icon: "arrow-redo-outline", act: () => (setBig(null), setSend([pics[i]!.seq])) }]}
          actions={(_, i) => <TopBarButton icon="arrow-redo-outline" label="分享給別人" tone="white" onPress={() => (setBig(null), setSend([pics[i]!.seq]))} />}
        />
      ) : null}
    </View>
  );
}
