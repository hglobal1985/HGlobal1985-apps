/** 問上台的人的面板：上面是問答，最下面固定一條輸入框。關掉再打開，問到一半的、正在回答的都還在。 */
import { useEffect, useRef } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, ErrorView, SkeletonRows, Text } from "@kit/ui";
import { AskBox, leftText } from "./box.tsx";
import { type AskAt, askPath, followOf, sendAsk, useDesk } from "./store.ts";
import { Asked, Hints, startsOf, Talk, type TalkRef, useBoard } from "./talk.tsx";

export default function AskSheet({ at, onClose }: { at: AskAt; onClose: () => void }) {
  const { sp } = useTheme();
  const { data: board, fail, reload } = useBoard(at);
  const { going, last, text } = useDesk(askPath(at));
  const box = useRef<ScrollViewInstance>(null);
  const talk = useRef<TalkRef>(null);
  const since = going?.since;
  // 送出以後把綠色泡泡捲到最上面，回答從下面長出來，不用自己往下滑。
  useEffect(() => {
    if (!since) return;
    const id = setTimeout(() => box.current?.scrollTo({ y: talk.current?.top() ?? 0, animated: true }), 60);
    return () => clearTimeout(id);
  }, [since]);
  const quiet = !going && !last;
  return (
    <BottomSheet
      tall
      scroll={false}
      title={`問 AI ${at.name}`}
      subtitle={board ? `AI 讀完他的 ${board.reads} 場分享才回答` : undefined}
      onClose={onClose}
      footer={
        board ? (
          <View style={{ gap: sp(6) }}>
            {board.open && text === "" && quiet ? <Hints at={at} list={startsOf(at)} /> : null}
            <AskBox at={at} board={board} look="line" placeholder={quiet ? `想問${at.name}什麼？` : `接著問${at.name}…`} onSend={(q) => void sendAsk(at, q, followOf(board.items, last))} />
            <Text variant="callout" bold tone="warning">
              {board.open ? leftText(board) : board.why}
            </Text>
          </View>
        ) : null
      }
    >
      <ScrollView ref={box} {...({ dataSet: { scroll: "sheet" } } as object)} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ gap: sp(18), paddingBottom: sp(12) }}>
        {board ? (
          <>
            <Talk ref={talk} at={at} board={board} order="down" />
            <Asked at={at} board={board} />
          </>
        ) : fail ? (
          <ErrorView compact fail={fail} onRetry={reload} />
        ) : (
          <SkeletonRows count={4} />
        )}
      </ScrollView>
    </BottomSheet>
  );
}
