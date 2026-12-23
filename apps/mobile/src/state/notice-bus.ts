/**
 * 新消息的全站小廣播（杜杜龍 2026-12-23）：有新的通知或聊天時，未讀數字、聊天頁、上方橫幅一起更新，不用等換頁或重新整理。
 * 只放在記憶體；誰想知道就來登記，不綁任何畫面。
 */
export type ChatLast = { conv: number; name: string; text: string; at: string };
type Topic = "notices" | "chat" | "lost";
const subs: Record<Topic, Set<() => void>> = { notices: new Set(), chat: new Set(), lost: new Set() };
export const onBus = (t: Topic, f: () => void): (() => void) => {
  subs[t].add(f);
  return () => void subs[t].delete(f);
};
export const bump = (t: Topic): void => [...subs[t]].forEach((f) => f());

/** 最新一則還沒看的聊天（有新的才會叫）。 */
let last: ChatLast | null = null;
const chatSubs = new Set<(l: ChatLast) => void>();
export const onChatLast = (f: (l: ChatLast) => void): (() => void) => {
  chatSubs.add(f);
  return () => void chatSubs.delete(f);
};
export function tellChatLast(l: ChatLast | null | undefined, first: boolean): void {
  if (!l || l.at <= (last?.at ?? "")) return;
  last = l;
  if (!first) [...chatSubs].forEach((f) => f(l)); // 剛打開 App 時本來就沒看的不跳，只有開著時新來的才跳
}
