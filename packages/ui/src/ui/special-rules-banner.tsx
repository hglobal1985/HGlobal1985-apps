import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { CollapseToggle } from "./collapse-toggle";
import { Icon } from "./icon";
import { AppText } from "./text";

/**
 * 【本卡特殊規則橫幅：全站唯一模組】（杜杜龍 2026-12-09）
 * 編輯面板／設定頁的**第一行**，亮橘色（設計規範 warning／warningSoft）橫幅「本卡特殊規則（N 條）」，點一下展開看這張卡和別張卡不一樣的地方、只屬於這張卡這一頁的專用規則。
 * - 只有這張卡真的有特殊規則才顯示（rules 是空的就不顯示）。課程卡、清單卡、中心卡、系列卡…都比照辦理，規則內容寫在 `features/special-rules.ts`。
 * - 只是單純顯示，沒有任何可以改的按鈕；預設收起。
 */
export function SpecialRulesBanner({ rules, title = "本卡特殊規則" }: { rules: readonly string[]; title?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  if (!rules.length) return null;
  const label = `${title}（${rules.length} 條）`;
  return (
    <View style={[styles.box, { borderColor: c.warning, backgroundColor: c.surface }]}>
      {/* 標題整塊可點（展開／收起）；右邊的「展開／收起」鈕另外一顆，不包在標題按鈕裡（網頁的按鈕不能套按鈕） */}
      <View style={[styles.head, { backgroundColor: c.warningSoft }]}>
        <View style={[styles.bar, { backgroundColor: c.warning }]} />
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={label} onPress={() => setOpen((v) => !v)} style={styles.title}>
          <Icon name="star" size={20} color={c.warning} />
          <AppText variant="headline" accessibilityRole="header" style={{ color: c.warning, fontWeight: "800", flex: 1 }}>
            {label}
          </AppText>
        </Pressable>
        <CollapseToggle open={open} onPress={() => setOpen((v) => !v)} label={title} />
      </View>
      {open ? (
        <View style={styles.body}>
          {rules.map((r, i) => (
            <View key={i} style={styles.row}>
              <AppText variant="callout" style={{ color: c.warning, fontWeight: "800", minWidth: 22 }}>
                {i + 1}.
              </AppText>
              <AppText variant="callout" style={{ flex: 1 }}>
                {r}
              </AppText>
            </View>
          ))}
          <AppText variant="caption" tone="muted">
            這裡只顯示說明，不能在這裡修改。
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 2, borderRadius: radius.md, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingRight: space.md, minHeight: 48 },
  bar: { width: 6, alignSelf: "stretch" },
  title: { flex: 1, flexDirection: "row", alignItems: "center", gap: space.sm, alignSelf: "stretch" },
  body: { padding: space.md, gap: space.sm },
  row: { flexDirection: "row", gap: space.xs },
});
