/** 找一位會員：打名字或編號的一部分，按了就選他。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, Field, ListRow, Text } from "@kit/ui";
import type { PersonRow } from "@shared/admin.ts";

/** 名字下面那一行：獎銜、中心。 */
export const whoText = (p: Pick<PersonRow, "kind" | "rankName" | "center" | "noName">): string => [p.noName ? "未填本名" : "", p.kind === "partner" ? p.rankName : p.kind === "consumer" ? "消費者" : "非安麗", p.center].filter(Boolean).join("・");
export function PersonPick({ onPick, label = "找一位會員", all, autoFocus, path = "/admin/people" }: { onPick: (p: PersonRow) => void; label?: string; /** 還沒註冊、只在人名簿裡的也要。 */ all?: boolean; autoFocus?: boolean; /** 超級管理員以外的人也能用的頁，要給自己的網址。 */ path?: string }) {
  const { sp } = useTheme();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  // 打字停一下才去找，不用每打一個字問一次。
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const { data, loading } = useApi<{ items: PersonRow[]; note?: string }>(q ? withQuery(path, { q, all: all ? "1" : undefined }) : null, { keep: true });
  return (
    <View style={{ gap: sp(8) }}>
      <Field kind="search" label={label} value={text} onChange={setText} placeholder="名字或 TW 編號" autoFocus={autoFocus} />
      {q && data
        ? data.items.map((p) => <ListRow key={p.id} title={p.name} subtitle={whoText(p)} leading={<Avatar name={p.name} src={p.avatar} />} onPress={() => onPick(p)} />)
        : null}
      {q && data && !data.items.length && !loading ? (
        <Text variant="callout" tone="muted">
          {data.note || `找不到「${q}」，換一個字試試。`}
        </Text>
      ) : null}
    </View>
  );
}
/** 選好的那一位：一列名片，右邊可以換一位。 */
export function PersonLine({ p, onChange }: { p: PersonRow; onChange?: () => void }) {
  return <ListRow title={p.name} subtitle={whoText(p)} leading={<Avatar name={p.name} src={p.avatar} />} onPress={onChange} right={onChange ? <Text variant="callout" bold tone="accent">換一位</Text> : undefined} />;
}
