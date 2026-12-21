import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useBorderW } from "@/lib/elder-mode";
import { usePermPoint } from "@/lib/perm-point";
import { LoadingLadybug } from "./loading-ladybug";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { Icon, type IconName } from "./icon";
import { AppText } from "./text";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "cancel" | "dangerSolid" | "register" | "alertOutline";

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  iconNode,
  disabled,
  loading,
  fullWidth,
  sub,
}: {
  label: string;
  /** 第二行小字（杜杜龍 2026-12-12：報名鈕的費用與資格、審核中的「點擊查看」）：字縮小，按鈕高度不變。 */
  sub?: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  /** 自訂圖示（例如官方品牌標誌 LineLogo）；有給就取代 icon。 */
  iconNode?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
}) {
  const { c } = useTheme();
  const bw = useBorderW(1);
  // 功能權限模組（lib/perm-point.tsx）：設定功能頁裡的按鈕可以分配誰看得到；編輯模式點按鈕先問「設定權限／照常執行」。其他頁面沒有任何影響。
  // 「取消」類按鈕不參與（把取消藏起來沒有意義，編輯模式也不該連關面板都要問）。
  const perm = usePermPoint("btn", variant === "cancel" ? false : label);
  const look = {
    primary: { bg: c.accent, fg: c.textOnAccent, border: c.accent },
    secondary: { bg: c.surface, fg: c.text, border: c.border },
    ghost: { bg: "transparent", fg: c.accentText, border: "transparent" },
    danger: { bg: c.dangerSoft, fg: c.danger, border: c.dangerSoft },
    // 取消／關閉／放棄：紅色外框＋紅字＋不填色（杜杜龍 2026-11-19 全站統一）；儲存／確定一律用 primary（深綠）。
    cancel: { bg: "transparent", fg: c.danger, border: c.danger },
    // 危險動作的確認（刪除、移除…）：實心紅底白字。
    dangerSolid: { bg: c.dangerFill, fg: "#fff", border: c.dangerFill },
    // 報名課程（杜杜龍 2026-12-12：報名按鈕全部改紅色系）：實心紅底白字。
    register: { bg: c.dangerFill, fg: "#fff", border: c.dangerFill },
    // 提醒狀態（例如報名審核中，杜杜龍 2026-12-12）：紅色細框＋紅字，不填色。
    alertOutline: { bg: "transparent", fg: c.danger, border: c.danger },
  }[variant];
  const inactive = disabled || loading;
  if (perm.hidden) return null;
  return (
    <Pressable
      onPress={perm.ask ? () => perm.ask!(inactive ? undefined : onPress) : onPress}
      disabled={perm.ask ? false : inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: look.bg, borderColor: look.border, borderWidth: bw },
        fullWidth && { alignSelf: "stretch" },
        inactive && { opacity: 0.5 },
        perm.editing && { borderStyle: "dashed", borderWidth: 2, borderColor: c.warning },
        pressed && { opacity: 0.8 },
      ]}
    >
      <View style={styles.row}>
        {loading ? <LoadingLadybug size={28} /> : iconNode ? iconNode : icon ? <Icon name={icon} color={look.fg} size={18} /> : null}
        {sub ? (
          <View style={{ flexShrink: 1, alignItems: "center" }}>
            <AppText variant="headline" numberOfLines={1} style={{ color: look.fg, lineHeight: 20 }}>
              {label}
            </AppText>
            <AppText numberOfLines={1} style={{ color: look.fg, fontSize: 11, lineHeight: 13, opacity: 0.9 }}>
              {sub}
            </AppText>
          </View>
        ) : (
          <AppText variant="headline" numberOfLines={1} style={{ color: look.fg, flexShrink: 1 }}>
            {label}
          </AppText>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: minTouch,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  // maxWidth＋文字 flexShrink：標籤太長時在按鈕內以「…」截斷，不再超出按鈕兩側被切掉（2026-12-08 統計頁「登記這台裝置」按鈕）。
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, maxWidth: "100%" },
});
