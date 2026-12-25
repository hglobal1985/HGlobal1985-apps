/** 今天要處理的事（「3 後台」做）。 */
import { EmptyState } from "@kit/ui";
import { AdminScreen } from "./screen.tsx";

export default function Today() {
  return (
    <AdminScreen home title="今天要處理">
      <EmptyState icon="ph-sun-horizon-fill" title="今天正在做" body="這一頁的畫面還沒接上來。" />
    </AdminScreen>
  );
}
