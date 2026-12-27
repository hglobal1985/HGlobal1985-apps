/** 「要你處理的事」：和管理中心的「今天」同一份。按了就處理好、馬上從畫面拿掉，可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme, type Tint } from "@kit/theme";
import { Button, Card, Icon, Img, lazyPart, Press, Text, type IconName } from "@kit/ui";
import type { Todo, TodoGroup } from "@shared/talk.ts";
import { agoText } from "@shared/time.ts";
import { useAct } from "@/features/admin/today/act.tsx";
import { alike, tasksIn } from "@/features/admin/today/model.ts";

const Together = lazyPart(() => import("@/features/admin/today/together.tsx"));
const Unsorted = lazyPart(() => import("./unsorted.tsx"));

type Todos = { n: number; groups: TodoGroup[]; down: string[] };
export const TODOS = "/todos";
export function useTodos(): Todos | undefined {
  return useApi<Todos>(TODOS, { fresh: 15, poll: 60 }).data;
}
export function TodoCards({ data }: { data: Todos }) {
  const { sp } = useTheme();
  const { press, pressAll, sheet } = useAct(TODOS);
  // 同一種有很多件：可以勾好一次按完。
  const [open, setOpen] = useState<string | null>(null);
  const same = (g: TodoGroup) => alike(tasksIn(g), tasksIn(g)[0]);
  const now = data.groups.find((g) => g.kind === open);
  return (
    <View style={{ gap: sp(10) }}>
      {data.groups.map((g) =>
        // 還沒歸到系列的課：合成一張卡，一列一門。別種待辦照舊一件一張。
        g.kind === "unsorted" ? (
          <Unsorted key={g.kind} g={g} />
        ) : (
          <View key={g.kind} style={{ gap: sp(8) }}>
            {same(g).length ? <Button variant="secondary" fullWidth icon="ph-list-checks-bold" label={`${g.n} 件${g.label}，一起處理`} onPress={() => setOpen(g.kind)} /> : null}
            {g.items.map((t) => (
              <One key={t.id} t={t} g={g} onPress={(b) => press({ key: t.id, title: t.title }, b)} />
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
function One({ t, g, onPress }: { t: Todo; g: TodoGroup; onPress: (b: NonNullable<Todo["buttons"]>[number]) => void }) {
  const { sp, tint } = useTheme();
  const color = tint((g.tint ?? "green") as Tint);
  const no = t.buttons?.filter((b) => b.tone === "no") ?? [];
  const yes = t.buttons?.filter((b) => b.tone !== "no") ?? [];
  return (
    <Card>
      <View style={{ gap: sp(10) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name={(g.icon ?? "ph-check-square-fill") as IconName} size={22} color={color} />
          <Text variant="callout" bold style={{ flex: 1, color }}>
            {g.label}
          </Text>
          <Text variant="caption" tone="muted">
            {agoText(t.at)}
          </Text>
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
          <View style={{ flexDirection: "row", gap: sp(8) }}>
            {[...no, ...yes].map((b) => (
              <View key={b.label} style={{ flex: 1 }}>
                <Button fullWidth label={b.label} variant={b.tone === "no" ? "cancel" : b.tone === "main" ? "primary" : "secondary"} onPress={() => onPress(b)} />
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Card>
  );
}
