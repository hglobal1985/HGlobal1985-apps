/** 分區的抽屜磚：首頁最下面的捷徑、找課頁共用同一種長相。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import { HEAD_LOOK } from "./looks.ts";

type Head = { key: HeadKey; title: string; count: number | null; /** 新加進來幾個。 */ fresh?: number };
/** href＝按了去那一頁；onPress＝在原地展開。 */
export function HeadTile({ head: h, href, onPress, fill }: { head: Head; href?: string; onPress?: () => void; /** 同一排一樣高。 */ fill?: boolean }) {
  const { c, tint, sz, sp } = useTheme();
  const look = HEAD_LOOK[h.key];
  const ink = tint(look.tint);
  return (
    <Press
      href={href}
      onPress={onPress}
      aria-expanded={onPress ? false : undefined}
      squeeze="row"
      style={{ flexGrow: fill ? 1 : undefined, flexDirection: "row", alignItems: "center", gap: sp(9), minHeight: sz(60), paddingHorizontal: sp(12), borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderBottomWidth: 3, borderBottomColor: ink }}
    >
      <View {...({ dataSet: { fly: h.key } } as object)}>
        <Icon name={look.icon} size={25} color={ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold lines={2} style={{ color: ink }}>
          {h.title}
        </Text>
        {h.count ? (
          <Text variant="caption" tone="muted">
            {h.count.toLocaleString("en-US")} 個
            {h.fresh ? (
              <Text variant="caption" bold tone="danger">
                ・新 {h.fresh}
              </Text>
            ) : null}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}
