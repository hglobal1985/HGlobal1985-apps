import { canUseSuperPage } from "@/features/perm/access";
import { ReelLab } from "@/features/source-lab/reel-lab";
import { useSession } from "@/state/session";
import { EmptyState, Screen } from "@/ui";

/** 影片來源測試 › 用短影音畫面試播（杜杜龍 2026-12-23）；權限和「影片來源測試」同一個。 */
export default function SourceLabReelScreen() {
  const { member } = useSession();
  if (!canUseSuperPage(member, "admin/source-lab"))
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用影片來源測試" />
      </Screen>
    );
  return <ReelLab />;
}
