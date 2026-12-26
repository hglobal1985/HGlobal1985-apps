/**
 * 問答的內容：我這次聊的那一串、可以接著問什麼、大家問過的。
 * order="down"＝舊的在上面（面板，輸入框在最下面）；"up"＝最新的在上面（課程頁，輸入框在最上面）。
 */
import { type Ref, useImperativeHandle, useRef, useState } from "react";
import { type LayoutChangeEvent, View } from "react-native";
import { useApi, useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, Icon, Press, Section, Text } from "@kit/ui";
import { ASK_STARTS, type AskBoard, type AskRow } from "@shared/asks.ts";
import { whenText } from "@shared/time.ts";
import { Answer, Question, Waiting } from "./answer.tsx";
import { type AskAt, askPath, sendAsk, talkOf, typeAsk, useDesk } from "./store.ts";

/** 建議的問題：按了放進輸入框，再按「送出」才真的問（一天只能問幾題，不要一碰就用掉）。 */
export function Hints({ at, list, onPick }: { at: AskAt; list: readonly string[]; onPick?: () => void }) {
  const { c, sp, sz } = useTheme();
  const path = askPath(at);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
      {list.map((x) => (
        <Press
          key={x}
          label={`放進輸入框：${x}`}
          onPress={() => {
            typeAsk(path, x);
            onPick?.();
          }}
          style={{ minHeight: sz(44), maxWidth: "100%", justifyContent: "center", paddingHorizontal: sp(15), paddingVertical: sp(8), borderRadius: 22, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}
        >
          <Text variant="callout" bold>
            {x}
          </Text>
        </Press>
      ))}
    </View>
  );
}
/** 正在回答的自己那一題，十五秒看一次有沒有好（斷線、從別頁回來時用）。 */
export function useBoard(at: AskAt) {
  const path = askPath(at);
  const got = useApi<AskBoard>(path, { fresh: 30 });
  const busy = got.data?.items.some((x) => x.mine && x.state === "work") ?? false;
  useApi<AskBoard>(busy ? path : null, { poll: 15 });
  return got;
}
export type TalkRef = { /** 最新那一題在內容的哪個高度。 */ top: () => number };
type TalkProps = { at: AskAt; board: AskBoard; order: "down" | "up"; here?: string; ref?: Ref<TalkRef> };
export function Talk({ at, board, order, here, ref }: TalkProps) {
  const { sp } = useTheme();
  const { going, last } = useDesk(askPath(at));
  const y = useRef(0);
  useImperativeHandle(ref, () => ({ top: () => y.current }), []);
  const mark = (e: LayoutChangeEvent) => void (y.current = e.nativeEvent.layout.y);
  const turns = talkOf(board.items, last);
  const again = (row: AskRow) => (board.open && !going ? () => void sendAsk(at, row.question, row.follows, row.id) : undefined);
  const list = turns.map((row, i) => (
    <View key={row.id} onLayout={!going && i === turns.length - 1 ? mark : undefined} style={{ gap: sp(12) }}>
      <Question text={row.question} />
      {row.state === "work" ? <Waiting at={at} face={board.face} reads={board.reads} since={Date.parse(row.at)} /> : <Answer at={at} row={row} face={board.face} here={here} onAgain={again(row)} />}
    </View>
  ));
  if (going)
    list.push(
      <View key="going" onLayout={mark} style={{ gap: sp(12) }}>
        <Question text={going.question} />
        <Waiting at={at} face={board.face} reads={board.reads} since={going.since} />
      </View>,
    );
  const end = turns.at(-1);
  const next = board.open && !going && end?.state === "done" && end.more ? (
    <View key="next" style={{ gap: sp(8) }}>
      <Text variant="callout" tone="muted">
        也可以接著問
      </Text>
      <Hints at={at} list={[end.more]} />
    </View>
  ) : null;
  if (!list.length) return null;
  return <View style={{ gap: sp(14) }}>{order === "down" ? [...list, next] : [list.at(-1), next, ...list.slice(0, -1).reverse()]}</View>;
}

/** 大家問過的：點一題就在原地展開回答。 */
export function Asked({ at, board, here, title = "大家問過的" }: { at: AskAt; board: AskBoard; here?: string; title?: string }) {
  const { sp } = useTheme();
  const { last } = useDesk(askPath(at));
  const [open, setOpen] = useState<string | null>(null);
  const [deep, setDeep] = useState(false);
  const rest = useMore<AskRow>(deep && board.next ? `${askPath(at)}?after=${encodeURIComponent(board.next)}` : null);
  const talk = new Set(talkOf(board.items, last).map((x) => x.id));
  // 正在聊的那一串已經在上面了，不用再列一次。
  const items = [...board.items, ...rest.items].filter((x) => !talk.has(x.id) && x.state !== "work");
  if (!items.length) return null;
  const more = rest.more ?? (board.next && !deep ? () => setDeep(true) : null);
  return (
    <Section title={title} icon="ph-chats-circle-fill">
      <Card gap={0}>
        {items.map((row, i) => (
          <AskedRow key={row.id} at={at} row={row} board={board} here={here} first={!i} open={open === row.id} onOpen={() => setOpen(open === row.id ? null : row.id)} />
        ))}
      </Card>
      {more ? (
        <View style={{ marginTop: sp(10) }}>
          <Button variant="secondary" label="看更早的" loading={rest.loadingMore || (deep && rest.loading)} onPress={more} />
        </View>
      ) : null}
    </Section>
  );
}
function AskedRow({ at, row, board, here, first, open, onOpen }: { at: AskAt; row: AskRow; board: AskBoard; here?: string; first: boolean; open: boolean; onOpen: () => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderColor: c.border }}>
      <Press label={`${open ? "收起" : "看回答"}：${row.question}`} aria-expanded={open} squeeze="row" onPress={onOpen} style={{ minHeight: sz(56), flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text bold lines={open ? undefined : 2}>
            {row.question}
          </Text>
          <Text variant="caption" tone={row.state === "failed" ? "danger" : "muted"}>
            {[row.state === "failed" ? "沒有回答成功" : "", row.mine ? "你問的" : `${row.who.name}問的`, whenText(row.at)].filter(Boolean).join("・")}
          </Text>
        </View>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
      </Press>
      {open ? (
        <View style={{ paddingBottom: sp(14) }}>
          <Answer bare at={at} row={row} face={board.face} here={here} onAgain={row.mine && row.state === "failed" && board.open ? () => void sendAsk(at, row.question, row.follows, row.id) : undefined} />
        </View>
      ) : null}
    </View>
  );
}
/** 還沒有人問過時的建議，換成講得通的字。 */
export const startsOf = (at: AskAt): readonly string[] => ASK_STARTS[at.kind];
