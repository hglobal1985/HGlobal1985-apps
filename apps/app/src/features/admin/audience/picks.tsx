/** 額外可看、排除：一筆一筆指定整堂課、一章、或一支影片。排除最優先。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, Field, FormBlock, IconButton, List, ListRow, Text } from "@kit/ui";
import { nameOf, type AudienceBook } from "@shared/audience.ts";
import { norm } from "@shared/text.ts";
import { editRule, type Part } from "./part.ts";

const WORD = { series: "整個系列", course: "整堂課", block: "一章", lesson: "一支影片" } as const;
const wordOf = (key: string): string => WORD[key.slice(0, key.indexOf(":")) as keyof typeof WORD] ?? "";
const LOOK = {
  extra: { title: "額外可看", hint: "上面都關掉了，還是想給他看的那幾筆放這裡。", add: "加一筆額外可看" },
  deny: { title: "排除", hint: "不管上面怎麼設，放在這裡的一定看不到。", add: "加一筆排除" },
} as const;

export function Picks(p: Part & { side: "extra" | "deny" }) {
  const { sp } = useTheme();
  const [add, setAdd] = useState(false);
  const list = p.doc.audience[p.kind][p.side];
  const look = LOOK[p.side];
  const drop = (key: string) => editRule(p, (r) => ({ [p.side]: r[p.side].filter((k) => k !== key) }));
  return (
    <FormBlock title={look.title} hint={look.hint}>
      {list.length ? (
        <View>
          {list.map((key) => (
            <ListRow key={key} dense title={nameOf(p.book, key) || "已經刪除的內容"} subtitle={[wordOf(key), parentOf(p.book, key)].filter(Boolean).join("・")} right={<IconButton icon="close" label="移除" onPress={() => drop(key)} />} />
          ))}
        </View>
      ) : (
        <Text variant="callout" tone="muted">
          目前沒有
        </Text>
      )}
      <View style={{ alignItems: "flex-start", marginTop: -sp(6) }}>
        <Button variant="ghost" icon="add" label={look.add} onPress={() => setAdd(true)} />
      </View>
      {add ? <PickSheet {...p} title={look.add} onClose={() => setAdd(false)} /> : null}
    </FormBlock>
  );
}
/** 章節、影片：寫出是哪一堂課的。 */
function parentOf(book: AudienceBook, key: string): string {
  const id = key.slice(key.indexOf(":") + 1);
  const c = key.startsWith("block:") ? book.blocks.find((b) => b.id === id)?.c : key.startsWith("lesson:") ? book.lessons.find((l) => l.id === id)?.c : undefined;
  return c === undefined ? "" : (book.courses[c]?.title ?? "");
}
type Hit = { key: string; title: string; sub: string };
function PickSheet({ book, side, title, onClose, ...p }: Part & { side: "extra" | "deny"; title: string; onClose: () => void }) {
  const [q, setQ] = useState("");
  const has = p.doc.audience[p.kind][side];
  const all = useMemo<Hit[]>(
    () => [
      ...book.courses.map((c) => ({ key: `course:${c.id}`, title: c.title, sub: `整堂課・${c.n} 筆教材` })),
      ...book.blocks.map((b) => ({ key: `block:${b.id}`, title: b.title, sub: `一章・${book.courses[b.c]!.title}` })),
      ...book.lessons.map((l) => ({ key: `lesson:${l.id}`, title: l.title, sub: `一支影片・${book.courses[l.c]!.title}` })),
    ],
    [book],
  );
  const words = norm(q);
  const hit = (words ? all.filter((x) => norm(x.title).includes(words)) : all.slice(0, book.courses.length)).slice(0, 200);
  const flip = (key: string) => editRule({ book, ...p }, (r) => ({ [side]: r[side].includes(key) ? r[side].filter((k) => k !== key) : [...r[side], key] }));
  return (
    <BottomSheet title={title} tall onClose={onClose}>
      <Field kind="search" value={q} onChange={setQ} placeholder="打課名、章節或影片的名字" autoFocus />
      <List items={hit} keyOf={(x) => x.key} rowHeight={64} empty={<EmptyState compact icon="search" title="找不到，換個字試試" />} render={(x) => <ListRow title={x.title} subtitle={x.sub} onPress={() => flip(x.key)} action={has.includes(x.key) ? <IconButton icon="checkmark-circle" label="已選，按了取消" onPress={() => flip(x.key)} /> : <IconButton icon="add-circle-outline" label="加進來" onPress={() => flip(x.key)} />} />} />
    </BottomSheet>
  );
}
