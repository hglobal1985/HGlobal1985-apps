/** 只有圖示的按鈕（至少 48×48）。label 一定要給：看不到畫面的人靠它知道這是什麼。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { CountPill } from "./count-pill.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";

export type IconButtonProps = {
  icon: IconName;
  label: string;
  onPress?: () => void;
  href?: string;
  disabled?: boolean;
  /** 紅色（刪除）。 */
  danger?: boolean;
  color?: string;
  size?: number;
  /** plain 只有圖示（預設）；soft 淡底圓角；solid 深綠底。 */
  look?: "plain" | "soft" | "solid";
  /** 右上角的紅色數字。 */
  badge?: number;
  /** 不跟著字一起放大（還是至少 48）：同一列很擠的地方用。 */
  fixed?: boolean;
};
export function IconButton({ icon, label, onPress, href, disabled, danger, color, size = 24, look = "plain", badge, fixed }: IconButtonProps) {
  const { c, sz } = useTheme();
  const box = fixed ? Math.max(48, size + 20) : sz(Math.max(48, size + 20));
  const ink = color ?? (danger ? c.danger : look === "solid" ? c.textOnAccent : c.text);
  return (
    <Press
      label={badge ? `${label}，${badge} 則新的` : label}
      onPress={onPress}
      href={href}
      disabled={disabled}
      style={{ width: box, height: box, borderRadius: sz(14), alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : 1, backgroundColor: look === "soft" ? c.surfaceMuted : look === "solid" ? c.accent : undefined }}
    >
      <Icon name={icon} size={size} fixed={fixed} color={ink} />
      {badge ? (
        <View style={{ position: "absolute", top: 4, right: 4 }}>
          <CountPill count={badge} tone="danger" small />
        </View>
      ) : null}
    </Press>
  );
}
