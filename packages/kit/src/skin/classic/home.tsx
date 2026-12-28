/** 主畫面：佈景的封面（有的話，一定在最上面第一列，杜杜龍 2026-12-28）→ 小樹卡 → 接著看 → 今天三件事 → 一排一排的課。平板和電腦分兩欄。 */
import type { ReactNode } from "react";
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
import { Tree } from "../tree.tsx";

export default function Home(p: HomeProps) {
  return <HomeView {...p} />;
}
/** 別款佈景可以加的裝飾：scene 小樹卡的背景、ink 背景上的字什麼顏色、cover 這一款的封面（最上面第一列）。 */
export type HomeDeco = { scene?: ReactNode; ink?: string; cover?: ReactNode };
export function HomeView({ tree, onWater, onTree, now, today, more, shelves, extra, scene, ink, cover }: HomeProps & HomeDeco) {
  const { sp } = useTheme();
  const { split } = useLayout();
  const first = (
    <>
      {tree ? <TreeCard tree={tree} onWater={onWater} onTree={onTree} scene={scene} ink={ink} /> : null}
      {now}
    </>
  );
  return (
    <View style={{ gap: sp(14) }}>
      {cover}
      {extra}
      {split ? (
        <View style={{ flexDirection: "row", gap: sp(16), alignItems: "flex-start" }}>
          {/* 沒有「接著看」時左邊會空一大塊：把其他小卡放過去。 */}
          <View style={{ flex: 1.15, gap: sp(14) }}>
            {first}
            {now ? null : more}
          </View>
          <View style={{ flex: 1, gap: sp(14) }}>
            {today}
            {now ? more : null}
          </View>
        </View>
      ) : (
        <>
          {first}
          {today}
          {more}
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
function TreeCard({ tree, onWater, onTree, scene, ink: over }: { tree: TreeState; onWater: () => void; onTree?: () => void } & Pick<HomeDeco, "scene" | "ink">) {
  const { c, sp, sz } = useTheme();
  const { say } = useSkin();
  const left = Math.max(0, tree.goal - tree.minutes);
  const ink = tree.watered ? c.accentText : c.textOnAccent;
  const light = over ? { color: over } : null;
  return (
    <Card style={{ flexDirection: "row", alignItems: "center", gap: sp(12), overflow: scene ? "hidden" : undefined }}>
      {scene}
      <Press onPress={onTree} disabled={!onTree} label="我的小樹">
        <Tree stage={tree.stage} size={sz(88)} />
      </Press>
      <View style={{ flex: 1, gap: sp(7), minWidth: 0 }}>
        <Text variant="headline" style={light}>今天看了 {tree.minutes} 分鐘</Text>
        <ProgressBar value={tree.goal ? tree.minutes / tree.goal : 0} label="今天的目標" {...(scene ? { color: c.gold } : {})} />
        <Text variant="caption" tone="muted" style={light}>
          {left ? `再 ${left} 分鐘就達到今天的目標` : "今天的目標達成了"}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "stretch", justifyContent: "space-between", gap: sp(8) }}>
          <Press onPress={onWater} disabled={tree.watered} sound={false} style={{ flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: sz(44), paddingHorizontal: sp(13), borderRadius: 12, backgroundColor: tree.watered ? c.accentSoft : c.accent }}>
            <Icon name={tree.watered ? "checkmark-circle" : "water"} size={20} color={ink} />
            <Text bold style={{ color: ink, flexShrink: 1 }}>
              {tree.watered ? say.watered : say.water}
            </Text>
          </Press>
          <Press onPress={onTree} disabled={!onTree} label={`連續 ${tree.streak} 天`} style={{ alignItems: "center", justifyContent: "center", minWidth: sz(58), paddingHorizontal: sp(8), borderRadius: 12, backgroundColor: c.gold }}>
            <Text bold style={{ color: c.goldText, fontSize: 20, lineHeight: 23 }}>
              {tree.streak}
            </Text>
            <Text variant="tiny" style={{ color: c.goldText }}>
              天連續
            </Text>
          </Press>
        </View>
      </View>
    </Card>
  );
}
