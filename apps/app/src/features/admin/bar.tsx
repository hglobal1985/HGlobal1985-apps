/** 手機下面五格：今天、內容、＋、人、全部。 */
import { View } from "react-native";
import { shadow, useTheme, z } from "@kit/theme";
import { CountPill, Icon, Press, Text, type IconName } from "@kit/ui";
import { ROOM_LOOK } from "./looks.ts";
import { cellAt } from "./rooms.ts";
import { panel, roomCounts } from "./slots.ts";
import { toRoom } from "./to-room.ts";

const CELLS: { key: "today" | "content" | "people" | "all"; label: string; icon: IconName; on: IconName; path: string }[] = [
  { key: "today", label: "今天", ...ROOM_LOOK.today, path: "/admin" },
  { key: "content", label: "內容", ...ROOM_LOOK.content, path: "/admin/content" },
  { key: "people", label: "人", ...ROOM_LOOK.people, path: "/admin/people" },
  { key: "all", label: "全部", icon: "ph-squares-four", on: "ph-squares-four-fill", path: "/admin/all" },
];
export function AdminBar({ path, height }: { path: string; height: number }) {
  const { c, sz } = useTheme();
  const counts = roomCounts.use();
  const now = cellAt(path);
  const cell = ({ key, label, icon, on, path: to }: (typeof CELLS)[number]) => {
    const lit = key === now;
    const n = key === "all" ? 0 : (counts[key] ?? 0);
    return (
      <Press key={key} role="tab" aria-selected={lit} label={n ? `${label}，${n} 件` : label} onPress={() => toRoom(to, path)} style={{ flex: 1, height: sz(74), alignItems: "center", justifyContent: "center", gap: 4 }}>
        <Icon name={lit ? on : icon} size={27} color={lit ? c.accentText : c.textMuted} />
        <Text variant="tiny" lines={1} style={{ color: lit ? c.accentText : c.textMuted }}>
          {label}
        </Text>
        {n ? (
          <View style={{ position: "absolute", top: 10, left: "50%", marginLeft: 6 }}>
            <CountPill count={n} tone="danger" small />
          </View>
        ) : null}
      </Press>
    );
  };
  return (
    <View role="tablist" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height, zIndex: z.nav, flexDirection: "row", paddingHorizontal: 8, backgroundColor: c.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, boxShadow: shadow.nav }}>
      {CELLS.slice(0, 2).map(cell)}
      <View style={{ flex: 1, alignItems: "center" }}>
        <Press label="新增內容" sound="open" onPress={() => panel.set("add")} style={{ width: sz(58), height: sz(58), marginTop: -14, borderRadius: 22, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", boxShadow: shadow.float }}>
          <Icon name="ph-plus-bold" size={28} color={c.textOnAccent} />
        </Press>
      </View>
      {CELLS.slice(2).map(cell)}
    </View>
  );
}
