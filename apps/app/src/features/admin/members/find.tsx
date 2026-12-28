/** 從會員中心的名冊找一位：打名字或會員編號的一部分，按了就選他。後台「人」的每一頁都用這一份。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Field, Text } from "@kit/ui";
import type { PersonPage, PersonRow } from "@shared/id-api.ts";
import { idGet } from "./data.ts";
import { MemberLine } from "./member-line.tsx";
import { lineOf } from "./people/filters.ts";

/** 打字停一下才去找，不用每打一個字問一次。 */
export function useSlow(text: string, ms = 250): string {
  const [q, setQ] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), ms);
    return () => clearTimeout(t);
  }, [text, ms]);
  return q;
}
type Props = {
  onPick: (p: PersonRow) => void; label?: string; hint?: string; /** 人名簿裡還沒註冊的也找。 */ all?: boolean; /** 這幾位不列。 */ skip?: readonly string[]; autoFocus?: boolean;
  /** 只找這幾個中心的人。 */ units?: readonly string[];
  /** 找不到時可以直接新增這個名字。 */ onNew?: (name: string) => void; newLabel?: string;
};
export function FindMember({ onPick, label = "找一位會員", hint, all, units, skip = [], autoFocus, onNew, newLabel = "新增到人名簿" }: Props) {
  const { sp } = useTheme();
  const [text, setText] = useState("");
  const q = useSlow(text);
  const { data, loading } = useApi<PersonPage>(q ? idGet("people/list", { text: q, limit: 8, ...(all ? { book: "all" } : {}), ...(units ? { units } : {}) }) : null, { keep: true, fresh: 30 });
  const list = (q ? (data?.list ?? []) : []).filter((p) => !skip.includes(p.id));
  return (
    <View style={{ gap: sp(8) }}>
      <Field kind="search" label={label} hint={hint} value={text} onChange={setText} placeholder="名字、會員編號或信箱" autoFocus={autoFocus} clearable />
      <View>
        {list.map((p) => (
          <MemberLine key={p.id} m={p} sub={p.registered ? lineOf(p) : `人名簿・${lineOf(p)}`} onPress={() => onPick(p)} />
        ))}
      </View>
      {q && data && !loading && !list.length ? (
        <Text variant="callout" tone="muted">
          找不到「{q}」，換一個字試試。
        </Text>
      ) : null}
      {onNew && q && data && !loading && !list.some((p) => p.name === q) ? <Button fullWidth variant="secondary" icon="add" label={`${newLabel}：${q}`} onPress={() => onNew(q)} /> : null}
    </View>
  );
}
