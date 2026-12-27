/** 平板和電腦左邊的八個房間。平板直式放不下字，只留圖示。 */
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useViewer } from "@kit/session";
import { shadow, useTheme } from "@kit/theme";
import { AppMark, CountPill, Icon, Press, Text } from "@kit/ui";
import { TABS } from "@shared/routes.ts";
import { tabNow } from "@/shell/slots.ts";
import { ROOM_LOOK } from "./looks.ts";
import { roomAt, roomPath, roomsOf } from "./rooms.ts";
import { panel, roomCounts } from "./slots.ts";
import { leaveAdmin, toRoom } from "./to-room.ts";

/** 選單是不是放在左邊（平板、電腦）。這時上面有一條搜尋列，「找東西」和靜音鈕在那一條，不在每一頁的標題旁邊。 */
export const useRail = (): boolean => useWindowDimensions().width >= 600;
/** 這個寬度以上，圖示旁邊放得下字。 */
export const FULL_RAIL_MIN = 1100;
/** 左欄多寬。big＝字的倍數：平板的字比較大，「中心與活動」五個字才放得下。 */
export const railWidth = (w: number, big: number): number => (w >= FULL_RAIL_MIN ? Math.round(Math.max(226, 130 + 84 * big)) : 92);

export function Rail({ path, wide, width }: { path: string; wide: boolean; width: number }) {
  const { c, sz, sp } = useTheme();
  const safe = useSafeAreaInsets();
  const viewer = useViewer();
  const counts = roomCounts.use();
  const from = tabNow.use();
  const now = roomAt(path);
  const row = { flexDirection: "row", alignItems: "center", justifyContent: wide ? "flex-start" : "center", gap: sp(12), minHeight: sz(48), paddingHorizontal: wide ? sp(13) : 0, borderRadius: 15 } as const;
  return (
    <View style={{ width, paddingTop: safe.top + sp(16), paddingBottom: safe.bottom + sp(14), paddingLeft: safe.left + sp(12), paddingRight: sp(12) }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: wide ? "flex-start" : "center", gap: sp(11), paddingBottom: sp(16), paddingHorizontal: wide ? sp(6) : 0 }}>
        <AppMark size={40} />
        {wide ? (
          <Text variant="headline" lines={1}>
            管理中心
          </Text>
        ) : null}
      </View>
      <ScrollView {...({ dataSet: { scroll: "side" } } as object)} style={{ flex: 1 }} contentContainerStyle={{ gap: 4 }}>
        <View role="tablist" aria-orientation="vertical" style={{ gap: 4 }}>
          {roomsOf(viewer).map((r) => {
            const on = r.key === now;
            const n = counts[r.key];
            return (
              <Press key={r.key} role="tab" aria-selected={on} label={n ? `${r.label}，${n} 件` : r.label} squeeze="row" onPress={() => toRoom(roomPath(r.key), path)} style={{ ...row, backgroundColor: on ? c.surface : undefined, boxShadow: on ? shadow.card : undefined }}>
                <Icon name={ROOM_LOOK[r.key].on} size={23} color={on ? c.accentText : c.textMuted} />
                {wide ? (
                  <Text bold lines={1} tone={on ? "default" : "muted"} style={{ flex: 1 }}>
                    {r.label}
                  </Text>
                ) : null}
                {n ? <View style={wide ? null : { position: "absolute", right: 4, top: 3 }}><CountPill count={n} tone="danger" small /></View> : null}
              </Press>
            );
          })}
        </View>
      </ScrollView>
      <Press label="新增內容" sound="open" onPress={() => panel.set("add")} style={{ ...row, justifyContent: "center", backgroundColor: c.accent, marginTop: sp(8) }}>
        <Icon name="ph-plus-bold" size={21} color={c.textOnAccent} />
        {wide ? (
          <Text bold tone="onAccent">
            新增內容
          </Text>
        ) : null}
      </Press>
      <Press label="回前台" squeeze="row" onPress={() => leaveAdmin(TABS.find((t) => t.key === from)?.path ?? null)} style={{ ...row, marginTop: sp(4) }}>
        <Icon name="ph-arrow-u-up-left-bold" size={22} color={c.textMuted} />
        {wide ? (
          <Text bold tone="muted">
            回前台
          </Text>
        ) : null}
      </Press>
    </View>
  );
}
