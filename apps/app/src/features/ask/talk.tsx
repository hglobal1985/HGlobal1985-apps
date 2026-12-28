/**
 * 問答的內容：我這次聊的那一串、可以接著問什麼、大家問過的。
 * 課程頁用的；問人的是聊天視窗（room-page.tsx）。
 */
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useApi, useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Icon, Press, Section, Text } from "@kit/ui";
import { type AskBoard, type AskRow, sameAsk } from "@shared/asks.ts";
import { whenText } from "@shared/time.ts";
import { Answer, Question, Waiting } from "./answer.tsx";
import { underBox } from "./box.tsx";
import { type AskAt, askPath, boardPath, sendAsk, talkOf, typeAsk, useDesk } from "./store.ts";

/**
 * 建議的問題：按了放進輸入框，再按「送出」才真的問（一天只能問幾題，不要一碰就用掉）。
 * 沒問過的一直都在（杜杜龍 2026-12-28）：放進輸入框的那一題亮著，今天問完了也看得到（灰色，按了說原因）。
 * 大家最常問的排前面；已經有人問過、不扣次數的寫「免扣次數」，次數用完了也可以按。
 * line＝聊起來以後排成一列左右滑，不擋住對話。
 */
export function Hints({ at, list, board, line }: { at: AskAt; list: readonly string[]; board: AskBoard; line?: boolean }) {
  const { c, sp, sz } = useTheme();
  const path = askPath(at);
  const { text } = useDesk(path);
  const items = list.map((x) => {
    const on = text === x;
    const free = has(board.free, x);
    const tag = [has(board.hot, x) ? "大家最常問" : "", free ? "免扣次數" : ""].filter(Boolean).join("・");
    const why = !board.open ? underBox(board) : board.soft && !free ? board.soft : "";
    return (
      <Press
        key={x}
        label={`${why ? `${x}（${why}）` : `放進輸入框：${x}`}${tag ? `，${tag}` : ""}`}
        aria-pressed={on}
        onPress={() => (why ? flashText(why, "plain") : typeAsk(path, x))}
        style={{ minHeight: sz(44), maxWidth: line ? undefined : "100%", justifyContent: "center", paddingHorizontal: sp(15), paddingVertical: sp(tag ? 5 : 8), borderRadius: 22, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: c.surface }}
      >
        <Text variant="callout" bold tone={why ? "muted" : on ? "accent" : undefined} lines={line ? 1 : undefined}>
          {x}
        </Text>
        {tag ? (
          <Text variant="caption" tone={why ? "muted" : "accent"} lines={1}>
            {tag}
          </Text>
        ) : null}
      </Press>
    );
  });
  if (!line) return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>{items}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: sp(8), paddingHorizontal: 10 }}>
      {items}
    </ScrollView>
  );
}
const has = (list: readonly string[] | undefined, q: string): boolean => (list ?? []).some((x) => sameAsk(x) === sameAsk(q));
/** 正在回答的自己那一題，十五秒看一次有沒有好（斷線、從別頁回來時用）。 */
export function useBoard(at: AskAt) {
  const path = boardPath(at);
  const got = useApi<AskBoard>(path, { fresh: 30 });
  const busy = got.data?.items.some((x) => x.mine && x.state === "work") ?? false;
  useApi<AskBoard>(busy ? path : null, { poll: 15 });
  return got;
}
/** 我這次聊的那一串，最新的在上面（課程頁，輸入框在最上面）。 */
export function Talk({ at, board, here }: { at: AskAt; board: AskBoard; here?: string }) {
  const { sp } = useTheme();
  const { going, last } = useDesk(askPath(at));
  const turns = talkOf(board.items, last);
  const again = (row: AskRow) => (board.open && !going ? () => void sendAsk(at, row.question, row.follows, row.id) : undefined);
  const list = turns.map((row) => (
    <View key={row.id} style={{ gap: sp(12) }}>
      <Question text={row.question} />
      {row.state === "work" ? <Waiting at={at} face={board.face} reads={board.reads} since={Date.parse(row.at)} /> : <Answer at={at} row={row} board={board} face={board.face} here={here} onAgain={again(row)} />}
    </View>
  ));
  if (going)
    list.push(
      <View key="going" style={{ gap: sp(12) }}>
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
      <Hints at={at} list={[end.more]} board={board} />
    </View>
  ) : null;
  if (!list.length) return null;
  return <View style={{ gap: sp(14) }}>{[list.at(-1), next, ...list.slice(0, -1).reverse()]}</View>;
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
          <Answer bare at={at} row={row} board={board} face={board.face} here={here} onAgain={row.mine && row.state === "failed" && board.open ? () => void sendAsk(at, row.question, row.follows, row.id) : undefined} />
        </View>
      ) : null}
    </View>
  );
}
/** 大家最常問的、還沒問過的建議問題；剛送出去的那一題馬上拿掉，不等伺服器。關著的、AI 還沒有內容的不放。 */
export const startsOf = (board: AskBoard, going: { question: string } | null): string[] => {
  if (board.off || !board.reads) return [];
  const asked = new Set([...board.items.filter((x) => x.mine && x.state !== "failed").map((x) => x.question), going?.question ?? ""].map(sameAsk));
  return [...(board.hot ?? []), ...(board.starts ?? [])].filter((x) => !asked.has(sameAsk(x)));
};
