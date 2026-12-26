/** 浮在下面的深色長條：選了幾個、接著要做什麼；正在改的時候寫做到第幾個。按「選了 3 個」看勾了哪些。 */
import { View } from "react-native";
import { shadow, useTheme } from "@kit/theme";
import { BottomSheet, Icon, IconButton, type IconName, LoadingRow, Press, ProgressBar, SheetRow, Text } from "@kit/ui";
import { useLook } from "./look.ts";
import type { Work } from "./run.ts";

export type ActKey = "move" | "who" | "tags" | "state";
const ACTS: { key: ActKey; label: string; icon: IconName }[] = [
  { key: "move", label: "移到", icon: "ph-folder-simple-bold" },
  { key: "who", label: "誰能看", icon: "ph-eye-bold" },
  { key: "tags", label: "標籤", icon: "ph-tag-bold" },
  { key: "state", label: "上下架", icon: "ph-tray-arrow-down-bold" },
];
export function PickBar({ n, work, onAct, onSee, onClear }: { n: number; work: Work | null; onAct: (k: ActKey) => void; onSee: () => void; onClear: () => void }) {
  const { c, sz, sp } = useTheme();
  const white = { color: c.onInk };
  const many = `${n.toLocaleString("en-US")} 個`;
  return (
    <View {...({ dataSet: { in: "up" } } as object)} style={{ alignSelf: "center", width: "100%", maxWidth: 560, minHeight: sz(68), flexDirection: "row", alignItems: "center", backgroundColor: c.ink, borderRadius: 22, paddingLeft: sp(4), paddingRight: sp(6), boxShadow: shadow.float }}>
      {work ? (
        <View style={{ flex: 1, gap: 8, paddingHorizontal: sp(14) }}>
          <Text bold style={white}>
            正在改 {work.done.toLocaleString("en-US")}／{work.all.toLocaleString("en-US")}
          </Text>
          <ProgressBar value={work.all ? work.done / work.all : 0} />
        </View>
      ) : (
        <>
          <IconButton icon="ph-x-bold" size={18} color={c.onInk} label="不選了" onPress={onClear} />
          <Press label={`選了 ${many}，看勾了哪些`} onPress={onSee} style={{ flex: 1, minWidth: 0, minHeight: sz(56), justifyContent: "center" }}>
            <Text bold lines={1} style={white}>
              {n > 99 ? many : `選了 ${many}`}
            </Text>
          </Press>
          {ACTS.map((a) => (
            <Press key={a.key} onPress={() => onAct(a.key)} style={{ minWidth: sz(54), minHeight: sz(56), alignItems: "center", justifyContent: "center", gap: 3 }}>
              <Icon name={a.icon} size={22} color={c.onInk} />
              <Text variant="tiny" lines={1} style={white}>
                {a.label}
              </Text>
            </Press>
          ))}
        </>
      )}
    </View>
  );
}
/** 勾了哪些：按一下就不選。 */
export function PickedSheet({ ids, onDrop, onClose }: { ids: readonly string[]; onDrop: (id: string) => void; onClose: () => void }) {
  const look = useLook(ids);
  return (
    <BottomSheet title={`選了 ${ids.length} 個`} subtitle="按一下就不選" onClose={onClose}>
      {look ? look.names.map((x) => <SheetRow key={x.id} title={x.title} right={<Icon name="ph-x-bold" size={18} />} onPress={() => onDrop(x.id)} />) : <LoadingRow />}
      {look && ids.length > look.names.length ? <Text tone="muted">還有 {ids.length - look.names.length} 個沒有列出來。</Text> : null}
    </BottomSheet>
  );
}
