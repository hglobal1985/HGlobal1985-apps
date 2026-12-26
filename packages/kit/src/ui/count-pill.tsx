/** 數量膠囊：清單標題旁的「12」、未讀的紅色數字。超過 99 顯示 99+。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Text } from "./text.tsx";

export function CountPill({ count, tone = "muted", small }: { count: number | string | null | undefined; /** muted 灰底（預設）；danger 紅底白字（未讀）；plain 白底紅字（放在紅色上面的未讀）；accent 淡綠底。 */ tone?: "muted" | "danger" | "plain" | "accent"; small?: boolean }) {
  const { c, sz } = useTheme();
  const news = tone === "danger" || tone === "plain";
  if (count === null || count === undefined || count === "" || (news && count === 0)) return null;
  const [bg, fg] = tone === "danger" ? [c.dangerFill, c.textOnAccent] : tone === "plain" ? [c.textOnAccent, c.dangerFill] : tone === "accent" ? [c.accentSoft, c.accentText] : [c.surfaceMuted, c.textMuted];
  const h = sz(small ? 18 : 24);
  return (
    <View style={{ minWidth: h, height: h, borderRadius: h, paddingHorizontal: small ? 5 : 8, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <Text variant="tiny" lines={1} style={{ color: fg, ...(small ? { fontSize: 11, lineHeight: 14 } : null) }}>
        {typeof count === "number" && news && count > 99 ? "99+" : typeof count === "number" ? count.toLocaleString("en-US") : count}
      </Text>
    </View>
  );
}
