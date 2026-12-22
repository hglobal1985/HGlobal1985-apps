import { SkinHost } from "@/features/skin/use-skin";
import { ClassicStats } from "@/features/reel-stats/skins/classic";
import { StorySkin } from "@/features/reel-stats/skins/story";
import { useStats, type Stats } from "@/features/reel-stats/use-stats";
import { EmptyState, ErrorView, LoadingView, Screen } from "@/ui";

/** 設定 › 全站設定 › 短影音成效（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）：最常滑走、最多人看完等統計。兩種樣式在「設定 › 介面樣式」切換。 */
export default function ReelsStatsScreen() {
  const s = useStats();
  if (!s.can) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" /></Screen>;
  if (!s.view) return <Screen header={false}>{s.error ? <ErrorView message={s.error} onRetry={s.reload} /> : <LoadingView />}</Screen>;
  return <SkinHost surface="reels-stats" skins={{ classic: ClassicStats, story: StorySkin }} data={s as Stats} />;
}
