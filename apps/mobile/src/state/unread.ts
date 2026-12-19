import { api, isCommentNotice, type CentralReviews, type Notice } from "@/api/client";
import { verQuery, verTake, type ChatVer } from "@/features/chat/chat-ui";
import { taskCount, useMyTasks } from "@/features/notices/task-list";
import { useEffect, useRef } from "react";
import { useApi, useSession } from "./session";

/**
 * 聊天未讀訊息數（每 30 秒問一次，回到畫面時也會問）。
 * 省力詢問（杜杜龍 2026-12-19，聊天要撐 20 萬人、穩定第一）：定時問的時候帶上次的版本，沒變伺服器只回「沒變」、完全不碰資料庫；
 * 有變才重讀數字。每 2 分鐘一定整份問一次（萬一版本沒更新到也不會卡住）。
 */
export function useChatUnread(): number {
  const { member } = useSession();
  const { data, reload } = useApi<{ n: number; v?: string }>(member ? "/chat/unread" : null);
  const ver = useRef<ChatVer>({ v: "", at: 0 });
  const cur = useRef(0);
  cur.current = data?.n ?? 0;
  useEffect(() => {
    if (!member) return;
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const vq = verQuery(ver.current, 120_000);
      void api<{ n?: number; v?: string; same?: boolean }>("GET", `/chat/unread${vq ? `?${vq}` : ""}`)
        .then((r) => verTake(ver.current, r) && (r.n ?? 0) !== cur.current && reload())
        .catch(() => undefined);
    }, 30_000);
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
