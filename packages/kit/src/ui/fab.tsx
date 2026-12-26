/** 右下角的綠色按鈕（上傳、新增一律放這裡）：`<Screen fab={<Fab label="海報" onPress={add} />}>`。 */
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export function Fab({ label, icon = "add", onPress, href, say = `新增${label}` }: { /** 兩到四個字，寫在＋旁邊。 */ label: string; icon?: IconName; onPress?: () => void; href?: string; /** 念給看不到的人聽的完整說法。 */ say?: string }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press
      label={say}
      onPress={onPress}
      href={href}
      style={{ flexDirection: "row", alignItems: "center", gap: sp(4), minHeight: sz(56), paddingLeft: sp(14), paddingRight: sp(18), borderRadius: 999, backgroundColor: c.accent, boxShadow: shadow.float }}
    >
      <Icon name={icon} size={26} color={c.textOnAccent} />
      <Text variant="headline" style={{ color: c.textOnAccent }}>
        {label}
      </Text>
    </Press>
  );
}
