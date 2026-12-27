/** 「要你處理的事」：和管理中心的「今天」同一份。按了就處理好、馬上從畫面拿掉，可以復原。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme, type Tint } from "@kit/theme";
import { Button, Card, Icon, Img, lazyPart, Press, Text, type IconName } from "@kit/ui";
import type { Todo, TodoGroup } from "@shared/talk.ts";
import { agoText } from "@shared/time.ts";
import { useAct } from "@/features/admin/today/act.tsx";
import { SaidRow } from "@/features/chat/helper-frame.tsx";
import { alike, tasksIn } from "@/features/admin/today/model.ts";

const Together = lazyPart(() => import("@/features/admin/today/together.tsx"));
const Unsorted = lazyPart(() => import("./unsorted.tsx"));

type Todos = { n: number; groups: TodoGroup[]; down: string[] };
export const TODOS = "/todos";
export function useTodos(): Todos | undefined {
  return useApi<Todos>(TODOS, { fresh: 15, poll: 60 }).data;
}
/** 一件事的外框：通知頁是一張卡；聊天裡和其他訊息一樣是泡泡（杜杜龍 2026-12-27）。 */
function Box({ talk, first, at, wide, children }: { talk: boolean; wide?: boolean; first: boolean; at: string; children: ReactNode }) {
  return talk ? (
    <SaidRow kind="task" face={first} at={at} wide={wide} gap={first ? 10 : 6}>
      {children}
    </SaidRow>
  ) : (
    <Card>{children}</Card>
  );
}
export function TodoCards({ data, talk = false }: { data: Todos; talk?: boolean }) {
  const { sp, sz } = useTheme();
  const { press, pressAll, sheet } = useAct(TODOS);
  // 同一種有很多件：可以勾好一次按完。
  const [open, setOpen] = useState<string | null>(null);
  const same = (g: TodoGroup) => alike(tasksIn(g), tasksIn(g)[0]);
  const now = data.groups.find((g) => g.kind === open);
  return (
    <View style={{ gap: talk ? 0 : sp(10) }}>
      {data.groups.map((g, gi) =>
        // 還沒歸到系列的課：合成一張卡，一列一門。別種待辦照舊一件一張。
        g.kind === "unsorted" ? (
          <Box key={g.kind} wide talk={talk} first={!gi} at={g.items[0]?.at ?? ""}>
            <Unsorted g={g} />
          </Box>
        ) : (
          <View key={g.kind} style={{ gap: talk ? 0 : sp(8) }}>
            {same(g).length ? (
              <View style={talk ? { paddingTop: 10, paddingRight: 10, paddingLeft: 10 + sz(38) + 6, maxWidth: 340 + 26 + sz(38) } : null}>
                <Button variant="secondary" fullWidth icon="ph-list-checks-bold" label={`${g.n} 件${g.label}，一起處理`} onPress={() => setOpen(g.kind)} />
              </View>
            ) : null}
            {g.items.map((t, i) => (
              <One key={t.id} t={t} g={g} talk={talk} first={!gi && !i} onPress={(b) => press({ key: t.id, title: t.title }, b)} />
            ))}
            {g.n > g.items.length ? (
              <Text variant="caption" tone="muted" center>
                {g.label}還有 {g.n - g.items.length} 件，處理完上面的會接著出現
              </Text>
            ) : null}
          </View>
        ),
      )}
      {sheet}
      {now && same(now).length ? <Together list={same(now)} total={now.n} onAct={pressAll} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function One({ t, g, talk, first, onPress }: { t: Todo; g: TodoGroup; talk: boolean; first: boolean; onPress: (b: NonNullable<Todo["buttons"]>[number]) => void }) {
  const { sp, tint } = useTheme();
  const color = tint((g.tint ?? "green") as Tint);
  const no = t.buttons?.filter((b) => b.tone === "no") ?? [];
  const yes = t.buttons?.filter((b) => b.tone !== "no") ?? [];
  return (
    <Box talk={talk} first={first} at={t.at}>
      <View style={{ gap: sp(10) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name={(g.icon ?? "ph-check-square-fill") as IconName} size={22} color={color} />
          <Text variant="callout" bold style={{ flex: 1, color }}>
            {g.label}
          </Text>
          {talk ? null : (
            <Text variant="caption" tone="muted">
              {agoText(t.at)}
            </Text>
          )}
        </View>
        <Press label={t.title} href={t.link} disabled={!t.link} squeeze="row" style={{ gap: 4, minHeight: 44, justifyContent: "center" }}>
          {t.pic ? <Img src={t.pic.src} w={420} ratio={16 / 9} radius={12} alt="" /> : null}
          <Text variant="headline">{t.title}</Text>
          {t.lines?.map((x) => (
            <Text key={x} variant="callout" tone="muted">
              {x}
            </Text>
          ))}
          {t.link ? (
            <Text variant="callout" bold tone="accent">
              看詳細 ›
            </Text>
          ) : null}
        </Press>
        {t.buttons?.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            {[...no, ...yes].map((b) => (
              // 照字數分寬度，放不下就排成兩排，字不會折成兩行
              <View key={b.label} style={{ flexGrow: 1 }}>
                <Button fullWidth label={b.label} variant={b.tone === "no" ? "cancel" : b.tone === "main" ? "primary" : "secondary"} onPress={() => onPress(b)} />
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Box>
  );
}
