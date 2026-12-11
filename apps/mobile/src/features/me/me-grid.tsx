import { Pressable, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon, type IconName } from "@/ui";

export type MeTileKey = "orders" | "lists" | "comments" | "bookcase" | "learning" | "finished" | "stage" | "badges" | "locker";
export type MeTile = { key: MeTileKey; label: string; icon: IconName; note: string };

/**
 * 「我」頁的宮格入口（杜杜龍 2026-12-07 選方案 3）：大格子＝圖示＋名稱＋小字數量，點一格就在下方切換內容、選中的格子綠框淡綠底。
 * 一列幾格：手機 4 格、至尊模式 3 格（格子更大）、平板以上 8 格。要改格子長相只改這個檔案。
 */
export function MeGrid({ tiles, value, onChange, cols }: { tiles: MeTile[]; value: MeTileKey; onChange: (k: MeTileKey) => void; cols: number }) {
  const { c } = useTheme();
  const gap = space.sm;
  // 一列一列排（杜杜龍 2026-12-07 回報格子突然從 4 格跳成 3 格）：不再「量寬度算格子寬」，畫面寬度怎麼變，一列都固定 cols 格。
  const rows: MeTile[][] = [];
  for (let i = 0; i < tiles.length; i += cols) rows.push(tiles.slice(i, i + cols));
  return (
    <View accessibilityRole="tablist" style={{ gap }}>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row", gap }}>
          {row.map((t) => {
            const on = t.key === value;
            return (
              <Pressable
                key={t.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${t.label}${t.note ? `，${t.note}` : ""}`}
                onPress={() => onChange(t.key)}
                style={({ pressed }) => ({
                  flex: 1,
                  flexBasis: 0,
                  minWidth: 0,
                  minHeight: 92,
                  borderRadius: radius.md,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.accentSoft : c.surface,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  paddingVertical: space.sm,
                  paddingHorizontal: 2,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Icon name={t.icon} size={28} color={c.accentText} />
                {/* 名稱比較長的格子（Line儲存櫃）字縮小一點，手機一列 4 格也放得下、不會變成「…」。 */}
                <AppText variant="callout" numberOfLines={1} style={[{ fontWeight: "800", textAlign: "center" }, t.label.length > 5 ? { fontSize: 13, letterSpacing: -0.3 } : null]}>
                  {t.label}
                </AppText>
                {t.note ? (
                  <AppText variant="caption" tone="muted" numberOfLines={1} style={{ textAlign: "center" }}>
                    {t.note}
                  </AppText>
                ) : null}
              </Pressable>
            );
          })}
          {/* 最後一列不滿：補空位，格子大小跟上面一樣 */}
          {Array.from({ length: cols - row.length }, (_, i) => (
            <View key={`pad${i}`} style={{ flex: 1, flexBasis: 0 }} />
          ))}
        </View>
      ))}
    </View>
  );
}
