import { useState } from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon, type IconName } from "@/ui";

export type MeTileKey = "orders" | "lists" | "comments" | "bookcase" | "learning" | "finished" | "stage" | "badges";
export type MeTile = { key: MeTileKey; label: string; icon: IconName; note: string };

/**
 * 「我」頁的宮格入口（杜杜龍 2026-12-07 選方案 3）：大格子＝圖示＋名稱＋小字數量，點一格就在下方切換內容、選中的格子綠框淡綠底。
 * 一列幾格：手機 4 格、至尊模式 3 格（格子更大）、平板以上 8 格。要改格子長相只改這個檔案。
 */
export function MeGrid({ tiles, value, onChange, cols }: { tiles: MeTile[]; value: MeTileKey; onChange: (k: MeTileKey) => void; cols: number }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const gap = space.sm;
  const cell = w ? Math.floor((w - gap * (cols - 1)) / cols) : undefined;
  return (
    <View accessibilityRole="tablist" onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))} style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
      {tiles.map((t) => {
        const on = t.key === value;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${t.label}${t.note ? `，${t.note}` : ""}`}
            onPress={() => onChange(t.key)}
            style={({ pressed }) => ({
              width: cell ?? `${Math.floor(100 / cols) - 2}%`,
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
            <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "800", textAlign: "center" }}>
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
    </View>
  );
}
