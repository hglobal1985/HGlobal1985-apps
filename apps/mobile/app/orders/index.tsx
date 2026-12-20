import { useEffect } from "react";
import { openChatTab } from "@/features/chat/chat-topbar";
import { LoadingView } from "@/ui";

/** 報名紀錄已搬到聊天 › AI助理(報名與審核)（杜杜龍 2026-12-20：「我」頁不再有報名紀錄格）；舊網址與舊通知直接轉過去。 */
export default function Moved() {
  useEffect(() => openChatTab("system", true), []);
  return <LoadingView />;
}
