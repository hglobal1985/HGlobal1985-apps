import type { CentralReviews, Notice } from "@/api/client";
import { taskCount, useMyTasks } from "@/features/notices/task-list";
import { useApi, useSession } from "./session";

/** 底部選單「通知」上的數字＝待辦件數＋未讀通知數（杜杜龍 2026-12-06 通知重新規劃）。 */
export function useUnreadCount(): number {
  const { member } = useSession();
  const { data } = useApi<Notice[]>(member ? "/notifications" : null);
  const tasks = useMyTasks();
  // 中央申請（獎銜／中心／系統）只有審核人員、總部可能有；一般學員不必每次都去問中央。
  const central = useApi<CentralReviews>(member && (member.reviewer || member.role === "admin") ? "/central-reviews" : null);
  if (!member) return 0;
  return (data ? data.filter((n) => !n.read).length : 0) + taskCount(tasks.data, central.data);
}
