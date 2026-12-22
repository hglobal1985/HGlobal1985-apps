import { SkinHost } from "@/features/skin/use-skin";
import { ClassicSkin } from "@/features/reel-rec/skins/classic";
import { HundredSkin } from "@/features/reel-rec/skins/hundred";
import { useStudio, type Studio } from "@/features/reel-rec/use-studio";
import { EmptyState, ErrorView, LoadingView, Screen } from "@/ui";

/**
 * 設定 › 全站設定 › 短影音推薦（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md）：三種身分各看到什麼。
 * 畫面有兩種樣式（原本樣式／百格盤），在「設定 › 介面樣式」切換；資料與草稿都在 useStudio，換樣式不影響。
 */
export default function ReelsRecScreen() {
  const s = useStudio();
  if (!s.can) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用" /></Screen>;
  if (!s.doc || !s.plans) return <Screen header={false}>{s.error ? <ErrorView message={s.error} onRetry={s.reload} /> : <LoadingView />}</Screen>;
  return <SkinHost surface="reels-rec" skins={{ classic: ClassicSkin, hundred: HundredSkin }} data={s as Studio} />;
}
