/**
 * 待辦「還沒歸到系列的課」：合成一張卡，一門課一列，按「選系列」當場選好（杜杜龍 2026-12-27：不要一門課一張大卡）。
 * 選好就從畫面上拿掉，可以復原；和「全部內容」的「移到」是同一件事（POST /admin/content）。
 */
import { useState } from "react";
import { View } from "react-native";
import { type Tint, useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, Icon, type IconName, Img, Press, Text } from "@kit/ui";
import type { Todo, TodoGroup } from "@shared/talk.ts";
import { change } from "@/features/admin/content/run.ts";
import { SeriesList } from "@/features/admin/content/series-list.tsx";

/** 先列這麼多門，其他的按一下再展開。 */
const FIRST = 8;
const idOf = (t: Todo): string => t.id.replace(/^unsorted:/, "");

export default function UnsortedCard({ g }: { g: TodoGroup }) {
  const { c, sz, sp, tint } = useTheme();
  const color = tint((g.tint ?? "orange") as Tint);
  const [pick, setPick] = useState<Todo | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  const mark = (id: string, on: boolean) => setBusy((s) => new Set(on ? [...s, id] : [...s].filter((x) => x !== id)));
  const put = async (t: Todo, series: string, title: string) => {
    mark(t.id, true);
    await change([`c:${idOf(t)}`], [{ do: "series", series }], `《${t.title}》已放進「${title}」`, () => undefined);
    mark(t.id, false);
  };
  const list = all ? g.items : g.items.slice(0, FIRST);
  return (
    <Card>
      <View style={{ gap: sp(4) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon name={(g.icon ?? "ph-folder-open-fill") as IconName} size={22} color={color} />
          <Text variant="callout" bold style={{ flex: 1, color }}>
            {g.label}（{g.n} 門）
          </Text>
        </View>
        <Text variant="caption" tone="muted">
          還沒選系列的課，找課看不到。按右邊的按鈕選一個就好。
        </Text>
        {list.map((t, i) => (
          <View key={t.id} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(8), borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
            <Press label={t.title} href={t.link} disabled={!t.link} squeeze="row" style={{ flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center", gap: sp(10) }}>
              {t.pic ? <Img src={t.pic.src} w={160} ratio={16 / 9} radius={8} alt="" style={{ width: sz(72) }} /> : null}
              <Text bold lines={3} style={{ flex: 1, minWidth: 0 }}>
                {t.title}
              </Text>
            </Press>
            <Button size="small" variant="secondary" label="選系列" loading={busy.has(t.id)} onPress={() => setPick(t)} />
          </View>
        ))}
        {!all && g.items.length > FIRST ? <Button variant="ghost" size="small" label={`看其他 ${g.items.length - FIRST} 門`} onPress={() => setAll(true)} /> : null}
      </View>
      {pick ? (
        <BottomSheet title="選哪一個系列" subtitle={pick.title} tall scroll={false} onClose={() => setPick(null)}>
          <SeriesList onPick={(id, title) => void put(pick, id, title)} />
        </BottomSheet>
      ) : null}
    </Card>
  );
}
