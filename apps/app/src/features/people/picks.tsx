/** 個人頁的「推薦」：他自己挑的幾份清單、幾門課（在「基本資料」的「推薦給大家」挑）。一樣都沒有就不占位置。 */
import { View } from "react-native";
import { CardRow, TileLine } from "@kit/content";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Press, Section, Text } from "@kit/ui";
import type { Picks as Data } from "@shared/picks.ts";
import type { ListHead } from "@shared/walk/list.ts";
import { AddButton } from "../lists/add.tsx";
import { ListCoverView } from "../lists/cover.tsx";

export default function Picks({ id, me }: { id: string; me: boolean }) {
  const { sp } = useTheme();
  const { data } = useApi<Data>(`/members/${id}/picks`, { fresh: 300 });
  if (!data || !(data.lists.length + data.courses.length)) return null;
  return (
    <Section title={me ? "你的推薦" : "他的推薦"} icon="star-outline">
      <View style={{ gap: sp(12) }}>
        {data.lists.length ? (
          <CardRow width={160}>
            {data.lists.map((l) => (
              <One key={l.id} l={l} />
            ))}
          </CardRow>
        ) : null}
        {data.courses.length ? (
          <View>
            {data.courses.map((t) => (
              <TileLine key={t.id} tile={t} kind={false} action={<AddButton what={{ kind: "course", id: t.id }} title={t.title} />} />
            ))}
          </View>
        ) : null}
      </View>
    </Section>
  );
}
function One({ l }: { l: ListHead }) {
  const { c, sp, look } = useTheme();
  return (
    <Press squeeze="row" href={l.path ?? undefined} label={`清單：${l.title}`} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, overflow: "hidden" }}>
      <ListCoverView cover={l.cover} w={160} />
      <View style={{ padding: sp(10), gap: 2 }}>
        <Text bold lines={2}>
          {l.title}
        </Text>
        <Text variant="caption" tone="muted">
          {l.count} 個內容
        </Text>
      </View>
    </Press>
  );
}
