/**
 * 和「AI 某某」聊（/chat/ai/人物編號）：長相和主選單的聊天室一模一樣（杜杜龍 2026-12-27）。
 * 從聊天、找課、個人頁進來都是這同一個畫面，只有自己問過的，別人問的看不到（杜杜龍 2026-12-28）。
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { useLayer } from "@kit/layers";
import { loginSay, useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { shadow } from "@kit/theme/tokens.ts";
import { askLogin, copyText, EmptyState, ErrorView, flashText, Icon, lazyPart, Loading, Press, Screen, TopBar, usePageTitle, type Anchor, shareIcon, shareLink } from "@kit/ui";
import { ROOT_LINE } from "@shared/routes.ts";
import { ASK_MAX, SOON, type AskBoard, type AskRow, askRoom } from "@shared/asks.ts";
import { useAway } from "@/shell/again.ts";
import { Backdrop } from "../chat/backdrop.tsx";
import { DayPill } from "../chat/bubble.tsx";
import { Composer } from "../chat/composer.tsx";
import { dayText } from "../chat/core.ts";
import { homeChanged } from "../chat/home-store.ts";
import { useChatColors } from "../chat/look.ts";
import { type MenuPick, shotPick } from "../chat/menu-pick.ts";
import { type Shot as Range, spanOf, tapped } from "../chat/shot-core.ts";
import { ShotLayer } from "../chat/shot-layer";
import { Scroller } from "../chat/scroll";
import type { ScrollerHandle } from "../chat/scroll-types.ts";
import { AiFace } from "./ai-face.tsx";
import { underBox } from "./box.tsx";
import { AskNotice } from "./notice.tsx";
import { StopReading } from "./stop-reading.tsx";
import { AnswerRow, QuestionRow, shotKey, WaitRow } from "./said.tsx";
import { type AskAt, askPath, boardPath, dropAsk, followOf, sendAsk, typeAsk, useDesk } from "./store.ts";
import { leftOf } from "./gacha/core.ts";
import { wakeShake } from "./gacha/motion";
import type { GachaView } from "./gacha/index.tsx";
import { GachaKey } from "./gacha/key.tsx";
import { Hints, startsOf, useBoard } from "./talk.tsx";

const MsgMenu = lazyPart(() => import("../chat/msg-menu"));
const Shot = lazyPart(() => import("../chat/shot"));
/** 扭蛋要的程式比較多：進了聊天室、手機有空才先下載。 */
const Gacha = lazyPart(() => import("./gacha/index.tsx"), <Loading />);

export default function AskRoomPage() {
  const q = useLocalSearchParams<{ id: string }>();
  const { viewAs } = useSession();
  useAway("chat", true);
  // 只有自己的那一份：和一般的聊天一樣，只有本人看得到。還沒登入的看得到同一個畫面，要問的時候才請他登入。
  if (viewAs)
    return (
      <Screen title="問 AI" up="/chat">
        <EmptyState icon="lock-closed-outline" title="聊天內容只有本人看得到" body="用別人的身分看畫面時，不會顯示他的聊天。" />
      </Screen>
    );
  return <AskRoom key={q.id} id={q.id} />;
}

