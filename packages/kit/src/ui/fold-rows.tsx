/**
 * 分組、可以收合的清單：每一組一列標題，點一下收起來或展開，平常都展開（選主辦單位：系統 › 中心，杜杜龍 2027-01-01）。
 * 打字找的時候全部攤開，不分組。`<Select folds>`、編輯工作室的 `Many` 都用它。
 */
import { Fragment, type ReactNode, useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { CountPill } from "./count-pill.tsx";
import { Icon } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export function FoldRows<T extends { key: string; group?: string }>({ items, flat, render }: { items: readonly T[]; flat?: boolean; render: (x: T) => ReactNode }) {
  const { c, sz, sp } = useTheme();
  const [shut, setShut] = useState<readonly string[]>([]);
  if (flat) return items.map((x) => <Fragment key={x.key}>{render(x)}</Fragment>);
  const groups = [...new Set(items.map((x) => x.group ?? ""))];
  return groups.map((g) => {
    const mine = items.filter((x) => (x.group ?? "") === g);
    const open = !g || !shut.includes(g);
    return (
      <View key={g}>
        {g ? (
          <Press squeeze="row" label={`${g}，${mine.length} 個`} aria-expanded={open} onPress={() => setShut(open ? [...shut, g] : shut.filter((x) => x !== g))} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(48), borderBottomWidth: 1, borderBottomColor: c.border }}>
            <Icon name={open ? "chevron-down" : "chevron-forward"} size={18} color={c.accentText} />
            <Text bold lines={1} style={{ flexShrink: 1 }}>
              {g}
            </Text>
            <CountPill count={mine.length} />
          </Press>
        ) : null}
        {open ? <View style={g ? { paddingLeft: sp(14) } : undefined}>{mine.map((x) => <Fragment key={x.key}>{render(x)}</Fragment>)}</View> : null}
      </View>
    );
  });
}
