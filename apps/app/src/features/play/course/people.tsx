/** 上台的人、課程介紹。 */
import { useState } from "react";
import { View } from "react-native";
import type { CoursePage, PagePerson } from "@shared/watch/course.ts";
import { useTheme } from "@kit/theme";
import { PEEK } from "@shared/watch/info.ts";
import { HEART } from "@shared/watch/steps.ts";
import { Avatar, Button, Card, FoldCard, Icon, Press, Section, Text } from "@kit/ui";
import { Linked } from "@/features/social/linked.tsx";

/** 夫妻都有上台：排在一起，一張卡。 */
function pairs(list: readonly PagePerson[]): PagePerson[][] {
  const used = new Set<string>();
  return list.flatMap((p) => {
    if (used.has(p.id)) return [];
    const mate = list.find((x) => x.id === p.spouse && !used.has(x.id));
    [p, mate].forEach((x) => x && used.add(x.id));
    return [mate ? [p, mate] : [p]];
  });
}
const FIRST = 6;
export function People({ page }: { page: CoursePage }) {
  const { c, sp } = useTheme();
  const [all, setAll] = useState(false);
  const list = pairs(page.people);
  if (!list.length) return null;
  return (
    <FoldCard title="上台的人" icon="ph-microphone-stage" count={page.people.length} peek={<Peek list={page.people} />}>
      {(all ? list : list.slice(0, FIRST)).map((two) =>
        two.map((p) => (
          <Press key={p.id} squeeze="row" href={p.href} label={`認識${p.name}`} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: 64, paddingVertical: sp(6), paddingHorizontal: sp(8) }}>
            <Avatar name={p.name} src={p.avatar} size={48} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text bold lines={1}>
                {two.length > 1 && p === two[0] ? `${p.name}${HEART}` : p.name}
              </Text>
              <Text variant="caption" tone="muted" lines={2}>
                {[p.rank, p.title, p.center].filter(Boolean).join("・")}
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} color={c.textMuted} />
          </Press>
        )),
      )}
      {list.length > FIRST ? <Button variant="ghost" label={all ? "收合" : `看全部 ${page.people.length} 位`} onPress={() => setAll(!all)} /> : null}
    </FoldCard>
  );
}
/** 收起來的時候右邊疊幾個小頭像，看得出來有誰。 */
function Peek({ list }: { list: readonly PagePerson[] }) {
  const { c, sz } = useTheme();
  return (
    <View aria-hidden style={{ flexDirection: "row", flexShrink: 0 }}>
      {list.slice(0, PEEK.max).map((p, i) => (
        <View key={p.id} style={{ marginLeft: i ? -sz(PEEK.over) : 0, borderRadius: 99, borderWidth: 2, borderColor: c.surface }}>
          <Avatar name={p.name} src={p.avatar} size={PEEK.size} />
        </View>
      ))}
    </View>
  );
}

const LONG = 160;
export function About({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  if (!text.trim()) return null;
  const long = text.length > LONG || text.split("\n").length > 5;
  return (
    <Section title="課程介紹" icon="information-circle-outline" look="plain">
      <Card>
        <Linked text={text} lines={long && !all ? 5 : undefined} />
        {long ? <Button variant="ghost" label={all ? "收合" : "看全部"} onPress={() => setAll(!all)} /> : null}
      </Card>
    </Section>
  );
}
