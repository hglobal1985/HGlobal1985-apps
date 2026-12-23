import { api, isCommentNotice, type CentralReviews, type Notice } from "@/api/client";
import { verQuery, verTake, type ChatVer } from "@/features/chat/chat-ui";
import { taskCount, useMyTasks } from "@/features/notices/task-list";
import { setIconBadge } from "@/lib/push-messages";
import { useEffect, useRef } from "react";
import { onBus, tellChatLast, type ChatLast } from "./notice-bus";
import { useApi, useSession } from "./session";

/**
 * 聊天未讀訊息數（每 30 秒問一次，回到畫面時也會問）。
 * 省力詢問（杜杜龍 2026-12-19，聊天要撐 20 萬人、穩定第一）：定時問的時候帶上次的版本，沒變伺服器只回「沒變」、完全不碰資料庫；
 * 有變才重讀數字。每 2 分鐘一定整份問一次（萬一版本沒更新到也不會卡住）。
 * 手機通知到了、點了通知時馬上問一次（杜杜龍 2026-12-23，不用等 30 秒）；有新的聊天就告訴上方橫幅（state/notice-bus.ts）。
 */
export function useChatUnread(): number {
  const { member } = useSession();
  const { data, reload } = useApi<{ n: number; v?: string; last?: ChatLast | null }>(member ? "/chat/unread" : null);
  const ver = useRef<ChatVer>({ v: "", at: 0 });
  const cur = useRef(0);
  cur.current = data?.n ?? 0;
  const first = useRef(true);
  useEffect(() => {
    if (!data) return;
    tellChatLast(data.last, first.current);
    first.current = false;
  }, [data]);
  useEffect(() => {
    if (!member) return;
    const ask = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const vq = verQuery(ver.current, 120_000);
      void api<{ n?: number; v?: string; same?: boolean; last?: ChatLast | null }>("GET", `/chat/unread${vq ? `?${vq}` : ""}`)
        .then((r) => {
          if (!verTake(ver.current, r)) return;
          tellChatLast(r.last, first.current);
          if ((r.n ?? 0) !== cur.current) reload();
        })
        .catch(() => undefined);
    };
    const t = setInterval(ask, 30_000);
    const off = onBus("chat", ask);
    return () => {
      clearInterval(t);
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!member]);
  return member ? (data?.n ?? 0) : 0;
}

/** 站內通知（有新的就自動更新：上方橫幅的每分鐘小查詢、手機通知到了，features/notices/notice-live.tsx）。 */
export function useNotices() {
  const { member } = useSession();
  const r = useApi<Notice[]>(member ? "/notifications" : null);
  const { reload } = r;
  useEffect(() => onBus("notices", reload), [reload]);
  return r;
}

/** 待辦件數＋全部未讀通知數（含留言類；聊天頁「系統」分類的數字要再扣掉 useCommentUnread）。 */
export function useSystemUnread(): number {
  const { member } = useSession();
  const { data } = useNotices();
  const tasks = useMyTasks();
  const again = tasks.reload;
  useEffect(() => onBus("notices", again), [again]); // 有新的待辦時，數字一起更新
  // 中央申請（獎銜／中心／系統）只有審核人員、總部可能有；一般學員不必每次都去問中央。
  const central = useApi<CentralReviews>(member && (member.reviewer || member.role === "admin") ? "/central-reviews" : null);
  if (!member) return 0;
  return (data ? data.filter((n) => !n.read).length : 0) + taskCount(tasks.data, central.data);
}

/** 「留言」分類的數字＝未讀的留言類通知數（這幾則不算進「系統」分類，杜杜龍 2026-12-18）。 */
export function useCommentUnread(): number {
  const { member } = useSession();
  const { data } = useNotices();
  return member && data ? data.filter((n) => !n.read && isCommentNotice(n)).length : 0;
}

/** 底部選單「聊天」上的數字＝未讀聊天訊息＋系統（待辦＋未讀通知）（杜杜龍 2026-12-18）；主畫面圖示的紅點＝還沒看的通知＋聊天，不含待辦（2026-12-23，和伺服器 push.ts 的 unreadOf 同一個算法）。 */
export function useUnreadCount(): number {
  const { member } = useSession();
  const { data } = useNotices();
  const chat = useChatUnread();
  const icon = chat + (member && data ? data.filter((x) => !x.read && x.type !== "task").length : 0);
  const mine = !!member && !member.viewAs && !!data;
  useEffect(() => {
    if (mine) setIconBadge(icon);
  }, [mine, icon]);
  return useSystemUnread() + chat;
}
