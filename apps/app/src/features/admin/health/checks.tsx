/** 一排燈：每一件事一句話。有自己一頁的按了過去，沒有的捲到下面那一段。 */
import { go } from "@kit/layers";
import { Card, Icon, ListRow } from "@kit/ui";
import { useTheme } from "@kit/theme";
import type { Check } from "@shared/ops.ts";
import { Lamp } from "../parts/lamp.tsx";

export function Checks({ list, jump }: { list: Check[]; jump: (key: string) => void }) {
  const { c } = useTheme();
  return (
    <Card gap={0}>
      {list.map((x, i) => (
        <ListRow key={x.key} dense line={i < list.length - 1} leading={<Lamp state={x.state} />} title={x.label} subtitle={x.text} onPress={() => (x.link ? go(x.link) : jump(x.key === "play" ? "open" : x.key))} right={<Icon name={x.link ? "chevron-forward" : "chevron-down"} size={18} color={c.textMuted} />} />
      ))}
    </Card>
  );
}
