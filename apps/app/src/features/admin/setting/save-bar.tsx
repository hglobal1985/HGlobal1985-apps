/** 設定頁最下面那一列：有修改才出現。左邊說這次改了什麼，右邊「放棄」「發布」。 */
import { View } from "react-native";
import { shadow, useTheme } from "@kit/theme";
import { Button, Icon, Press, Text } from "@kit/ui";

export type SaveBarProps = { dirty: boolean; saving: boolean; error: string | null; save: () => unknown; drop: () => void; /** 這次改了什麼；按了看清單。 */ note?: string; onNote?: () => void; /** 還不能發布的原因。 */ why?: string };
export function SaveBar({ dirty, saving, error, save, drop, note = "改好了要按發布才會生效", onNote, why }: SaveBarProps) {
  const { c, sp } = useTheme();
  if (!dirty) return null;
  return (
    <View {...({ dataSet: { in: "up" } } as object)} style={{ gap: sp(8), backgroundColor: c.surface, borderRadius: 22, padding: sp(12), boxShadow: shadow.float }}>
      {error || why ? (
        <Text variant="caption" tone="danger">
          {error ?? why}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Press squeeze="row" disabled={!onNote} onPress={onNote} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text variant="callout" bold lines={2} style={{ flexShrink: 1 }}>
            {note}
          </Text>
          {onNote ? <Icon name="chevron-forward" size={16} color={c.textMuted} /> : null}
        </Press>
        <Button variant="cancel" size="small" label="放棄" onPress={drop} disabled={saving} />
        <Button size="small" label="發布" onPress={() => void save()} loading={saving} disabled={!!why} />
      </View>
    </View>
  );
}
