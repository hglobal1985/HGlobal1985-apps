/** 編輯畫面共用的小零件：底線式分頁、一格一格的欄位、選單資料。 */
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Press, Text } from "@kit/ui";
import type { StudioOptions } from "@shared/studio-api.ts";

/** 系列、品牌、分類、地點、中心、獎銜、上台的人：一次拿齊，整個編輯畫面共用。 */
export const useOptions = (): StudioOptions | undefined => useApi<StudioOptions>("/studio/options", { fresh: 300 }).data;

export type Tab = { key: string; label: string; /** 這一頁有填錯的地方。 */ bad?: boolean };
/** 底線式分頁：放得下就平分，放不下可以左右滑。 */
export function Tabs({ tabs, value, onChange }: { tabs: readonly Tab[]; value: string; onChange: (key: string) => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.border }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: sp(10) }}>
        {tabs.map((t) => {
          const on = t.key === value;
          return (
            <Press key={t.key} role="tab" aria-selected={on} onPress={() => onChange(t.key)} style={{ flexGrow: 1, minHeight: sz(46), paddingHorizontal: sp(10), alignItems: "center", justifyContent: "center" }}>
              <Text bold={on} lines={1} style={{ color: t.bad ? c.danger : on ? c.accentText : c.textMuted, fontSize: 15 }}>
                {t.label}
                {t.bad ? "・要改" : ""}
              </Text>
              <View style={{ position: "absolute", left: sp(8), right: sp(8), bottom: 0, height: 3, borderRadius: 3, backgroundColor: on ? c.accent : undefined }} />
            </Press>
          );
        })}
      </ScrollView>
    </View>
  );
}
/** 一格：上面粗體名稱、旁邊小字說明。 */
export function Group({ title, hint, right, children }: { title: string; hint?: string; right?: ReactNode; children: ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(8) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(8) }}>
          <Text variant="callout" bold>
            {title}
          </Text>
          {hint ? (
            <Text variant="caption" tone="muted">
              {hint}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}
/** 灰色小字說明。 */
export const Hint = ({ children }: { children: ReactNode }) => (
  <Text variant="caption" tone="muted">
    {children}
  </Text>
);
