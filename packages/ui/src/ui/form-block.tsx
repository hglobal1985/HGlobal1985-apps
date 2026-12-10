import { createContext, useContext, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { usePermPoint } from "@/lib/perm-point";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText } from "./text";
import { CollapseToggle } from "./collapse-toggle";

const SettingsCtx = createContext(false);

/**
 * 【設定面板的區塊：全站唯一模組】（杜杜龍 2026-12-09：所有設定功能的區塊都要「標題＋收起／展開」，預設收起，比照課程卡基本資料的編輯模式）
 * 把設定面板的內容包在 `SettingsBlocks` 裡，裡面的每個 `FormBlock` 都自動變成「預設收起、標題右邊有展開／收起鈕」；
 * 個別區塊要一直展開，寫 `collapsible={false}`。新增任何設定面板一律用它，不要自己做收合。
 */
export function SettingsBlocks({ children }: { children?: ReactNode }) {
  return <SettingsCtx.Provider value>{children}</SettingsCtx.Provider>;
}

/**
 * 表單區塊（杜杜龍 2026-11-18：所有區塊的標題要明顯區隔）：淡綠標題列（左邊一條深綠粗線）＋框起來的內容。
 * 編輯面板裡「分類、品牌、系列、建立單位…」每一組都用它，標題一眼可辨。
 */
export function FormBlock({ title, hint, children, collapsible: given, defaultOpen }: { title: string; hint?: string; children: ReactNode; /** 有傳＝預設收起，標題右側有展開／收起鈕（杜杜龍 2026-11-19）。沒傳＝看外層有沒有包 `SettingsBlocks`。 */ collapsible?: boolean; /** 可收起的區塊一開始就展開（例如新增教材時的「外部連結」；杜杜龍 2026-12-10）。 */ defaultOpen?: boolean }) {
  const { c } = useTheme();
  const inSettings = useContext(SettingsCtx);
  const collapsible = given ?? inSettings;
  const [open, setOpen] = useState(!collapsible || !!defaultOpen);
  // 功能權限模組（lib/perm-point.tsx）：設定功能頁裡的子標題區塊可以分配誰看得到。
  const perm = usePermPoint("block", title);
  if (perm.hidden) return null;
  return (
    <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surface }]}>
      {perm.marker ? <View style={{ padding: space.xs }}>{perm.marker}</View> : null}
      <View style={[styles.head, { backgroundColor: c.accentSoft }]}>
        <View style={[styles.bar, { backgroundColor: c.accent }]} />
        <AppText variant="headline" accessibilityRole="header" style={{ color: c.accentText, fontWeight: "800", flex: 1 }}>
          {title}
        </AppText>
        {collapsible ? <CollapseToggle open={open} onPress={() => setOpen((v) => !v)} label={title} /> : null}
      </View>
      {open ? <View style={styles.body}>
        {hint ? (
          <AppText variant="caption" tone="muted">
            {hint}
          </AppText>
        ) : null}
        {children}
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingRight: space.md, minHeight: 40 },
  bar: { width: 6, alignSelf: "stretch" },
  body: { padding: space.md, gap: space.sm },
});