function AskRoom({ id }: { id: string }) {
  const { c, sp, big } = useTheme();
  const colors = useChatColors();
  const { state } = useSession();
  const box = useRef<ScrollerHandle>(null);
  const [away, setAway] = useState(false);
  const [deep, setDeep] = useState(false);
  const [menu, setMenu] = useState<{ at: Anchor; picks: MenuPick[] } | null>(null);
  /** 正在選截圖範圍；undefined＝沒有在截圖。 */
  const [shot, setShot] = useState<Range | undefined>(undefined);
  /** 扭蛋打開了：draw＝搖一搖，list＝全部題目；null＝在聊天。按返回先回扭蛋、再回聊天。 */
  const [play, setPlay] = useState<GachaView | null>(null);
  /** 一進來就是扭蛋（從來沒問過，杜杜龍 2027-01-01）：undefined＝還沒看到他問過沒有。這時候按返回直接離開，不用多按一次。 */
  const [first, setFirst] = useState<boolean>();
  useLayer(play !== null && !first, () => setPlay(null));
  useLayer(play === "list", () => setPlay("draw"));
  useEffect(() => {
    const wait = setTimeout(() => void Gacha.load(), 1500);
    return () => clearTimeout(wait);
  }, []);
  const key = useMemo<AskAt>(() => ({ kind: "person", id, name: "", mine: true }), [id]);
  const { data: board, fail, reload } = useBoard(key);
  const name = board?.face?.name ?? "";
  const at = useMemo<AskAt>(() => ({ ...key, name }), [key, name]);
  const path = askPath(at);
  const { going, last, text } = useDesk(path);
  const rest = useMore<AskRow, AskBoard>(deep && board?.next ? `${boardPath(at)}&after=${encodeURIComponent(board.next)}` : null);
  const title = name ? `AI ${name}` : "問 AI";
  usePageTitle(title);

  const items = useMemo(() => {
    const seen = new Map([...(board?.items ?? []), ...rest.items].map((x) => [x.id, x]));
    return [...seen.values()].filter((x) => !going || x.state !== "work").sort((a, b) => (a.at < b.at ? -1 : 1));
  }, [board?.items, rest.items, going]);
  // 問了新的、刪掉一題：聊天清單上那一列也跟著換。
  const newest = board?.items.find((x) => x.mine && x.state !== "work")?.id;
  const was = useRef(newest);
  useEffect(() => {
    if (board && was.current !== newest) homeChanged();
    was.current = newest;
  }, [board, newest]);
  const since = going?.since;
  useEffect(() => {
    if (since) box.current?.toEnd();
  }, [since]);

  const send = (t: string) => {
    if (!board) return;
    setPlay(null);
    setFirst(false);
    void sendAsk(at, t.trim(), followOf(board.items, last));
  };
  const open = (row: AskRow, body: string, part: "q" | "a") => (spot: Anchor) =>
    setMenu({
      at: spot,
      picks: [
        { key: "share", label: "轉分享", icon: shareIcon("thin"), why: body ? undefined : "這裡沒有可以分享的內容", act: () => void shareLink({ title: row.question, url: askRoom(id), text: body }) },
        { key: "copy", label: "複製", icon: "hg-copy", why: body ? undefined : "這裡沒有可以複製的字", act: () => void copyText(body) },
        { key: "drop", label: "刪除", icon: "hg-trash", why: row.drop ? undefined : "只能刪除自己問的", act: () => void dropAsk(path, row) },
        shotPick(() => setShot({ a: shotKey(row.id, part), b: shotKey(row.id, part) })),
      ],
    });
  const keys = [...items.map((x) => x.id), ...(going ? ["going"] : [])].flatMap((x) => [shotKey(x, "q"), shotKey(x, "a")]);
  const span = spanOf(keys, shot ?? null);
  const shots = { keys, shot: shot ?? null, onShot: setShot, onClose: () => setShot(undefined), head: { face: <AiFace face={board?.face ?? null} size={40} />, title } };
  const older = () => {
    if (rest.more) rest.more();
    else if (board?.next && !deep) setDeep(true);
  };
  const guest = state === "guest" && !!board && !board.open && !board.barred;
  const end = items.at(-1);
  // 還沒開始聊：先放幾題當例子。聊起來以後只留「也可以接著問」那一題，其他全部在扭蛋裡（杜杜龍 2026-12-29：左右滑很不方便）。
  const next = board?.open && !going && last && last === end?.id && end.state === "done" ? end.more : "";
  const starts = board && !items.length && !going ? startsOf(board, going).slice(0, big ? 2 : 5) : [];
  // 自己在打字的時候收起來，不要擋住。
  const hints = (next ? [next] : starts).filter((_, __, all) => !text || all.includes(text));
  const bag = useMemo(() => (board ? leftOf(board, going) : { groups: [], list: [] }), [board, going]);
  if (board && first === undefined) {
    const fresh = !board.items.length && !going && !text && bag.list.length > 0;
    setFirst(fresh);
    if (fresh) setPlay("draw");
  }
  const flip = () => {
    setFirst(false);
    if (play) return setPlay(null);
    if (!bag.list.length) return flashText(board?.reads ? "題目都問過了，他有新的分享就會有新的題目" : SOON, "plain");
    wakeShake();
    setPlay("draw");
  };
  let day = "";
  const pill = (when: string) => {
    const d = dayText(when);
    if (d === day) return null;
    day = d;
    return <DayPill text={d} colors={colors} />;
  };
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: colors.back }}>
      <Backdrop />
      {shot !== undefined ? <Shot part="top" {...shots} /> : <TopBar
        title={title}
        subtitle={ROOT_LINE}
        up="/chat"
        litSound={play === "draw"}
        leading={
          board?.face ? (
            <Press label={`看${name}的個人頁`} href={`/people/${board.face.id ?? id}`}>
              <AiFace face={board.face} size={36} />
            </Press>
          ) : undefined
        }
      />}
      {board?.notice && shot === undefined && (!play || first) ? <AskNotice text={board.notice} /> : null}
      {board && play ? (
        <Gacha path={path} board={board} bag={bag} view={play} onView={setPlay} />
      ) : !board || (!items.length && !going) ? (
        <View style={{ flex: 1, justifyContent: "center", padding: sp(20) }}>
          {board ? (
            <View style={{ alignSelf: "center", borderRadius: 20, backgroundColor: c.surface, padding: sp(8) }}>
              <EmptyState compact icon="chatbubbles-outline" title="你還沒有問過他" />
            </View>
          ) : fail ? (
            <View style={{ borderRadius: 20, backgroundColor: c.surface, padding: sp(16) }}>
              <ErrorView fail={fail} onRetry={reload} />
            </View>
          ) : (
            <Loading />
          )}
        </View>
      ) : (
        <View style={{ flex: 1, minHeight: 0 }}>
          <Scroller ref={box} turn={1} start={null} onTop={older} onAway={setAway} label={`和 ${title} 的問答`} over={shot === undefined ? null : <ShotLayer ends={span ? [keys[span[0]]!, keys[span[1]]!] : null} onTap={(k) => setShot(tapped(keys, shot, k))} />}>
            {items.map((row) => (
              <View key={row.id} {...({ dataSet: { k: row.id } } as object)}>
                {pill(row.at)}
                <QuestionRow id={row.id} text={row.question} who={row.who} mine={row.mine} at={row.at} colors={colors} onMenu={open(row, row.question, "q")} />
                {row.state === "work" ? (
                  <WaitRow id={row.id} at={at} face={board.face} colors={colors} reads={board.reads} since={Date.parse(row.at)} />
                ) : (
                  <AnswerRow at={at} row={row} board={board} face={board.face} colors={colors} onMenu={open(row, row.answer && `${row.question}\n\n${row.answer}\n\n（AI 整理的，不是本人回覆）`, "a")} bare={shot !== undefined} onAgain={row.mine && board.open && !going ? () => void sendAsk(at, row.question, row.follows, row.id) : undefined} />
                )}
              </View>
            ))}
            {going ? (
              <View key="going" {...({ dataSet: { k: "going" } } as object)}>
                {pill(new Date(going.since).toISOString())}
                <QuestionRow id="going" text={going.question} mine at={new Date(going.since).toISOString()} colors={colors} />
                <WaitRow id="going" at={at} face={board.face} colors={colors} reads={board.reads} since={going.since} />
              </View>
            ) : null}
          </Scroller>
          <StopReading />
          {away && shot === undefined ? (
            <Press label="到最新的訊息" onPress={() => box.current?.toEnd()} style={{ position: "absolute", right: 12, bottom: 12, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: c.surface, boxShadow: shadow.float }}>
              <Icon name="chevron-down" size={24} color={c.text} />
            </Press>
          ) : null}
        </View>
      )}
      {shot !== undefined ? <Shot part="bottom" {...shots} /> : null}
      {hints.length && shot === undefined && !play ? (
        <View style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
          <Hints at={at} list={hints} board={board!} />
        </View>
      ) : null}
      {board && shot === undefined ? (
        <Composer
          room={`ask:${id}`}
          colors={colors}
          reply={null}
          onDropReply={() => undefined}
          onSend={send}
          ask={{
            left: <GachaKey count={bag.list.length} on={play !== null} colors={colors} onPress={flip} />,
            text, max: ASK_MAX, change: (t) => typeAsk(path, t), off: !board.open || !!going,
            rows: play ? 2 : undefined,
            // 扭蛋打開時不寫提示：字放得很大時，這一句自己就會佔掉半個畫面。
            hint: going ? "AI 正在回答上一題…" : play ? (big ? "" : "抽到的題目放這裡") : "輸入想問的問題",
            note: underBox(board),
            press: guest ? () => askLogin(loginSay(board.why) || "登入以後就可以問", "每天都可以問 AI，回答會附上原本是哪一段說的。") : undefined,
          }}
        />
      ) : null}
      {menu ? <MsgMenu at={menu.at} picks={menu.picks} onClose={() => setMenu(null)} /> : null}
    </View>
  );
}
