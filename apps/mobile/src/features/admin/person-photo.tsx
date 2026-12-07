import type { SharerPhoto } from "@/api/client";
import { AppText } from "@/ui";

/** iOS／Android：人物封面照的上傳與裁切只在網頁版提供（與音檔封面一致）。 */
export function PersonPhotoEditor(_props: { name: string; photo: SharerPhoto | null; onChanged: () => void; library?: boolean }) {
  return (
    <AppText variant="caption" tone="muted">
      人物封面照請在網頁版（learn.hglobal1985.com）設定。
    </AppText>
  );
}

/** iOS／Android：音檔編輯頁的人物照區塊只在網頁版提供。 */
export function SharerPhotoPanel(_props: { name: string; library?: boolean }) {
  return (
    <AppText variant="caption" tone="muted">
      人物照請在網頁版（learn.hglobal1985.com）設定。
    </AppText>
  );
}
