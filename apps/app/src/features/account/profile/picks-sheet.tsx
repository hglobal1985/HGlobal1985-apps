/** 想推薦給大家的：挑自己的幾份清單、幾門課放在個人頁。加、拿掉、換順序都馬上生效、可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, ErrorView, flashText, ListRow, Select, SkeletonRows, SortList, Text, undoBar } from "@kit/ui";
import { type MyPicks, PICK_MAX } from "@shared/picks.ts";

const PICKS = "/members/picks";
type Kind = "lists" | "courses";
type One = { id: string; title: string; sub: string };

export function PicksSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="推薦給大家" subtitle="放在你的個人頁，名片下面" onClose={onClose} tall>
      <Load />
    </BottomSheet>
  );
}
function Load() {
  const { sp } = useTheme();
  const { data, fail, reload } = useApi<MyPicks>(PICKS);
  if (!data) return fail ? <ErrorView fail={fail} onRetry={reload} compact /> : <SkeletonRows count={5} />;
  const lists = (from: MyPicks["lists"]): One[] => from.map((l) => ({ id: l.id, title: l.title, sub: `${l.count} 項` }));
  const courses = (from: MyPicks["courses"]): One[] => from.map((t) => ({ id: t.id, title: t.title, sub: t.sub }));
  return (
    <View style={{ gap: sp(20) }}>
      <Part kind="lists" title="我的清單" now={lists(data.lists)} can={lists(data.can.lists)} data={data} none="你還沒有清單。看到喜歡的課程，按「加入清單」就會有。" />
      <Part kind="courses" title="課程" now={courses(data.courses)} can={courses(data.can.courses)} data={data} none="報名過、學過或上過台的課，才會出現在這裡。" />
    </View>
  );
}

/** 每一步都送整份（兩種一起）；先畫上去，沒存成就換回來。 */
async function save(data: MyPicks, kind: Kind, ids: readonly string[]): Promise<void> {
  const next = { lists: data.lists.map((x) => x.id), courses: data.courses.map((x) => x.id), [kind]: ids };
  put(PICKS, await api<MyPicks>("POST", PICKS, next));
}
function Part({ kind, title, now, can, data, none }: { kind: Kind; title: string; now: One[]; can: One[]; data: MyPicks; none: string }) {
  const { sp } = useTheme();
  const [moved, setMoved] = useState<One[] | null>(null);
  const list = moved ?? now;
  const max = PICK_MAX[kind];
  const left = can.filter((x) => !list.some((y) => y.id === x.id));
  const to = async (next: One[], after: () => void) => {
    setMoved(next);
    try {
      await save(data, kind, next.map((x) => x.id));
      after();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setMoved(null);
  };
  const back = () => save(data, kind, now.map((x) => x.id));
  const drop = (x: One) => void to(list.filter((y) => y.id !== x.id), () => undoBar(`不推薦「${x.title}」了`, back));
  const add = (id: string) => void to([...list, ...left.filter((x) => x.id === id)], () => flashText("加好了"));
  return (
    <View style={{ gap: sp(10) }}>
      <Text variant="headline" role="heading">
        {title}
      </Text>
      {list.length ? (
        <SortList items={list} keyOf={(x) => x.id} label={(x) => x.title} onChange={(next) => void to(next, () => flashText("順序換好了"))} render={(x) => <Row x={x} onDrop={() => drop(x)} />} />
      ) : null}
      {!can.length ? (
        <Text variant="callout" tone="muted">
          {none}
        </Text>
      ) : list.length >= max ? (
        <Text variant="callout" tone="muted">
          最多放 {max} 個，要換別的請先拿掉一個。
        </Text>
      ) : left.length ? (
        <Select label={list.length ? "再加一個" : "挑一個"} value={null} options={left.map((x) => ({ key: x.id, label: x.title, sub: x.sub }))} onChange={add} placeholder={kind === "lists" ? "選一份清單" : "選一門課"} />
      ) : null}
    </View>
  );
}
const Row = ({ x, onDrop }: { x: One; onDrop: () => void }) => <ListRow title={x.title} subtitle={x.sub} right={<Button label="拿掉" variant="ghost" size="small" onPress={onDrop} />} />;
