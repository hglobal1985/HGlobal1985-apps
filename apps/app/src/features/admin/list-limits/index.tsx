/** 清單份數：每個人一開始可以建立幾份「我的最愛」清單；拿到哪些徽章可以多幾份。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Card, FormBlock, IconButton, Select, SkeletonRows, Stepper, Text } from "@kit/ui";
import type { ListLimits } from "@shared/settings/walk.ts";
import type { AdminBadge } from "@shared/walk/badge.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";

export default function ListLimitsPage() {
  return (
    <SettingPage<ListLimits> code="list-limits">
      {(v, set) => (
        <Cols
          left={
            <FormBlock title="一開始可以建立幾份" hint="已經建立的不會因為調少就不見，只是不能再新增。">
              <Stepper name="一開始可以建立幾份" value={v.base} min={0} max={50} unit="份" onChange={(base) => set({ base })} />
            </FormBlock>
          }
          right={<More v={v} set={set} />}
        />
      )}
    </SettingPage>
  );
}
function More({ v, set }: { v: ListLimits; set: (x: Partial<ListLimits>) => void }) {
  const { sp } = useTheme();
  const { data } = useApi<{ items: AdminBadge[] }>("/admin/badges");
  if (!data) return <SkeletonRows />;
  const by = new Map(data.items.map((x) => [x.id, x]));
  const rest = data.items.filter((x) => x.active && !v.more.some((m) => m.badge === x.id));
  const all = v.base + v.more.reduce((n, x) => n + x.add, 0);
  return (
    <FormBlock title="拿到徽章再多幾份" hint={`全部都拿到，最多可以有 ${all} 份。會員在「我的最愛」看得到還差哪幾枚。`}>
      {v.more.map((x) => {
        const b = by.get(x.badge);
        const name = b?.title ?? "已經刪除的徽章";
        return (
          <Card key={x.badge} gap={6}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text bold>{name}</Text>
                {b?.about ? (
                  <Text variant="caption" tone="muted">
                    {b.about}
                  </Text>
                ) : null}
              </View>
              <IconButton icon="trash-outline" danger label={`拿掉「${name}」`} onPress={() => set({ more: v.more.filter((m) => m.badge !== x.badge) })} />
            </View>
            <Stepper name={`拿到「${name}」多幾份`} value={x.add} min={1} max={50} say={(n) => `多 ${n} 份`} onChange={(add) => set({ more: v.more.map((m) => (m.badge === x.badge ? { ...m, add } : m)) })} />
          </Card>
        );
      })}
      {rest.length ? <Select label="加一枚徽章" placeholder="選哪一枚" value={null} onChange={(badge) => badge && set({ more: [...v.more, { badge, add: 1 }] })} options={rest.map((x) => ({ key: x.id, label: x.title }))} /> : null}
    </FormBlock>
  );
}
