/** 問 AI 的那一塊（金色框）：個人頁、課程頁的「AI」分頁都用這一份。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, Text } from "@kit/ui";
import type { AskBoard } from "@shared/asks.ts";
import { AskBox, leftText } from "./box.tsx";
import { type AskAt, askPath, useDesk } from "./store.ts";
import { Hints, startsOf } from "./talk.tsx";

/** 金色的框：淡淡的，深色、每一款佈景都看得清楚。 */
export function GoldFrame({ children }: { children: ReactNode }) {
  const { c, look, sp } = useTheme();
  return (
    <Card gap={12} style={{ padding: sp(16) }}>
      <View style={{ position: "absolute", inset: 0, borderRadius: look.card.radius, borderWidth: 2, borderColor: c.gold, opacity: 0.6, pointerEvents: "none" }} />
      {children}
    </Card>
  );
}
type CardProps = {
  at: AskAt;
  board: AskBoard;
  title: string;
  sub: string;
  placeholder: string;
  /** 標題右邊（本人的選單）。 */
  right?: ReactNode;
  /** 標題下面（課程頁選「這一筆／整堂課」）。 */
  top?: ReactNode;
  /** 最下面右邊（大家問過的 ›）。 */
  end?: ReactNode;
  onSend: (question: string) => void;
};
export function AskCard({ at, board, title, sub, placeholder, right, top, end, onSend }: CardProps) {
  const { sp } = useTheme();
  const { text, going } = useDesk(askPath(at));
  const left = leftText(board);
  const note = board.open ? left : board.why;
  return (
    <GoldFrame>
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="title">{title}</Text>
          <Text variant="callout" tone="muted">
            {sub}
          </Text>
        </View>
        {right}
      </View>
      {top}
      <AskBox at={at} board={board} look="card" placeholder={placeholder} onSend={onSend} />
      {board.open && !text && !going ? <Hints at={at} list={startsOf(at)} /> : null}
      {note || end ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: sp(12) }}>
          <Text variant="callout" bold tone="warning" style={{ flexShrink: 1 }}>
            {note}
          </Text>
          {end}
        </View>
      ) : null}
    </GoldFrame>
  );
}
