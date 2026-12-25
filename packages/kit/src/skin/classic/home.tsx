/** 主畫面：小樹卡 → 接著看 → 今天三件事 → 一排一排的分色捷徑。平板和電腦分兩欄。 */
import { View } from "react-native";
import { useLayout } from "../../theme/layout.ts";
import { useTheme } from "../../theme/theme.tsx";
import { Card } from "../../ui/card.tsx";
import { Icon } from "../../ui/icon";
import { Press } from "../../ui/press";
import { ProgressBar } from "../../ui/progress.tsx";
import { Section } from "../../ui/section.tsx";
import { Text } from "../../ui/text.tsx";
import { useSkin } from "../skin.tsx";
import type { HomeProps, TreeState } from "../types.ts";
import { Tree } from "./tree.tsx";

export default function Home({ tree, onWater, now, today, shelves, extra }: HomeProps) {
  const { sp } = useTheme();
  const { split } = useLayout();
  const first = (
    <>
      {tree ? <TreeCard tree={tree} onWater={onWater} /> : null}
      {now}
    </>
  );
  return (
    <View style={{ gap: sp(14) }}>
      {extra}
      {split ? (
        <View style={{ flexDirection: "row", gap: sp(16), alignItems: "flex-start" }}>
          <View style={{ flex: 1.15, gap: sp(14) }}>{first}</View>
          <View style={{ flex: 1, gap: sp(14) }}>{today}</View>
        </View>
      ) : (
        <>
          {first}
          {today}
        </>
      )}
      {shelves.map((s) => (
        <Section key={s.key} title={s.title} icon={s.icon} tint={s.tint} count={s.count} href={s.href}>
          {s.children}
        </Section>
      ))}
    </View>
  );
}
function TreeCard({ tree, onWater }: { tree: TreeState; onWater: () => void }) {
  const { c, sp, sz } = useTheme();
  const { say } = useSkin();
  const left = Math.max(0, tree.goal - tree.minutes);
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
      <Tree stage={tree.stage} size={sz(84)} />
      <View style={{ flex: 1, gap: sp(6), minWidth: 0 }}>
        <Text variant="headline">今天看了 {tree.minutes} 分鐘</Text>
        <ProgressBar value={tree.goal ? tree.minutes / tree.goal : 0} color={c.gold} label="今天的目標" />
        <Text variant="caption" tone="muted">
          {left ? `再 ${left} 分鐘就達到今天的目標` : "今天的目標達成了"}
        </Text>
        <Press onPress={onWater} disabled={tree.watered} sound={false} style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: sz(42), paddingHorizontal: sp(14), borderRadius: 12, backgroundColor: tree.watered ? c.surfaceMuted : c.accent }}>
          <Icon name="water" size={20} color={tree.watered ? c.textMuted : c.textOnAccent} />
          <Text bold style={{ color: tree.watered ? c.textMuted : c.textOnAccent }}>
            {tree.watered ? say.watered : say.water}
          </Text>
        </Press>
      </View>
      <View style={{ alignItems: "center", justifyContent: "center", minWidth: sz(64), paddingVertical: sp(10), borderRadius: 12, backgroundColor: c.gold }}>
        <Text variant="display" style={{ color: c.goldText }}>
          {tree.streak}
        </Text>
        <Text variant="tiny" style={{ color: c.goldText }}>
          天連續
        </Text>
      </View>
    </Card>
  );
}
