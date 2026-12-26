/** 常用的後台頁：一顆一顆的捷徑，最常用的在前面。放在「全部」最上面和「找東西」。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { shadow, useTheme } from "@kit/theme";
import { Icon, type IconName, Press, Text } from "@kit/ui";
import type { OftenPages } from "@shared/admin.ts";
import { pageOf, type AdminPage } from "@shared/pages/index.ts";
import { ROOM_LOOK } from "./looks.ts";

/** 這一頁的圖示和顏色：自己沒有圖示就用房間的。 */
export const pageLook = (p: AdminPage) => ({ icon: (p.icon as IconName | undefined) ?? ROOM_LOOK[p.room].on, tint: ROOM_LOOK[p.room].tint });

export function Often({ max = 6, onGo }: { max?: number; /** 按了以後（先關面板）。 */ onGo?: (path: string) => void }) {
  const { c, sz, sp, tint } = useTheme();
  const { data } = useApi<OftenPages>("/admin/often", { fresh: 60 });
  const list = (data?.codes ?? []).flatMap((code) => pageOf(code) ?? []).slice(0, max);
  if (!list.length) return null;
  return (
    <View style={{ gap: sp(8) }}>
      <Text variant="callout" bold tone="muted">
        你常用的
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {list.map((p) => {
          const look = pageLook(p);
          return (
            <Press key={p.code} label={p.title} onPress={() => (onGo ? onGo(p.path) : go(p.path))} style={{ minHeight: sz(48), flexDirection: "row", alignItems: "center", gap: sp(8), paddingHorizontal: sp(14), borderRadius: 999, backgroundColor: c.surface, boxShadow: shadow.card }}>
              <Icon name={look.icon} size={20} color={tint(look.tint)} />
              <Text bold lines={1}>
                {p.title}
              </Text>
            </Press>
          );
        })}
      </View>
    </View>
  );
}
