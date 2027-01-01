/**
 * 上拉面板裡的功能，一格一格橫的排：一列三個，六個剛好兩列（杜杜龍 2027-01-01：一列一個太長，會跑出畫面）。
 *   <BottomSheet title="更多" onClose={…}><SheetGrid items={[{ key, label, icon, act }]} /></BottomSheet>
 * 不能用的灰色、下面寫原因。一定要放在 BottomSheet 裡：按了會先收起來再做事。
 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { useSheetDismiss } from "./bottom-sheet.tsx";
import { flashText } from "./flash.ts";
import type { HoldItem } from "./hold-menu.tsx";
import { Icon } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type GridItem = HoldItem & {
  /** 名稱下面的小字。 */
  sub?: string;
  /** 現在選的、正開著的：淡綠底＋打勾。 */
  on?: boolean;
};
const PER = 3;
export function SheetGrid({ items }: { items: readonly GridItem[] }) {
  const { c, sz, sp } = useTheme();
  const close = useSheetDismiss();
  const rows = Array.from({ length: Math.ceil(items.length / PER) }, (_, i) => items.slice(i * PER, (i + 1) * PER));
  return (
    <View style={{ gap: sp(8) }}>
      {rows.map((row) => (
        <View key={row[0]!.key} style={{ flexDirection: "row", gap: sp(8) }}>
          {row.map((x) => {
            const note = x.why ?? x.sub;
            return (
              <Press
                key={x.key}
                squeeze="row"
                label={[x.label, note].filter(Boolean).join("，")}
                aria-disabled={!!x.why}
                aria-pressed={x.on}
                onPress={() => (x.why ? flashText(x.why) : x.stay ? x.act() : close(x.act))}
                style={{ flex: 1, minWidth: 0, minHeight: sz(96), alignItems: "center", gap: sp(5), paddingVertical: sp(10), paddingHorizontal: sp(4), borderRadius: 16, borderWidth: 1.5, borderColor: x.on ? c.accent : c.border, backgroundColor: x.on ? c.accentSoft : c.surface, opacity: x.why ? 0.5 : 1 }}
              >
                <Icon name={x.icon} size={28} color={x.why ? c.textMuted : x.danger ? c.danger : c.accentText} />
                <Text variant="callout" bold center lines={2} style={{ color: x.danger && !x.why ? c.danger : c.text }}>
                  {x.label}
                </Text>
                {note ? (
                  <Text variant="caption" tone="muted" center lines={2}>
                    {note}
                  </Text>
                ) : null}
                {x.on ? (
                  <View style={{ position: "absolute", top: 6, right: 6 }}>
                    <Icon name="checkmark-circle" size={20} color={c.accentText} />
                  </View>
                ) : null}
              </Press>
            );
          })}
          {/* 最後一列不滿三個：補空的，每一格才一樣寬。 */}
          {Array.from({ length: PER - row.length }, (_, i) => (
            <View key={i} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}
