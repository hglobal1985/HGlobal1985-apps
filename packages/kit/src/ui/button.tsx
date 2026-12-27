/** 按鈕。`<Button label="發布" onPress={save} loading={busy} />`；一頁最多一個 primary。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Spinner } from "./spinner";
import { Text } from "./text.tsx";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "cancel" | "dangerSolid" | "register" | "alertOutline";
export type ButtonProps = {
  label: string;
  /** 第二行小字（費用、資格）；按鈕高度不變。 */
  sub?: string;
  onPress?: () => void;
  href?: string;
  /**
   * primary 佈景的主色（儲存、確定）；secondary 白底有框；ghost 只有字；danger 淡紅底；cancel 紅框紅字（取消、放棄）；
   * dangerSolid 紅底白字（刪除）；register 紅底白字（報名）；alertOutline 紅框（審核中）。
   * 主色是紅的佈景（look.alarm＝line），danger、dangerSolid 自動改成白底紅框加驚嘆號：和主要按鈕靠形狀、圖示分，不是只靠顏色。
   */
  variant?: ButtonVariant;
  icon?: IconName;
  /** 自己畫的圖示（LINE 標誌）；給了就取代 icon。 */
  iconNode?: ReactNode;
  disabled?: boolean;
  /** 灰色不能按的原因，顯示在按鈕下面。不能用的功能不要藏起來。 */
  why?: string;
  loading?: boolean;
  /** 撐滿整列。 */
  fullWidth?: boolean;
  size?: "normal" | "small";
};

export function Button({ label, sub, onPress, href, variant = "primary", icon, iconNode, disabled, why, loading, fullWidth, size = "normal" }: ButtonProps) {
  const { c, look, sz, sp } = useTheme();
  const alarm = look.alarm === "line" && (variant === "danger" || variant === "dangerSolid");
  const mark = icon ?? (alarm && size === "normal" ? "alert-circle" : undefined);
  const plain: Record<ButtonVariant, [back: string, ink: string, line: string]> = {
    primary: [c.accent, c.textOnAccent, c.accent],
    secondary: [c.surface, c.text, c.border],
    ghost: ["transparent", c.accentText, "transparent"],
    danger: [c.dangerSoft, c.danger, c.dangerSoft],
    cancel: [c.surface, c.danger, c.danger],
    dangerSolid: [c.dangerFill, c.textOnAccent, c.dangerFill],
    register: [c.dangerFill, c.textOnAccent, c.dangerFill],
    alertOutline: ["transparent", c.danger, c.danger],
  };
  const paint = alarm ? ([c.surface, c.danger, c.danger] as const) : plain[variant];
  const off = !!disabled || !!why || !!loading;
  const small = size === "small";
  const btn = (
    <Press
      onPress={onPress}
      href={href}
      disabled={off}
      aria-disabled={off}
      aria-busy={!!loading}
      style={{
        minHeight: sz(small ? 40 : look.button.height),
        paddingHorizontal: sp(small ? 14 : 18),
        paddingVertical: 4,
        borderRadius: small ? Math.min(look.button.radius, 14) : look.button.radius,
        borderWidth: alarm ? 2 : 1,
        backgroundColor: paint[0],
        borderColor: paint[2],
        alignItems: "center",
        justifyContent: "center",
        alignSelf: fullWidth ? "stretch" : undefined,
        opacity: off && !loading ? 0.45 : 1,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(8), maxWidth: "100%" }}>
        {loading ? <Spinner size={20} color={paint[1]} /> : (iconNode ?? (mark ? <Icon name={mark} size={20} color={paint[1]} /> : null))}
        <View style={{ flexShrink: 1, alignItems: "center" }}>
          <Text variant="headline" lines={2} center style={{ color: paint[1], ...(small ? { fontSize: 15 } : sub ? { lineHeight: 20 } : null) }}>
            {label}
          </Text>
          {sub ? (
            <Text variant="tiny" lines={2} center style={{ color: paint[1], fontWeight: "400", opacity: 0.92 }}>
              {sub}
            </Text>
          ) : null}
        </View>
      </View>
    </Press>
  );
  if (!why) return btn;
  return (
    <View style={{ gap: 4, alignSelf: fullWidth ? "stretch" : undefined }}>
      {btn}
      <Text variant="caption" tone="muted" center>
        {why}
      </Text>
    </View>
  );
}
