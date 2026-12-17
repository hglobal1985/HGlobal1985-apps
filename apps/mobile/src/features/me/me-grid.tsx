import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon, type IconName } from "@/ui";

export type MeTileKey = "orders" | "lists" | "comments" | "learning" | "finished" | "stage" | "badges" | "locker" | "card" | "team" | "invite";
export type MeTile = { key: MeTileKey; label: string; icon: IconName; note: string; /** 這個人不能用的原因（有值＝格子照樣顯示、可以點，點了在下方說明為什麼不能用；杜杜龍 2026-12-12）。 */ lock?: string };
/** 所有格子的代碼與名稱（設定頁「『我』頁按鈕順序」、快捷按鈕共用；新增格子要加在這裡）。 */
export const ME_TILE_NAMES: { key: MeTileKey; label: string }[] = [
  { key: "team", label: "我的團隊" },
  { key: "locker", label: "LINE雲頻道" },
  { key: "lists", label: "我的最愛" },
  { key: "learning", label: "學習中" },
  { key: "comments", label: "留言" },
  { key: "orders", label: "報名紀錄" },
  { key: "finished", label: "已完成" },
  { key: "stage", label: "上台" },
  { key: "badges", label: "成就" },
  { key: "card", label: "我的名片" },
  { key: "invite", label: "邀請成果" },
];

/**
 * 「我」頁的宮格入口（杜杜龍 2026-12-07 選方案 3）：大格子＝圖示＋名稱＋小字數量，點一格就在下方切換內容、選中的格子綠框淡綠底。
 * 一列幾格：手機 4 格、至尊模式 3 格（格子更大）、平板以上 8 格。要改格子長相只改這個檔案。
 */
/** 宮格按鈕名稱換行（杜杜龍 2026-12-15）：開頭是英文單字（Line儲存櫃）＝單字一行、其餘第二行；否則第一行 2 個中文字、其餘第二行（報名／紀錄）。 */
export function tileLabel(label: string): string {
  const en = /^[A-Za-z]+雲?/.exec(label)?.[0]; // 「LINE雲頻道」＝LINE雲／頻道（杜杜龍 2026-12-17）
  if (en && en.length < label.length) return `${en}\n${label.slice(en.length)}`;
  return [...label].length > 2 ? `${[...label].slice(0, 2).join("")}\n${[...label].slice(2).join("")}` : label;
}
/** 每格至少這麼寬，名稱才排成一行（最長的「Line儲存櫃」約 90 點寬）。 */
const ONE_LINE_TILE_W = 130;
export function MeGrid({ tiles, value, onChange, cols, trailing, compact }: { /** 小按鈕（「其他功能」展開列用）：矮一點、圖示小一點，文字大小不變。 */ compact?: boolean; tiles: MeTile[]; value: MeTileKey; onChange: (k: MeTileKey) => void; cols: number; /** 第一列最右邊的窄欄（快捷按鈕列的小圖示鈕）。 */ trailing?: ReactNode }) {
  const { c } = useTheme();
  const gap = compact ? space.xs : space.sm;
  // 寬螢幕（平板、電腦橫式）每格夠寬時，名稱自動排成一行（杜杜龍 2026-12-16「四大按鈕文字自動變一列」）；手機維持兩行。
  const [rowW, setRowW] = useState(0);
  const oneLine = rowW > 0 && (rowW - (cols - 1) * gap) / cols >= ONE_LINE_TILE_W;
  // 一列一列排（杜杜龍 2026-12-07 回報格子突然從 4 格跳成 3 格）：不再「量寬度算格子寬」，畫面寬度怎麼變，一列都固定 cols 格。
  const rows: MeTile[][] = [];
  for (let i = 0; i < tiles.length; i += cols) rows.push(tiles.slice(i, i + cols));
  return (
    <View accessibilityRole="tablist" style={{ gap }} onLayout={(e) => setRowW(Math.floor(e.nativeEvent.layout.width))}>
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
                  minHeight: compact ? 64 : 92,
                  borderRadius: radius.md,
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? c.accent : c.border,
                  backgroundColor: on ? c.accentSoft : c.surface,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: compact ? 2 : 4,
                  paddingVertical: compact ? space.xs : space.sm,
                  paddingHorizontal: 2,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Icon name={t.icon} size={compact ? 20 : 28} color={c.accentText} />
                {/* 名稱固定兩行、不顯示數量：第一行 2 個中文字、其餘第二行；開頭是英文單字（LINE）就單字自己一行（杜杜龍 2026-12-15，見 tileLabel）。 */}
                <AppText variant="callout" numberOfLines={oneLine ? 1 : 2} style={{ fontWeight: "800", textAlign: "center", lineHeight: 18 }}>
                  {oneLine ? t.label : tileLabel(t.label)}
                </AppText>

              </Pressable>
            );
          })}
          {/* 最後一列不滿：補空位，格子大小跟上面一樣 */}
          {Array.from({ length: cols - row.length }, (_, i) => (
            <View key={`pad${i}`} style={{ flex: 1, flexBasis: 0 }} />
          ))}
          {ri === 0 ? trailing : null}
        </View>
      ))}
    </View>
  );
}
