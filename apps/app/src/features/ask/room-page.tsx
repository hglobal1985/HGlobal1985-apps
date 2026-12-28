/**
 * 和「AI 某某」聊（/chat/ai/人物編號）：長相和主選單的聊天室一模一樣（杜杜龍 2026-12-27）。
 *  ・從聊天清單進來：只有自己問過的，別人問的看不到。
 *  ・從找課、個人頁按「問 AI」進來（?all=1）：大家問過的都在，才不會重複問。
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useMore } from "@kit/data";
import { go } from "@kit/layers";
import { loginSay, useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { shadow } from "@kit/theme/tokens.ts";
import { askLogin, copyText, EmptyState, ErrorView, flashText, Icon, lazyPart, Loading, LoginPrompt, Press, Screen, Text, TopBar, usePageTitle, type Anchor, shareIcon, shareLink } from "@kit/ui";
import { ROOT_LINE } from "@shared/routes.ts";
import { ASK_MAX, type AskBoard, type AskRow, askRoom } from "@shared/asks.ts";
import { useAway } from "@/shell/again.ts";
import { Backdrop } from "../chat/backdrop.tsx";
import { DayPill } from "../chat/bubble.tsx";
import { Composer } from "../chat/composer.tsx";
import { dayText } from "../chat/core.ts";
import { homeChanged } from "../chat/home-store.ts";
import { useChatColors } from "../chat/look.ts";
import type { MenuPick } from "../chat/msg-menu.tsx";
import { Scroller } from "../chat/scroll";
import type { ScrollerHandle } from "../chat/scroll-types.ts";
import { AiFace } from "./ai-face.tsx";
import { underBox } from "./box.tsx";
import { AskNotice } from "./notice.tsx";
import { StopReading } from "./stop-reading.tsx";
import { AnswerRow, QuestionRow, WaitRow } from "./said.tsx";
import { type AskAt, askPath, boardPath, dropAsk, followOf, sendAsk, typeAsk, useDesk } from "./store.ts";
import { Hints, startsOf, useBoard } from "./talk.tsx";

const MsgMenu = lazyPart(() => import("../chat/msg-menu"));

export default function AskRoomPage() {
  const q = useLocalSearchParams<{ id: string; all?: string }>();
  const { state, viewAs } = useSession();
  useAway("chat", true);
  const all = !!q.all;
  // 只有自己的那一份：和一般的聊天一樣，要登入、只有本人看得到。
  if (!all && state !== "member")
    return (
      <Screen title="問 AI" up="/chat">
        {state === "unknown" ? <Loading /> : <LoginPrompt title="登入後就能看到你問過的" />}
      </Screen>
    );
  if (!all && viewAs)
    return (
      <Screen title="問 AI" up="/chat">
        <EmptyState icon="lock-closed-outline" title="聊天內容只有本人看得到" body="用別人的身分看畫面時，不會顯示他的聊天。" />
      </Screen>
    );
  return <AskRoom key={`${q.id}${all}`} id={q.id} all={all} />;
}

function AskRoom({ id, all }: { id: string; all: boolean }) {
  const { c, sp } = useTheme();
  const colors = useChatColors();
  const { state } = useSession();
  const box = useRef<ScrollerHandle>(null);
  const [away, setAway] = useState(false);
  const [deep, setDeep] = useState(false);
  const [menu, setMenu] = useState<{ at: Anchor; picks: MenuPick[] } | null>(null);
  const key = useMemo<AskAt>(() => ({ kind: "person", id, name: "", mine: !all }), [id, all]);
  const { data: board, fail, reload } = useBoard(key);
  const name = board?.face?.name ?? "";
  const at = useMemo<AskAt>(() => ({ ...key, name }), [key, name]);
  const path = askPath(at);
  const { going, last, text } = useDesk(path);
  const rest = useMore<AskRow, AskBoard>(deep && board?.next ? `${boardPath(at)}${all ? "?" : "&"}after=${encodeURIComponent(board.next)}` : null);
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
    if (board) void sendAsk(at, t.trim(), followOf(board.items, last));
  };
  const open = (row: AskRow, body: string) => (spot: Anchor) =>
    setMenu({
      at: spot,
      picks: [
        { key: "share", label: "轉分享", icon: shareIcon(), why: body ? undefined : "這裡沒有可以分享的內容", act: () => void shareLink({ title: row.question, url: askRoom(id, true), text: body }) },
        { key: "copy", label: "複製", icon: "copy-outline", why: body ? undefined : "這裡沒有可以複製的字", act: () => void copyText(body) },
        { key: "drop", label: "刪除", icon: "trash-outline", why: row.drop ? undefined : "只能刪除自己問的", act: () => void dropAsk(path, row) },
      ],
    });
  const older = () => {
    if (rest.more) rest.more();
    else if (board?.next && !deep) setDeep(true);
  };
  const guest = state === "guest" && !!board && !board.open && !board.barred;
  const end = items.at(-1);
  // 「也可以接著問」排最前面，後面是還沒問過的建議問題，一直都在。
  const next = board?.open && !going && last && last === end?.id && end.state === "done" ? end.more : "";
  const starts = board ? startsOf(board, going) : [];
  const hints = next ? [next, ...starts.filter((x) => x !== next)] : starts;
  // 還沒開始聊，整塊排開；聊起來、或自己在打字，排成一列左右滑。
  const line = !!items.length || !!going || (!!text && !hints.includes(text));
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
      <TopBar
        title={title}
        subtitle={ROOT_LINE}
        up={all ? "/find" : "/chat"}
        leading={
          board?.face ? (
            <Press label={`看${name}的個人頁`} href={`/people/${board.face.id ?? id}`}>
              <AiFace face={board.face} size={36} />
            </Press>
          ) : undefined
        }
        right={all ? undefined : <AllKey onPress={() => go(askRoom(id, true))} />}
      />
      {board?.notice ? <AskNotice text={board.notice} /> : null}
      {!board || (!items.length && !going) ? (
        <View style={{ flex: 1, justifyContent: "center", padding: sp(20) }}>
          {board ? (
            <View style={{ alignSelf: "center", borderRadius: 20, backgroundColor: c.surface, padding: sp(8) }}>
              <EmptyState compact icon="chatbubbles-outline" title={!all ? "你還沒有問過他" : board.open ? "還沒有人問過，你可以當第一個" : "還沒有人問過"} />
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
          <Scroller ref={box} turn={1} start={null} onTop={older} onAway={setAway} label={`和 ${title} 的問答`}>
            {items.map((row) => (
              <View key={row.id} {...({ dataSet: { k: row.id } } as object)}>
                {pill(row.at)}
                <QuestionRow text={row.question} who={row.who} mine={row.mine} at={row.at} colors={colors} onMenu={open(row, row.question)} />
                {row.state === "work" ? (
                  <WaitRow at={at} face={board.face} colors={colors} reads={board.reads} since={Date.parse(row.at)} />
                ) : (
                  <AnswerRow at={at} row={row} board={board} face={board.face} colors={colors} onMenu={open(row, row.answer && `${row.question}\n\n${row.answer}\n\n（AI 整理的，不是本人回覆）`)} onAgain={row.mine && board.open && !going ? () => void sendAsk(at, row.question, row.follows, row.id) : undefined} />
                )}
              </View>
            ))}
            {going ? (
              <View key="going" {...({ dataSet: { k: "going" } } as object)}>
                {pill(new Date(going.since).toISOString())}
                <QuestionRow text={going.question} mine at={new Date(going.since).toISOString()} colors={colors} />
                <WaitRow at={at} face={board.face} colors={colors} reads={board.reads} since={going.since} />
              </View>
            ) : null}
          </Scroller>
          <StopReading />
          {away ? (
            <Press label="到最新的訊息" onPress={() => box.current?.toEnd()} style={{ position: "absolute", right: 12, bottom: 12, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: c.surface, boxShadow: shadow.float }}>
              <Icon name="chevron-down" size={24} color={c.text} />
            </Press>
          ) : null}
        </View>
      )}
      {hints.length ? (
        <View style={{ paddingHorizontal: line ? 0 : 10, paddingVertical: 8 }}>
          <Hints at={at} list={hints} line={line} board={board!} />
        </View>
      ) : null}
      {board ? (
        <Composer
          room={`ask:${id}`}
          colors={colors}
          reply={null}
          onDropReply={() => undefined}
          onSend={send}
          plusOn={false}
          onPlus={() => flashText("問 AI 只能打字，不能傳照片、影片、檔案", "plain")}
          ask={{
            text, max: ASK_MAX, change: (t) => typeAsk(path, t), off: !board.open || !!going,
            hint: going ? "AI 正在回答上一題…" : "輸入想問的問題",
            note: underBox(board) || (all ? "問題和回答大家都看得到" : ""),
            press: guest ? () => askLogin(loginSay(board.why) || "登入以後就可以問", "每天都可以問 AI，回答會附上原本是哪一段說的。") : undefined,
          }}
        />
      ) : null}
      {menu ? <MsgMenu at={menu.at} picks={menu.picks} onClose={() => setMenu(null)} /> : null}
    </View>
  );
}
/** 工具列右邊：泡泡圖示下面寫「大家問過的」。窄窄的一格，姓名和第二行才放得下正常大小（杜杜龍 2026-12-28）。 */
function AllKey({ onPress }: { onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <Press label="看大家問過的" onPress={onPress} style={{ minWidth: sz(48), minHeight: sz(48), alignItems: "center", justifyContent: "center" }}>
      <Icon name="ph-chats-circle-fill" size={24} color={c.text} />
      <Text fixed style={{ color: c.text, fontSize: 10.5, lineHeight: 14 }}>
        大家問過的
      </Text>
    </Press>
  );
}
