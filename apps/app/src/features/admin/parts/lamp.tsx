/** 一盞燈：顏色之外一定有不一樣的圖示，分不出顏色的人也看得懂。 */
import { useTheme } from "@kit/theme";
import { Icon, type IconName } from "@kit/ui";
import type { Light } from "@shared/ops.ts";

const LOOK: Record<Light, { icon: IconName; ink: "success" | "warning" | "danger" | "textMuted"; say: string }> = {
  ok: { icon: "checkmark-circle", ink: "success", say: "正常" },
  warn: { icon: "alert-circle", ink: "warning", say: "看一下" },
  bad: { icon: "close-circle", ink: "danger", say: "有問題" },
  unknown: { icon: "help-circle", ink: "textMuted", say: "還不知道" },
};
export const lampSay = (s: Light): string => LOOK[s].say;
export function Lamp({ state, size = 24 }: { state: Light; size?: number }) {
  const { c } = useTheme();
  const l = LOOK[state];
  return <Icon name={l.icon} size={size} color={c[l.ink]} label={l.say} />;
}
