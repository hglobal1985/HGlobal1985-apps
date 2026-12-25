/** 找人、找課、找設定（「3 後台」做）。 */
import { BottomSheet, EmptyState } from "@kit/ui";

export default function FindSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="找東西" tall onClose={onClose}>
      <EmptyState icon="search" title="找東西正在做" body="這一塊的畫面還沒接上來。" />
    </BottomSheet>
  );
}
