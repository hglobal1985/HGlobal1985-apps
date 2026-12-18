import { isCommentNotice, type CentralReviews, type Notice } from "@/api/client";
import { taskCount, useMyTasks } from "@/features/notices/task-list";
import { useEffect } from "react";
import { useApi, useSession } from "./session";

/** 聊天未讀訊息數（很輕的一個查詢；每 30 秒問一次，回到畫面時也會問）。 */
export function useChatUnread(): number {
  const { member } = useSession();
  const { data, reload } = useApi<{ n: number }>(member ? "/chat/unread" : null);
  useEffect(() => {
    if (!member) return;
    const t = setInterval(() => (typeof document === "undefined" || document.visibilityState === "visible") && reload(), 30_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!member]);
  return member ? (data?.n ?? 0) : 0;
}

/** 待辦件數＋全部未讀通知數（含留言類；聊天頁「系統」分類的數字要再扣掉 useCommentUnread）。 */
export function useSystemUnread(): number {
  const { member } = useSession();
  const { data } = useApi<Notice[]>(member ? "/notifications" : null);
  const tasks = useMyTasks();
  // 中央申請（獎銜／中心／系統）只有審核人員、總部可能有；一般學員不必每次都去問中央。
  const central = useApi<CentralReviews>(member && (member.reviewer || member.role === "admin") ? "/central-reviews" : null);
  if (!member) return 0;
  return (data ? data.filter((n) => !n.read).length : 0) + taskCount(tasks.data, central.data);
}

/** 「留言」分類的數字＝未讀的留言類通知數（這幾則不算進「系統」分類，杜杜龍 2026-12-18）。 */
export function useCommentUnread(): number {
  const { member } = useSession();
  const { data } = useApi<Notice[]>(member ? "/notifications" : null);
  return member && data ? data.filter((n) => !n.read && isCommentNotice(n)).length : 0;
}

/** 底部選單「聊天」上的數字＝未讀聊天訊息＋系統（待辦＋未讀通知）（杜杜龍 2026-12-18）。 */
export function useUnreadCount(): number {
  return useSystemUnread() + useChatUnread();
}
