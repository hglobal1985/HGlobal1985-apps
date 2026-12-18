/**
 * 聊天（杜杜龍 2026-12-18；底部選單「通知」改成「聊天」）。規則見 docs/rules/chat.md。
 * 資料放在獨立資料庫 learn-chat（migrations-chat/），清單與聊天室都是「一次只讀一頁」。
 */
/** 第二列的分類（順序固定，杜杜龍指定）。 */
export const CHAT_TABS = ["all", "friend", "center", "up", "down", "system", "line"] as const;
export type ChatTab = (typeof CHAT_TABS)[number];
export const CHAT_TAB_LABEL: Record<ChatTab, string> = { all: "全部", friend: "好友", center: "中心", up: "上線", down: "下線", system: "系統", line: "LINE助理" };
/** 對方和我的關係（可以同時好幾種）：1 好友、2 同中心、4 上線、8 下線。 */
export const CHAT_REL = { friend: 1, center: 2, up: 4, down: 8 } as const;
export const CHAT_TEXT_MAX = 5000;
/** 釘選最多 5 個（杜杜龍指定）。 */
export const CHAT_PIN_MAX = 5;
export const CHAT_PAGE = 30;
export const CHAT_MSG_PAGE = 40;
/** 清單的篩選：time＝依時間（預設）、unread＝只看未讀、read＝只看已讀。 */
export type ChatFilter = "time" | "unread" | "read";

export type ChatPerson = { sub: string; name: string; avatarUrl: string | null; center: string; rankLabel: string; /** 和我的關係（CHAT_REL 相加）。 */ rel: number };
export type ChatConv = { id: number; peer: ChatPerson; lastAt: string; lastText: string; lastMine: boolean; unread: number; pinned: boolean };
export type ChatUnread = Record<Exclude<ChatTab, "system" | "line">, number>;
export type ChatHome = { convs: ChatConv[]; next: string; unread: ChatUnread };
export type ChatMsgKind = "text" | "image" | "video" | "file" | "link";
export type ChatMsg = { seq: number; mine: boolean; kind: ChatMsgKind; body: string; at: string };
export type ChatRoom = { id: number; peer: ChatPerson; msgs: ChatMsg[]; /** 對方讀到第幾則（我傳的訊息 seq ≤ 這個數字＝已讀）。 */ peerRead: number; /** 還有更舊的訊息。 */ more: boolean };
export type ChatFriends = { me: { code: string; name: string; avatarUrl: string | null }; friends: ChatPerson[]; center: ChatPerson[]; up: ChatPerson[]; down: ChatPerson[] };

/** 清單上的最後一則預覽（一行、最多 60 字）。 */
export const chatPreview = (kind: ChatMsgKind, body: string): string => (kind === "image" ? "傳送了照片" : kind === "video" ? "傳送了影片" : kind === "file" ? "傳送了檔案" : body.replace(/\s+/g, " ").trim().slice(0, 60));
/** 加好友 QR 的內容：行動大學網址＋短碼（用手機相機掃也會打開 App）。 */
export const chatAddUrl = (origin: string, code: string) => `${origin}/chat/add?c=${encodeURIComponent(code)}`;
/** 從掃到的內容取出短碼（整個網址或只有短碼都可以）。 */
export function chatCodeOf(scanned: string): string {
  const s = scanned.trim();
  const m = /[?&]c=([A-Za-z0-9]{6,20})/.exec(s);
  return m ? m[1]! : /^[A-Za-z0-9]{6,20}$/.test(s) ? s : "";
}
