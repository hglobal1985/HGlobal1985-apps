/** 指定哪一支教材、哪一門課、哪一個系列、哪一場活動：打字找，按了就選。三件小事和徽章共用。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Field, ListRow, SkeletonRows, Text } from "@kit/ui";

export type TargetKind = "lesson" | "course" | "series" | "event";
const WORD: Record<TargetKind, string> = { lesson: "教材", course: "課程", series: "系列", event: "活動" };

export function TargetPick({ path, kind, value, name, onPick, blank }: { path: string; kind: TargetKind; value: string; /** 選好的那一個叫什麼。 */ name: string; onPick: (id: string, name: string) => void; /** 可以不指定時，按鈕上的字。 */ blank?: string }) {
  const { sp } = useTheme();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  // 打字停一下才去找，不用每打一個字問一次。
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const find = open || (!value && !blank);
  const { data, loading } = useApi<{ items: { id: string; title: string; sub: string }[] }>(find ? withQuery(path, { kind, q }) : null, { keep: true });
  const word = WORD[kind];
  if (!find)
    return (
      <View style={{ gap: sp(6) }}>
        <Text bold>{`哪一${kind === "lesson" ? "支" : kind === "event" ? "場" : kind === "series" ? "個" : "門"}${word}`}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Text style={{ flex: 1 }} lines={2} tone={value ? undefined : "muted"}>
            {value ? name || "（已經下架或刪除）" : blank}
          </Text>
          {value && blank ? <Button size="small" variant="ghost" label="不指定" onPress={() => onPick("", "")} /> : null}
          <Button size="small" variant="secondary" label={value ? "換一個" : `指定${word}`} onPress={() => setOpen(true)} />
        </View>
      </View>
    );
  return (
    <View style={{ gap: sp(6) }}>
      <Field kind="search" label={`找${word}`} value={text} onChange={setText} placeholder={kind === "event" ? "活動名稱" : `${word}名稱`} />
      {loading && !data ? <SkeletonRows /> : null}
      {data?.items.map((x) => (
        <ListRow
          key={x.id}
          line
          dense
          title={x.title}
          subtitle={x.sub}
          onPress={() => {
            setOpen(false);
            onPick(x.id, x.title);
          }}
        />
      ))}
      {data && !data.items.length ? (
        <Text variant="callout" tone="muted">
          {q ? `找不到「${q}」，換一個字試試。` : kind === "event" ? "目前沒有還可以報名的活動。" : `還沒有${word}。`}
        </Text>
      ) : null}
      {value || blank ? <Button size="small" variant="ghost" label="不換了" onPress={() => setOpen(false)} /> : null}
    </View>
  );
}
