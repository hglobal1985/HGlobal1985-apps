/** 短影音最上面那一排分類：照什麼順序、要不要顯示。每個人打開都是這樣。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { FormBlock, SortList, Switch, Text } from "@kit/ui";
import type { ReelTabRow } from "@shared/settings/watch.ts";
import { REEL_TAB_NAMES } from "@shared/stage.ts";

export function TabOrder({ rows, set }: { rows: readonly ReelTabRow[]; set: (rows: ReelTabRow[]) => void }) {
  const { sp } = useTheme();
  return (
    <FormBlock title="上面那一排分類" hint="按住左邊的點可以拖。手機一次大約看得到六個，常看的排前面，後面的左右撥就有。在影片上左右滑，也是照這個順序換。">
      <SortList
        items={rows}
        keyOf={(x) => x.key}
        label={(x) => REEL_TAB_NAMES[x.key]}
        onChange={set}
        render={(x) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(8) }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text bold tone={x.on ? undefined : "muted"}>
                {REEL_TAB_NAMES[x.key]}
              </Text>
              {x.key === "for" ? (
                <Text variant="caption" tone="muted">
                  打開短影音先看到這一類，所以一定會顯示
                </Text>
              ) : null}
            </View>
            <Switch label={`顯示${REEL_TAB_NAMES[x.key]}`} value={x.on} disabled={x.key === "for"} onChange={(on) => set(rows.map((r) => (r.key === x.key ? { ...r, on } : r)))} />
          </View>
        )}
      />
    </FormBlock>
  );
}
