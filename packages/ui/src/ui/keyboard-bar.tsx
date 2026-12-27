import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dismissKeyboard, keyboardHeight, useKeyboardOpen, useTopKeyboardOwner, type KeyboardActions } from "@/lib/keyboard";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { Button } from "./button";
import { AppText } from "./text";

/**
 * 鍵盤上方那一列（杜杜龍 2026-12-13「第5款＋第3款」，規則見 docs/old-rules/ui-modules.md「鍵盤收起」）。
 * - `KeyboardDismissButton`：中間那顆淡綠底、深綠框的「⌄ 收鍵盤」（寬一點，和儲存之間留空隙，避免想收鍵盤卻按到儲存）。
 * - `KeyboardActionRow`：「取消｜⌄｜儲存」一整列。
 * - `KeyboardBarHost`：全站只放一個（App 最外層）：鍵盤打開時，負責的元件不是自己畫的，就浮在鍵盤正上方畫這一列；
 *   沒有人負責（搜尋框、登入欄位…）就只畫一條靠右的「⌄ 收起鍵盤」。
 */
export function KeyboardDismissButton({ compact = false }: { compact?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="收起鍵盤"
      onPress={dismissKeyboard}
      hitSlop={4}
      style={({ pressed }) => [compact ? styles.midCompact : styles.mid, { borderColor: c.accent, backgroundColor: c.accentSoft, opacity: pressed ? 0.7 : 1 }]}
    >
      <Ionicons name="chevron-down" size={compact ? 22 : 24} color={c.accentText} />
      {compact ? null : (
        <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700", fontSize: 11, lineHeight: 13 }}>
          收鍵盤
        </AppText>
      )}
    </Pressable>
  );
}

/** 「取消｜⌄ 收鍵盤｜儲存」一整列（取消在左紅框、儲存在右深綠，和面板原本的按鈕一樣）。 */
export function KeyboardActionRow({ actions }: { actions: KeyboardActions }) {
  const run = (fn: () => void) => () => {
    dismissKeyboard();
    fn();
  };
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>{actions.cancel ? <Button variant="cancel" label={actions.cancel.label} fullWidth disabled={actions.cancel.disabled} onPress={run(actions.cancel.onPress)} /> : null}</View>
      <KeyboardDismissButton />
      <View style={{ flex: 1 }}>
        {actions.save ? <Button label={actions.save.label} icon="save-outline" fullWidth disabled={actions.save.disabled} loading={actions.save.loading} onPress={run(actions.save.onPress)} /> : null}
      </View>
    </View>
  );
}

/** 只有「⌄ 收起鍵盤」的一條（靠右的綠色膠囊）。上拉面板沒有取消／儲存時畫在面板最下面，其他地方浮在鍵盤上方。 */
export function KeyboardDismissStrip() {
  const { c } = useTheme();
  return (
    <View style={styles.strip}>
      <Pressable accessibilityRole="button" accessibilityLabel="收起鍵盤" onPress={dismissKeyboard} hitSlop={6} style={({ pressed }) => [styles.pill, { backgroundColor: c.accent, opacity: pressed ? 0.75 : 1 }]}>
        <Ionicons name="chevron-down" size={20} color={c.textOnAccent} />
        <AppText style={{ color: c.textOnAccent, fontWeight: "700" }}>收起鍵盤</AppText>
      </Pressable>
    </View>
  );
}

/** 網頁：鍵盤上緣到整頁最下面的距離（這一列要往上抬這麼多，才會貼在鍵盤正上方）。 */
function useKeyboardLift(on: boolean): number {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    if (!on || Platform.OS !== "web" || typeof window === "undefined") return;
    const vv = window.visualViewport;
    const update = () => setLift(vv ? Math.max(0, Math.round(window.innerHeight - vv.offsetTop - vv.height)) : 0);
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [on]);
  return Platform.OS === "web" ? lift : Platform.OS === "ios" ? keyboardHeight() : 0;
}

export function KeyboardBarHost() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardOpen();
  const top = useTopKeyboardOwner();
  const show = kb && !top?.inline;
  const lift = useKeyboardLift(show);
  if (!show) return null;
  const actions = top?.actions;
  const node = (
    <View
      // data-keep-keyboard：點這一列的空白處不算「點空白處收鍵盤」
      {...(Platform.OS === "web" ? ({ dataSet: { keepKeyboard: "1" } } as object) : {})}
      style={[
        styles.host,
        Platform.OS === "web" ? ({ position: "fixed", zIndex: 2147483000 } as object) : null,
        { bottom: lift, backgroundColor: c.surface, borderTopColor: c.border, paddingLeft: space.md + insets.left, paddingRight: space.md + insets.right },
      ]}
    >
      {actions && (actions.cancel || actions.save) ? <KeyboardActionRow actions={actions} /> : <KeyboardDismissStrip />}
    </View>
  );
  if (Platform.OS === "web" && typeof document !== "undefined") {
    // 浮在所有面板（包含至尊模式的整頁面板）上面：直接放到網頁最外層。
    return createPortal(node, document.body);
  }
  return node;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", gap: space.md },
  mid: { width: 76, minHeight: 48, borderWidth: 2, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingVertical: 2 },
  midCompact: { width: 44, minHeight: 44, borderWidth: 2, borderRadius: 12, alignItems: "center", justifyContent: "center", alignSelf: "flex-end" },
  strip: { flexDirection: "row", justifyContent: "flex-end" },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 18, borderRadius: 999 },
  host: { position: "absolute", left: 0, right: 0, paddingVertical: space.sm, borderTopWidth: 1 },
});
