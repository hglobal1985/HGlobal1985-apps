/**
 * 傳出去的訊息：按下去馬上出現在畫面上，在背後照順序一則一則送。
 * 沒網路、伺服器忙就等一下再送；關掉再打開也會接著送。伺服器說不行的（內容有問題）才顯示紅色驚嘆號，由他決定重傳或刪掉。
 */
import { api, RequestError } from "@kit/data";
import { createStore } from "@kit/store";
import type { ChatDraft, ChatMsg, ChatReply } from "@shared/chat.ts";
import type { Out, Sec } from "./core.ts";
import { tellHome } from "./home-store.ts";
import { keepSoon, onPerson, readKept } from "./keep.ts";
import { putMsgs, roomKey, roomOf, syncRoom } from "./room-store.ts";

/** draft＝要送的內容；檔案還在上傳的話是 null。 */
type Item = Out & { conv: number; sec: Sec; draft: ChatDraft | null; tries: number };
/** 以前存的只分「是不是總部」（true）。 */
const kept = (): Item[] => (readKept<Item[]>("out") ?? []).map((o) => ((o.sec as unknown) === true ? { ...o, sec: "sec" } : o));
export const outs = createStore<readonly Item[]>(kept());
onPerson(() => outs.set(kept()));
// 檔案還在上傳的不存：重開以後手上沒有那個檔案了。
outs.subscribe(() => keepSoon("out", () => (outs.get().some((o) => o.draft) ? outs.get().filter((o) => o.draft) : null)));

const WAITS = [3, 6, 12, 30];
const MOST = 40;
const newId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
export const patchOut = (cid: string, next: Partial<Item>): void => outs.set((l) => l.map((o) => (o.cid === cid ? { ...o, ...next } : o)));
export function dropOut(cid: string): void {
  again.delete(cid);
  outs.set((l) => l.filter((o) => o.cid !== cid));
}

/** 放進去：m＝畫面上長什麼樣子；draft＝要送的內容（檔案還在上傳就先給 null，傳好再 ready）。回它的編號。 */
export function push(at: { conv: number; sec: Sec }, m: Partial<ChatMsg> & Pick<ChatMsg, "kind" | "body">, draft: ChatDraft | null, reply?: ChatReply): string {
  const cid = newId();
  const msg: ChatMsg = { seq: 0, mine: true, at: new Date().toISOString(), cid, ...(reply ? { reply } : {}), ...m };
  outs.set((l) => [...l, { cid, room: roomKey(at.conv, at.sec), ...at, m: msg, draft: draft && { ...draft, cid }, state: "wait", tries: 0, ...(draft ? {} : { up: 0 }) }]);
  pump();
  return cid;
}
export const sendText = (at: { conv: number; sec: Sec }, text: string, reply?: ChatReply): string => push(at, { kind: "text", body: text }, { text }, reply);
/** 檔案傳好了：排進去送。 */
export function ready(cid: string, draft: ChatDraft): void {
  patchOut(cid, { draft: { ...draft, cid }, up: 1 });
  pump();
}
/** 上傳失敗的怎麼重來（send-files.ts 放進來的）。 */
export const again = new Map<string, () => void>();
export function retry(cid: string): void {
  patchOut(cid, { state: "wait", why: undefined, tries: 0 });
  again.get(cid)?.();
  pump();
}

const busy = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** 看有沒有要送的；網路回來、即時連線接上、過一會兒都會再叫。 */
export function pump(): void {
  for (const room of new Set(outs.get().map((o) => o.room))) if (!busy.has(room)) void go(room);
}
async function go(room: string): Promise<void> {
  busy.add(room);
  try {
    for (;;) {
      const o = outs.get().find((x) => x.room === room && x.state === "wait" && x.draft);
      if (!o) return;
      const r = roomOf(o.conv, o.sec);
      try {
        const got = await api<{ items: ChatMsg[] }>("POST", `/chat/${o.conv}/send`, { items: [o.draft], ...(o.m.reply?.seq ? { reply: o.m.reply.seq } : {}), ...(o.sec ? { as: o.sec } : {}) });
        putMsgs(r, got.items);
        const { info } = r.get();
        if (info) for (const m of got.items) tellHome({ t: "msg", c: o.conv, m, peer: info.peer, ...(o.sec ? { as: o.sec } : {}) });
        dropOut(o.cid);
      } catch (e) {
        const f = e instanceof RequestError ? e : null;
        const soft = !f || f.status === 0 || f.status >= 500 || f.status === 429 || f.status === 401;
        if (soft && o.tries < MOST) {
          patchOut(o.cid, { tries: o.tries + 1 });
          clearTimeout(timer);
          timer = setTimeout(pump, WAITS[Math.min(o.tries, WAITS.length - 1)]! * 1000);
          return;
        }
        // 對方剛好刪除帳號了：重新對一次，輸入列就換成「只能看」
        if (f?.code === "gone") void syncRoom(r);
        patchOut(o.cid, { state: "fail", why: f?.message ?? "傳送失敗，請再試一次" });
      }
    }
  } finally {
    busy.delete(room);
  }
}
