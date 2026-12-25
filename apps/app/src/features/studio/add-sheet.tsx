/** 新增內容：貼網址、選檔案、照片、錄音（「4 編」做）。管理中心的「＋」打開它。 */
import { BottomSheet, EmptyState } from "@kit/ui";

export default function AddSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="新增內容" onClose={onClose}>
      <EmptyState icon="add-circle" title="新增內容正在做" body="這一塊的畫面還沒接上來。" />
    </BottomSheet>
  );
}
