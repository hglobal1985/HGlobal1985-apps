/** 教材很多的課：打字找（標題、上台的人、檔名、講過的話）、換排序、只看某一種、某一位。 */
import { View } from "react-native";
import { clock } from "@shared/time.ts";
import type { CoursePage, PageLesson, SaidLine } from "@shared/watch/course.ts";
import { NO_PICK, ONLY, onlyIn, type OnlyKey, type Picking, type SortKey, SORTS } from "@shared/watch/steps.ts";
import { errorText, useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, choiceSheet, Field, flashText, Icon, ListRow, Text } from "@kit/ui";
import { useSettled } from "@/features/find/settled.ts";
import { player } from "../player/store.ts";

export function Finder({ page, v, set }: { page: CoursePage; v: Picking; set: (v: Picking) => void }) {
  const { c, sp } = useTheme();
  const who = page.people.find((p) => p.id === v.who);
  const changed = v.sort !== "set" || !!who || !!v.only;
  const pick = async () => {
    const x = await choiceSheet({
      title: "排序、只看哪些",
      options: [
        ...(Object.keys(SORTS) as SortKey[]).map((k) => ({ key: `s:${k}`, label: SORTS[k], selected: v.sort === k })),
        ...onlyIn(page.lessons).map((k) => ({ key: `o:${k}`, label: `只看${ONLY[k]}`, selected: v.only === k })),
        ...(page.people.length > 1 ? page.people.map((p) => ({ key: `w:${p.id}`, label: `只看${p.name}`, selected: v.who === p.id })) : []),
      ],
    });
    if (!x) return;
    const id = x.slice(2);
    // 再按一次同一種、同一位＝不挑了。
    if (x.startsWith("s:")) set({ ...v, sort: id as SortKey });
    else if (x.startsWith("o:")) set({ ...v, only: v.only === id ? "" : (id as OnlyKey) });
    else set({ ...v, who: v.who === id ? "" : id });
  };
  return (
    <View style={{ gap: sp(6) }}>
      <View style={{ flexDirection: "row", gap: sp(8), alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Field kind="search" value={v.q} onChange={(q) => set({ ...v, q })} placeholder="找教材、找講過的話" clearable />
        </View>
        <Button variant={changed ? "primary" : "secondary"} icon="swap-vertical-outline" label="排序" onPress={() => void pick()} />
      </View>
      {changed ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
          <Icon name="funnel-outline" size={16} color={c.textMuted} />
          <Text variant="caption" tone="muted" style={{ flex: 1 }}>
            {[v.sort === "set" ? "" : SORTS[v.sort], v.only ? `只看${ONLY[v.only]}` : "", who ? `只看${who.name}` : ""].filter(Boolean).join("・")}
          </Text>
          <Button size="small" variant="ghost" label="恢復" onPress={() => set({ ...NO_PICK, q: v.q })} />
        </View>
      ) : null}
    </View>
  );
}
/** 影片裡講過這句話：點了從那一秒開始播。 */
export function SaidHere({ page, q }: { page: CoursePage; q: string }) {
  const { c } = useTheme();
  const word = useSettled(q.trim(), 500);
  const { data } = useApi<{ lines: SaidLine[] }>(word.length > 1 && page.lessons.some((l) => l.said) ? withQuery(`/courses/${page.card.id}/said`, { q: word }) : null, { fresh: 300 });
  const by = new Map<string, PageLesson>(page.lessons.map((l) => [l.id, l]));
  if (!data?.lines.length) return null;
  return (
    <Card>
      <Text bold>影片裡講過「{word}」</Text>
      {data.lines.map((x) => (
        <ListRow
          key={`${x.lesson}-${x.sec}`}
          dense
          line
          leading={<Icon name="play-circle" size={24} color={c.accentText} />}
          title={x.text}
          subtitle={`${clock(x.sec)}・${by.get(x.lesson)?.title ?? ""}`}
          onPress={() => void player.openLesson(x.lesson, { on: page.card.id, sec: x.sec }).catch((e: unknown) => flashText(errorText(e), "bad"))}
        />
      ))}
    </Card>
  );
}
