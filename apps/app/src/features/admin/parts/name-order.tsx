/** 改名、排順序、要不要顯示：相簿分類、中心頁分頁這種「一列一個名字」的設定都用這一塊。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Field, SortList, Switch, Text } from "@kit/ui";

export type NameRow = { key: string; title: string; hidden: boolean };
export function NameOrder({ rows, first, max, onChange }: { rows: readonly NameRow[]; /** 原本叫什麼。 */ first: Record<string, string>; max: number; onChange: (rows: NameRow[]) => void }) {
  const { sp } = useTheme();
  const set = (key: string, part: Partial<NameRow>) => onChange(rows.map((x) => (x.key === key ? { ...x, ...part } : x)));
  /** 至少要留一個看得到的。 */
  const only = rows.filter((x) => !x.hidden).length === 1;
  return (
    <SortList
      items={rows}
      keyOf={(x) => x.key}
      label={(x) => x.title || first[x.key]!}
      onChange={onChange}
      render={(x) => (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(8) }}>
          <View style={{ flex: 1, minWidth: 0, gap: sp(4) }}>
            <Field value={x.title} max={max} placeholder={first[x.key]} onChange={(title) => set(x.key, { title })} />
            {x.title.trim() === first[x.key] ? null : (
              <Text variant="caption" tone="muted">
                原本叫「{first[x.key]}」
              </Text>
            )}
          </View>
          <Switch label={`顯示${x.title || first[x.key]}`} value={!x.hidden} disabled={only && !x.hidden} onChange={(on) => set(x.key, { hidden: !on })} />
        </View>
      )}
    />
  );
}
