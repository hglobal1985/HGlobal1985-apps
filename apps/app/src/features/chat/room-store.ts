/**
 * 每一間聊天室的內容。放在 React 外面：離開再進來還在；即時送來的、自己傳的、收回的都改這裡。
 * 打開時先畫手機裡存的那一份，再換成伺服器的；斷線接回來只補後面的。
 */
import { api, withQuery, type RequestError } from "@kit/data";
import { createStore, type Store } from "@kit/store";
import type { ChatMsg, ChatPacket, ChatPage } from "@shared/chat.ts";
import { isHq, merge, type Sec } from "./core.ts";
import { setUnread } from "./counts.ts";
import { tellHome } from "./home-store.ts";
import { keepSoon, onPerson, readKept } from "./keep.ts";
import { watching } from "./live";

export type Info = Pick<ChatPage, "peer" | "last" | "read" | "peerRead" | "era" | "pinned" | "bell" | "self" | "hidden">;
export type Room = {
  key: string;
  conv: number;
  /** 用總部、中心的身分看的。 */
  sec: Sec;
  info: Info | null;
  items: ChatMsg[];
  /** 上面還有更舊的。 */
  more: boolean;
  /** 從第幾則起是還沒看的（畫「以下為尚未閱讀的訊息」）。 */
  newFrom: number | null;
  /** 第幾次整份換掉：畫面要重新決定停在哪裡。 */
  turn: number;
  /** 手機裡拿出來的，還沒和伺服器對過。 */
  old: boolean;
  busy: boolean;
  /** 正在抓更舊的。 */
  up: boolean;
  fail: RequestError | null;
};
export const roomKey = (conv: number, sec: Sec): string => (sec ? `${sec}:${conv}` : String(conv));
const rooms = new Map<string, Store<Room>>();
/** 上次整份讀回來的時間：檔案的網址有時效，放太久要整份重拿。 */
const fullAt = new Map<string, number>();
const STALE = 3 * 3600_000;
onPerson(() => {
  rooms.clear();
  fullAt.clear();
});

export function roomOf(conv: number, sec: Sec = false): Store<Room> {
  const key = roomKey(conv, sec);
  const had = rooms.get(key);
  if (had) return had;
  const kept = readKept<{ info: Info; items: ChatMsg[]; more: boolean }>(`r:${key}`);
  const r = createStore<Room>({ key, conv, sec, info: kept?.info ?? null, items: kept?.items ?? [], more: kept?.more ?? false, newFrom: null, turn: 0, old: !!kept, busy: false, up: false, fail: null });
  rooms.set(key, r);
  return r;
}
function change(r: Store<Room>, next: Partial<Room>): void {
  r.set((x) => ({ ...x, ...next }));
  const { key, info, old } = r.get();
  if (info && !old)
    keepSoon(`r:${key}`, () => {
      const x = r.get();
      return { info: x.info, items: x.items.slice(-CUT), more: x.more || x.items.length > CUT };
    });
}
const CUT = 40;
const pathOf = (r: Room, q: Record<string, string | number | undefined>): string => withQuery(`/chat/${r.conv}`, { as: r.sec || undefined, ...q });
const infoOf = ({ peer, last, read, peerRead, era, pinned, bell, self, hidden }: ChatPage): Info => ({ peer, last, read, peerRead, era, pinned, bell, self, hidden });
/** 隱藏、恢復顯示：選單上的字跟著換。 */
export function putHidden(r: Store<Room>, on: boolean): void {
  const { info } = r.get();
  if (info) change(r, { info: { ...info, hidden: on || undefined } });
}
/** 最後一則是第幾則。 */
export const lastOf = (r: Room): number => Math.max(r.info?.last ?? 0, r.items.at(-1)?.seq ?? 0);
export const blanked = (m: ChatMsg): ChatMsg => ({ seq: m.seq, mine: m.mine, kind: m.kind, body: "", at: m.at, recalled: true, ...(m.cid ? { cid: m.cid } : {}), ...(m.by ? { by: m.by } : {}) });

