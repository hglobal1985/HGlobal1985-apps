/**
 * 聊天首頁的清單。放在 React 外面：聊天室看過了、即時送來新訊息，清單自己就是新的，退回來不用等。
 * 每一種看法（自己的／總部、中心的信箱、哪個分類、怎麼排）各一份。
 */
import { useEffect } from "react";
import { api, peek, usePoll, withQuery, type RequestError } from "@kit/data";
import { createStore } from "@kit/store";
import type { ChatEvent, ChatHelper, ChatHome, ChatHomeAnswer, ChatPacket, ChatSort, ChatTab } from "@shared/chat.ts";
import { aiOrder } from "@shared/asks.ts";
import { keepPages, putHome, secOf, verGap, type HomeView, type Sec } from "./core.ts";
import { keepSoon, onPerson, readKept } from "./keep.ts";
import { linked } from "./live";

export type Home = { h: HomeView | null; /** 上次整份讀回來的時間。 */ at: number; busy: boolean; more: boolean; fail: RequestError | null };
const BLANK: Home = { h: null, at: 0, busy: false, more: false, fail: null };
/** 通知變了不會動聊天的版本：最久一分鐘整份重讀一次。 */
const FULL = 60_000;
export const homeKey = (sec: Sec, tab: ChatTab = "all", sort: ChatSort = "new"): string => `${sec || "me"}:${tab}:${sort}`;
/** 這一份是用哪個身分看的。 */
const secIn = (key: string): Sec => secOf(key.split(":")[0]);
/** 一打開停在哪一類：自己的是「AI」，總部、中心的信箱是「全部」。 */
export const firstTab = (sec: Sec): ChatTab => (sec ? "all" : "ai");
/** 打開聊天看到的那一份，手機裡會先存著。 */
const FIRST = homeKey(false, firstTab(false));

const homes = createStore<Record<string, Home>>({});
const running = new Map<string, Promise<void>>();
const dirty = new Set<string>();
const watched = new Map<string, number>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
onPerson(() => homes.set({}));

const viewOf = (a: ChatHome): HomeView => ({ v: a.v, items: a.items, next: a.next, pins: a.pins ?? [], unread: a.unread ?? {}, top: a.top ?? null, desk: a.desk, bots: a.bots, self: a.self, hidden: a.hidden ?? 0 });
/** 第一次看：伺服器畫整頁時一起給的，不然就是手機裡存的。 */
function first(key: string): Home {
  const got = key === FIRST ? (peek<ChatHome>(pathOf(FIRST)) ?? readKept<ChatHome>(KEPT)) : null;
  return got?.items ? { ...BLANK, h: viewOf(got) } : BLANK;
}
const of = (key: string): Home => homes.get()[key] ?? first(key);
function put(key: string, next: Partial<Home>): void {
  homes.set((all) => ({ ...all, [key]: { ...(all[key] ?? first(key)), ...next } }));
  if (key === FIRST && next.h) keepSoon(KEPT, () => trimmed(of(FIRST).h));
}
/** 手機裡存的名字：換了第一頁就換名字，才不會把舊的「全部」當成「AI」拿出來畫。 */
const KEPT = "home-ai";
/** 名單很長時只存前面一百位（釘選的、創辦人一定在裡面），太長會整份存不進去。 */
const trimmed = (h: HomeView | null) => h && { ...h, bots: h.bots && { ...h.bots, people: aiOrder(h.bots.people, 0).slice(0, 100) } };
const pathOf = (key: string, more: Record<string, string | undefined> = {}): string => {
  const [, tab, sort] = key.split(":");
  return withQuery("/chat", { as: secIn(key) || undefined, tab: tab === "all" ? undefined : tab, sort: sort === "new" ? undefined : sort, ...more });
};

