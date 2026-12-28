/**
 * 問 AI 共用的：打到一半的字、正在等的那一題、這次聊到哪一題，都放在畫面外面——
 * 面板關掉、換到別頁再回來都還在，不會弄丟，也不用跳出來問要不要離開。
 */
import { api, errorText, peek, put, refresh } from "@kit/data";
import { createStore } from "@kit/store";
import { flashText, undoBar, type UndoInfo } from "@kit/ui";
import type { AskBoard, Asked, AskKind, AskRow } from "@shared/asks.ts";

/** 問誰：人（名字）、這一筆教材、整堂課。 */
export type AskAt = { kind: AskKind; id: string; name: string; /** 只看自己問過的（主選單的聊天）。 */ mine?: boolean };
export const askPath = (at: Pick<AskAt, "kind" | "id">): string => `/ask/${at.kind}/${encodeURIComponent(at.id)}`;

/** 畫面讀的那一份：大家的，或只有自己的。 */
export const boardPath = (at: AskAt): string => `${askPath(at)}${at.mine ? "?mine=1" : ""}`;
/** 同一題在兩份裡都有：先改畫面時一起改。 */
const both = (path: string, to: (b: AskBoard) => AskBoard): void => {
  for (const p of [path, `${path}?mine=1`]) {
    const board = peek<AskBoard>(p);
    if (board) put(p, to(board));
  }
};

export type Going = { question: string; follows: string | null; since: number };
type Desk = { text: string; going: Going | null; /** 這次聊到的最後一題。 */ last: string | null };
const EMPTY: Desk = { text: "", going: null, last: null };
const desks = createStore<Record<string, Desk>>({});
export const useDesk = (path: string): Desk => desks.use((x) => x[path] ?? EMPTY);
const change = (path: string, to: Partial<Desk>): void => desks.set((x) => ({ ...x, [path]: { ...(x[path] ?? EMPTY), ...to } }));
export const typeAsk = (path: string, text: string): void => change(path, { text });
/** 換一個新的話題：前面聊過的不再帶著。 */
export const newTalk = (path: string): void => change(path, { last: null });

/** AI 最久讀多久；再久伺服器也會收尾，把次數還給他。 */
const LONGEST = 100_000;
/** 問一題。斷線了伺服器還是會回答完：回來重新拿一次，找得到就接著顯示，找不到才把字放回輸入框。 */
export async function sendAsk(at: AskAt, question: string, follows: string | null, again?: string): Promise<void> {
  const path = askPath(at);
  const had = desks.get()[path] ?? EMPTY;
  if (had.going || !question.trim()) return;
  change(path, { going: { question, follows, since: Date.now() }, text: "" });
  try {
    const got = await api<Asked>("POST", path, { question, follows, again }, { timeout: LONGEST });
    both(path, (b) => ({ ...b, left: got.left, items: [got.row, ...b.items.filter((x) => x.id !== got.row.id && x.id !== again)] }));
    change(path, { going: null, last: got.row.id });
    void refresh(path);
  } catch (e) {
    await refresh(path).catch(() => undefined);
    const mine = [path, `${path}?mine=1`].flatMap((p) => peek<AskBoard>(p)?.items ?? []).find((x) => x.mine && x.question === question.trim() && Date.now() - Date.parse(x.at) < 5 * 60_000);
    change(path, mine ? { going: null, last: mine.id } : { going: null, text: question });
    if (!mine) flashText(errorText(e), "bad");
  }
}
/** 刪掉一題，五秒內可以復原。 */
export async function dropAsk(path: string, row: AskRow): Promise<void> {
  both(path, (b) => ({ ...b, items: b.items.filter((x) => x.id !== row.id) }));
  try {
    const { undo } = await api<{ undo: UndoInfo }>("DELETE", `/ask/${row.id}`);
    undoBar(undo, () => void refresh(path));
  } catch (e) {
    flashText(errorText(e), "bad");
  }
  void refresh(path);
}
type Bank = NonNullable<AskRow["bank"]>;
/** 同一份答案可能在好幾題裡：一起換。 */
const patchBank = (path: string, id: string, to: Partial<Bank>): void => both(path, (b) => ({ ...b, items: b.items.map((x) => (x.bank?.id === id ? { ...x, bank: { ...x.bank, ...to } } : x)) }));
/** 這個回答有沒有幫助；再按一次收回。先改畫面，沒存成功就換回來。 */
export async function voteRow(path: string, row: AskRow, vote: boolean | null): Promise<void> {
  const { id, vote: was } = row.bank!;
  patchBank(path, id, { vote });
  try {
    await api("PUT", `/ask/vote/${id}`, { good: vote });
  } catch (e) {
    patchBank(path, id, { vote: was });
    flashText(errorText(e), "bad");
  }
}
/** 本人補充一句，五秒內可以復原。 */
export async function addSay(path: string, row: AskRow, text: string): Promise<void> {
  const { undo } = await api<{ undo: UndoInfo }>("PUT", `/ask/add/${row.bank!.id}`, { text });
  patchBank(path, row.bank!.id, { add: text });
  undoBar(undo, () => void refresh(path));
}
/** 收藏、拿掉。 */
export async function keepRow(at: AskAt, row: AskRow): Promise<void> {
  const path = askPath(at);
  const set = (kept: boolean) => both(path, (b) => ({ ...b, items: b.items.map((x) => (x.id === row.id ? { ...x, kept } : x)) }));
  const on = !row.kept;
  set(on);
  try {
    await api("PUT", `/ask/keep/${row.id}`, { on, kind: at.kind, at: at.id });
    flashText(on ? "收好了，在「我的收藏」的「AI 問問題」" : "拿掉了", "good");
    void refresh("/ask/kept");
    void refresh("/lists");
  } catch (e) {
    set(!on);
    flashText(errorText(e), "bad");
  }
}
/** 我這次聊的那一串，舊的在前面。 */
export function talkOf(items: readonly AskRow[], last: string | null): AskRow[] {
  const out: AskRow[] = [];
  let at = items.find((x) => x.id === last);
  while (at && !out.includes(at)) {
    out.unshift(at);
    at = items.find((x) => x.id === at!.follows);
  }
  return out;
}
/** 接著問要接在哪一題後面：只有回答好的才算。 */
export const followOf = (items: readonly AskRow[], last: string | null): string | null => (items.find((x) => x.id === last)?.state === "done" ? last : null);