const running = new Map<string, Promise<void>>();
/** 和伺服器對一次：第一次整份拿，之後只補後面的。 */
export function syncRoom(r: Store<Room>): Promise<void> {
  const { key } = r.get();
  const had = running.get(key);
  if (had) return had;
  const run = async (): Promise<void> => {
    change(r, { busy: true });
    try {
      if (!r.get().info || r.get().old || Date.now() - (fullAt.get(key) ?? 0) > STALE) await whole(r);
      else await rest(r);
      change(r, { busy: false, fail: null });
    } catch (e) {
      const fail = e as RequestError;
      change(r, { busy: false, fail });
      // 不能再用這個身分看了（職務被拿掉）：手機裡存的也一起收掉。
      if (fail.status === 403) {
        change(r, { info: null, items: [], more: false });
        keepSoon(`r:${key}`, () => null);
      }
    }
  };
  const job = run().finally(() => running.delete(key));
  running.set(key, job);
  return job;
}
async function whole(r: Store<Room>): Promise<void> {
  const got = await api<ChatPage>("GET", pathOf(r.get(), { open: 1 }));
  fullAt.set(r.get().key, Date.now());
  const unread = !isHq(got.peer) && got.read < got.last && got.items.some((m) => m.seq > got.read && !m.mine);
  const now = r.get();
  // 問的途中即時送來的，接在後面。
  const extra = now.items.filter((m) => m.seq > got.last);
  const info = infoOf(got);
  change(r, { info: extra.length ? { ...info, last: extra.at(-1)!.seq } : info, items: merge(got.items, extra), more: got.more, newFrom: unread ? got.read + 1 : null, turn: now.turn + 1, old: false });
}
async function rest(r: Store<Room>): Promise<void> {
  for (let i = 0; i < 6; i++) {
    const got = await api<ChatPage>("GET", pathOf(r.get(), { after: lastOf(r.get()) }));
    const now = r.get();
    if (got.era !== now.info?.era) return whole(r);
    const [gone, back] = [new Set(got.erased), new Set(got.recalled)];
    const items = now.items.filter((m) => !gone.has(m.seq)).map((m) => (back.has(m.seq) && !m.recalled ? blanked(m) : m));
    const from = now.newFrom ?? (got.read < got.last ? (got.items.find((m) => !m.mine)?.seq ?? null) : null);
    change(r, { info: { ...infoOf(got), last: Math.max(got.last, lastOf(now)) }, items: merge(items, got.items), newFrom: isHq(got.peer) ? null : from });
    if (got.items.length < 200) return;
  }
}
/** 往上捲：再拿更舊的一頁。 */
export async function olderRoom(r: Store<Room>): Promise<void> {
  const { up, more, items } = r.get();
  if (up || !more || !items.length) return;
  change(r, { up: true });
  try {
    const got = await api<ChatPage>("GET", pathOf(r.get(), { before: items[0]!.seq }));
    change(r, { up: false, items: merge(got.items, r.get().items), more: got.more });
  } catch {
    setTimeout(() => change(r, { up: false }), 2500);
  }
}
/** 要跳到第 seq 則：還沒載入就把中間那一段一次拿回來。回有沒有拿到。 */
export async function reach(r: Store<Room>, seq: number): Promise<boolean> {
  const { items, more } = r.get();
  if (!items.length || items[0]!.seq <= seq || !more) return true;
  try {
    const got = await api<ChatPage>("GET", pathOf(r.get(), { from: seq, before: items[0]!.seq }));
    change(r, { items: merge(got.items, r.get().items), more: got.more });
    return true;
  } catch {
    return false;
  }
}

/** 即時送來的一包：開過的聊天室跟著變。 */
export function takeRooms(p: ChatPacket): void {
  for (const e of p.list) {
    if (e.t === "list") continue;
    const r = rooms.get(roomKey(e.c, e.as ?? false));
    const x = r?.get();
    if (!r || !x) continue;
    if (e.t === "msg") {
      const last = lastOf(x);
      if (x.info && !x.old && e.m.seq > last + 1) {
        // 中間少了幾則（剛斷過線）：補齊。
        void syncRoom(r);
        continue;
      }
      const away = !e.m.mine && !watching() && x.info !== null && !isHq(x.info.peer) && (x.newFrom === null || x.info.read >= x.newFrom);
      const info = x.info && { ...x.info, last: Math.max(last, e.m.seq), ...(e.m.mine ? { read: Math.max(x.info.read, e.m.seq) } : {}) };
      change(r, { info, items: merge(x.items, [e.m]), ...(away ? { newFrom: e.m.seq } : {}) });
    } else if (e.t === "fix") {
      if (x.items.some((m) => m.seq === e.m.seq)) change(r, { items: x.items.map((m) => (m.seq === e.m.seq ? e.m : m)) });
    } else if (e.t === "gone") {
      const gone = new Set(e.seqs);
      change(r, { items: x.items.filter((m) => !gone.has(m.seq)) });
    } else if (x.info) change(r, { info: { ...x.info, ...(e.me ? { read: Math.max(x.info.read, e.seq) } : { peerRead: Math.max(x.info.peerRead, e.seq) }) } });
  }
}
/** 剛接上：開著的那幾間補一次（沒開著的等打開時自己會補）。 */
export function roomsUp(open: Iterable<string>): void {
  for (const key of open) {
    const r = rooms.get(key);
    if (r) void syncRoom(r);
  }
}
/** 自己傳的、收回的：伺服器回來就放進去。 */
export function putMsgs(r: Store<Room>, list: readonly ChatMsg[]): void {
  const x = r.get();
  const last = Math.max(lastOf(x), ...list.map((m) => m.seq));
  change(r, { items: merge(x.items, list), info: x.info && { ...x.info, last, read: Math.max(x.info.read, ...list.filter((m) => m.mine).map((m) => m.seq)) } });
}
export const setInfo = (r: Store<Room>, next: Partial<Info>): void => change(r, { info: r.get().info && { ...r.get().info!, ...next } });

const reading = new Set<string>();
/** 真的看到最後一則了：先把清單上的數字拿掉，再告訴伺服器。 */
export async function seenRoom(r: Store<Room>): Promise<void> {
  const { key, conv, sec, info, old } = r.get();
  const last = lastOf(r.get());
  if (!info || old || last <= info.read || reading.has(key)) return;
  reading.add(key);
  tellHome({ t: "read", c: conv, me: true, seq: last, ...(sec ? { as: sec } : {}) });
  try {
    const got = await api<{ read: number; unread: number }>("POST", `/chat/${conv}/read`, { seq: last, ...(sec ? { as: sec } : {}) }, { keepalive: true });
    setInfo(r, { read: Math.max(r.get().info?.read ?? 0, got.read) });
    setUnread(sec, got.unread);
  } catch {
    // 沒送到：下一次看到新訊息、或再打開時會再送。
    return;
  } finally {
    reading.delete(key);
  }
  if (lastOf(r.get()) > last && watching()) void seenRoom(r);
}
/** 畫面上正開著哪一間（新訊息就不用跳出上方的提醒）。 */
export const nowRoom = createStore<string | null>(null);