/** 去問伺服器。沒有變化時它只回「沒變」；full＝整份重讀。 */
export function loadHome(key: string, full = false): Promise<void> {
  const had = running.get(key);
  if (had) {
    dirty.add(key);
    return had;
  }
  const run = async (): Promise<void> => {
    const was = of(key);
    put(key, { busy: true });
    try {
      const got = await api<ChatHomeAnswer>("GET", pathOf(key, { v: !full && was.h && Date.now() - was.at < FULL ? was.h.v : undefined }));
      const now = of(key);
      if (got.same) return put(key, { busy: false, fail: null });
      // 問的途中又即時收到更新的：手上的比較新，不可以蓋回去。
      if (now.h && was.at && (verGap(now.h.v, got.v) ?? 0) < 0) return put(key, { busy: false, fail: null });
      put(key, { h: keepPages(was.at ? now.h : null, viewOf(got)), at: Date.now(), busy: false, fail: null });
    } catch (e) {
      const fail = e as RequestError;
      // 不能再用這個身分看了（職務被拿掉）：手上的也收掉。
      put(key, { busy: false, fail, ...(fail.status === 403 ? { h: null } : {}) });
    }
  };
  const job = run().finally(() => {
    running.delete(key);
    if (dirty.delete(key) && !of(key).fail) void loadHome(key);
  });
  running.set(key, job);
  return job;
}
/** 往下翻的下一頁。 */
export async function moreHome(key: string): Promise<void> {
  const { h, more } = of(key);
  if (!h?.next || more) return;
  const { next } = h;
  put(key, { more: true });
  try {
    const got = await api<Pick<ChatHome, "items" | "next">>("GET", pathOf(key, { after: next }));
    const now = of(key).h;
    if (now?.next !== next) return put(key, { more: false });
    const here = new Set([...now.items, ...now.pins].map((r) => r.peer.id));
    put(key, { more: false, h: { ...now, items: [...now.items, ...got.items.filter((r) => !here.has(r.peer.id))], next: got.next } });
  } catch {
    // 沒載到就算了，再捲一下會再試。
    setTimeout(() => put(key, { more: false }), 3000);
  }
}
/** 晚一點再問（一下子來好幾件事只問一次）；沒有人在看的那一份，等他打開時才問。 */
function soon(key: string, ms: number): void {
  if (!watched.get(key) || timers.has(key)) return;
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      void loadHome(key);
    }, ms),
  );
}

/** 即時送來的一包。 */
export function takeHome(p: ChatPacket): void {
  for (const [key, x] of Object.entries(homes.get())) {
    if (!x.h) continue;
    const sec = secIn(key);
    const gap = sec ? 1 : verGap(x.h.v, p.v);
    if (gap !== null && gap <= 0) continue;
    let sure = gap === 1 && p.list.length > 0;
    let { h } = x;
    for (const e of p.list) {
      const r = putHome(h, e, { sec, live: key.endsWith(":all:new") });
      h = r.h;
      sure &&= r.sure;
    }
    put(key, { h: sure && !sec ? { ...h, v: p.v } : h });
    // 總部、中心的信箱有自己的版本，這裡看不到：先改畫面，過一下再對一次。
    if (sec) p.list.some((e) => e.t !== "list" && e.as === sec) && soon(key, 3000);
    else if (!sure) soon(key, 400);
  }
}
/** 自己做的事先改清單，不等伺服器（看過了、收回、剛傳出去的）。 */
export function tellHome(e: ChatEvent): void {
  for (const [key, x] of Object.entries(homes.get())) if (x.h) put(key, { h: putHome(x.h, e, { sec: secIn(key), live: key.endsWith(":all:new") }).h });
}
/** 打開過某一位 AI助理：清單上他的紅點先拿掉。 */
export function tellHelper(which: ChatHelper["key"]): void {
  const seen = (list: ChatHelper[]) => list.map((x) => (x.key === which ? { ...x, unread: 0 } : x));
  for (const [key, { h }] of Object.entries(homes.get())) {
    const n = h?.top?.helpers.find((x) => x.key === which)?.unread;
    if (h?.top && n) put(key, { h: { ...h, top: { ...h.top, helpers: seen(h.top.helpers) } } });
  }
}
/** 剛接上（或斷掉又接回來）：版本不一樣的重抓。 */
export function homeUp(v: string): void {
  for (const [key, x] of Object.entries(homes.get())) if (x.h && (secIn(key) || x.h.v !== v)) soon(key, 50);
}
/** 釘選、分類、加好友之後：正在看的整份重讀，其他的下次看再說。 */
export function homeChanged(): void {
  for (const key of Object.keys(homes.get())) {
    if (watched.get(key)) void loadHome(key, true);
    else put(key, { at: 0 });
  }
}

export function useHome(key: string): Home {
  const home = homes.use((all) => all[key]);
  const live = linked.use();
  useEffect(() => {
    watched.set(key, (watched.get(key) ?? 0) + 1);
    void loadHome(key);
    return () => void watched.set(key, (watched.get(key) ?? 1) - 1);
  }, [key]);
  usePoll(() => void loadHome(key), true, live ? FULL : 15_000);
  return home ?? first(key);
}
