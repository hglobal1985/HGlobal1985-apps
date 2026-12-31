/**
 * 停在原本的地方（網頁版）。手機把縮小的網頁收掉又打開、重新整理、退回已經收掉的頁，都放回原樣
 * （杜杜龍：不管縮小過多久，回來都要是同一頁、同位置、同狀態）。
 *  ・每一筆瀏覽紀錄記一份：捲到哪、選了哪個分類（useStay）。放在這個分頁，關掉就沒了。
 *  ・整個關掉再打開（手機自己收掉的也算）不回到上次那一頁：每次進來都先看短影音（杜杜龍 2026-12-28，取代 2026-12-20 的「主畫面 App 重開也回去」）。
 *  ・播放器、短影音這種不屬於哪一頁的，用 keepStay／takeStay 自己記一小份。
 * 只記位置和選擇，不記內容。
 */
import { usePathname } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { kv, tabKv } from "../store/kv.web.ts";
import { MARK, POS } from "./history.ts";
import { pathOf, SpotBook, type Anchor, type Spot } from "./stay-book.ts";

const KEY = "hg-resume";
/** 以前記「主畫面 App 上次在哪一頁」的，不用了：看到就清掉。 */
const OLD_KEY = "hg-resume-app";

let book = new SpotBook();
/** 上一次離開時各區自己記的（播到第幾秒…）；拿過一次就沒了。 */
let left: Record<string, unknown> = {};
const parts = new Map<string, () => unknown>();
let skip = false;

const state = (): Record<string, unknown> => (window.history.state ?? {}) as Record<string, unknown>;
/** 現在是第幾筆（面板開著時多放的那一筆不算）。 */
const pos = (): number => Number(state()[POS] ?? 0) - (state()[MARK] ? 1 : 0);
const href = (): string => window.location.pathname + window.location.search;
/** 看得到的那一頁、正在捲的那一塊。 */
const mainBox = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('[data-scroll="main"]')].find((e) => e.clientHeight > 0 && !e.closest("[inert]")) ?? null;

/** 畫面最上面那一筆在哪裡；不是清單就沒有。 */
function anchorOf(box: HTMLElement): Anchor | undefined {
  const { left: x, top, width } = box.getBoundingClientRect();
  for (const y of [12, 60, 120]) {
    const item = document.elementFromPoint(x + width / 4, top + y)?.closest<HTMLElement>('[role="listitem"]');
    const group = item?.parentElement;
    if (!item || !group?.dataset.g || !box.contains(group)) continue;
    const list = [...box.querySelectorAll("[data-list]")].indexOf(group.parentElement!);
    if (list >= 0) return [list, Number(group.dataset.g), [...group.children].indexOf(item), Math.round(item.getBoundingClientRect().top - top)];
  }
  return undefined;
}

/** 剛剛捲的那一下，還沒算出最上面是哪一筆的。 */
let last: { box: HTMLElement; pos: number; href: string; y: number } | null = null;
let soon: ReturnType<typeof setTimeout> | undefined;
function note(): void {
  clearTimeout(soon);
  if (!last) return;
  const { box } = last;
  const s = book.here(last.pos, last.href);
  s.y = last.y;
  // 頁已經換走了就只記捲到哪；還看得到才算得出最上面是哪一筆。
  const at = box.clientHeight > 0 && !box.closest("[inert]") && last.y > 0 ? anchorOf(box) : undefined;
  if (at) s.at = at;
  else delete s.at;
  last = null;
}
function onScroll(e: Event): void {
  const box = e.target as HTMLElement;
  if (stop || box.dataset?.scroll !== "main" || box.closest("[inert]")) return;
  last = { box, pos: pos(), href: href(), y: box.scrollTop };
  clearTimeout(soon);
  soon = setTimeout(note, 200);
}

function save(): void {
  if (skip) return;
  note();
  const mine: Record<string, unknown> = { ...left };
  for (const [name, get] of parts) {
    const v = get();
    if (v === undefined || v === null) delete mine[name];
    else mine[name] = v;
  }
  tabKv.set(KEY, JSON.stringify({ spots: book.dump(), parts: mine }));
}
const read = (text: string | null): Record<string, unknown> => {
  try {
    return (JSON.parse(text ?? "{}") as Record<string, unknown> | null) ?? {};
  } catch {
    return {};
  }
};

/** 往那個位置靠一步；已經到了回 true。 */
function step(box: HTMLElement, { y, at }: Spot): boolean {
  const room = box.scrollHeight - box.clientHeight;
  const was = box.scrollTop;
  const move = (to: number): boolean => {
    box.scrollTop = to;
    return Math.abs(box.scrollTop - was) < 2;
  };
  const list = at && box.querySelectorAll("[data-list]")[at[0]];
  if (at && list) {
    const group = list.querySelector<HTMLElement>(`:scope > [data-g="${at[1]}"]`);
    // 那一組還沒載入：捲到底，它自己會載下一頁。
    if (!group) return (move(room), false);
    const item = group.children[at[2]];
    const top = (item ?? group).getBoundingClientRect().top - box.getBoundingClientRect().top;
    return move(was + top - (item ? at[3] : 0)) && !!item;
  }
  return move(Math.min(y, room)) && room >= y - 2;
}
/** 已經出現過的那幾頁：捲到哪都還在，不用放回去。 */
const seen = new WeakSet<HTMLElement>();
const TOUCH = ["touchstart", "wheel", "pointerdown", "keydown"] as const;
/** 正在放回去；叫它就停。 */
let stop: (() => void) | null = null;
/**
 * 把那一頁捲回原位。內容是一塊一塊出來的：邊等邊靠過去，最多六秒；手指一碰就停，不跟人搶。
 * wait＝等那一頁出現最多幾毫秒（剛開機要等程式下載，退回上一頁馬上就有）。
 */
function settle(want: Spot | null, wait: number, from = mainBox()): void {
  stop?.();
  if (from) seen.add(from);
  if (!want || (!want.y && !want.at)) return;
  const begin = Date.now();
  let box: HTMLElement | null = null;
  let since = 0;
  let ok = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = () => {
    clearTimeout(timer);
    for (const k of TOUCH) window.removeEventListener(k, done, true);
    if (stop === done) stop = null;
  };
  const tick = () => {
    const now = Date.now();
    if (!box) {
      const b = mainBox();
      if (b && !seen.has(b)) {
        box = b;
        since = now;
        seen.add(b);
      } else if (now - begin > wait) return done();
    }
    if (box) {
      ok = step(box, want) ? ok + 1 : 0;
      // 到位以後再看一會兒：上面的東西可能晚一點才長出來，把內容往下推。
      if (!box.isConnected || now - since > 6000 || (ok > 3 && now - since > 2500)) return done();
    }
    timer = setTimeout(tick, now - (since || begin) < 800 ? 16 : 120);
  };
  stop = done;
  for (const k of TOUCH) window.addEventListener(k, done, { capture: true, passive: true });
  tick();
}

/** 最後一次換頁是退回來的（返回鍵、手勢、瀏覽器的上一頁）。之後手指再碰到畫面、程式自己往前走（onward）就不算了。 */
let backed = false;
export const cameBack = (): boolean => backed;
export const onward = (): void => void (backed = false);
/** 這一頁自己要捲到別的地方：正在放回原位的就停下來，不要搶。 */
export const breakStay = (): void => stop?.();
/** 同一頁裡蓋上、收掉一塊（找課在原地打開的一格）：沒有捲動也要馬上改記現在看得到的這一塊，不然重新整理會捲到別塊的位置。 */
export function noteStay(): void {
  const box = mainBox();
  if (!box || stop) return;
  last = { box, pos: pos(), href: href(), y: box.scrollTop };
  note();
}

/** 開機時呼叫一次；要比換頁程式早，才看得出這是新打開的還是回來的。 */
export function installStay(back: boolean): void {
  kv.del(OLD_KEY);
  const got = read(tabKv.get(KEY));
  if (back) {
    book = SpotBook.from(got.spots);
    left = (got.parts as Record<string, unknown> | undefined) ?? {};
    const here = pos();
    settle(book.find(here, href()), 20_000);
  } else if (Array.isArray(got.spots)) {
    // 同一個分頁裡整頁換過來的（網站更新、從會員中心回來）：前面幾筆的位置還有用。
    book = SpotBook.from(got.spots);
    book.pushed(pos());
  }
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  for (const k of ["pointerdown", "keydown"]) window.addEventListener(k, onward, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && save());
  window.addEventListener("pagehide", save);
  // 面板的上一頁在更早的地方就攔下來了，走到這裡的都是真的換頁。
  window.addEventListener("popstate", () => {
    backed = true;
    note();
    settle(book.find(pos(), href()), 1200);
  });
}
/** 正在看的這一頁記了什麼（捲到哪、選了什麼）：切到別的分頁以前拿一份，回來時交給 reopen。 */
export function spotNow(): Spot {
  note();
  return { ...book.here(pos(), href()) };
}
/** 正要打開、而且要放回原樣的那一頁；from＝換頁以前看得到的那一塊。 */
let due: { spot: Spot; from: HTMLElement | null } | null = null;
const dueAt = (path: string): Spot | null => (due && pathOf(due.spot.href) === path ? due.spot : null);
/** 打開一頁，照上次記的放回原樣（和按返回一樣）。after＝先等這一頁出現才打開，兩頁才各是一筆紀錄。 */
export function reopen(spot: Spot, open: (href: string) => void, after?: string): void {
  const begin = Date.now();
  const tick = () => {
    if (after && window.location.pathname !== after && Date.now() - begin < 1500) return void setTimeout(tick, 30);
    const mine = { spot, from: mainBox() };
    due = mine;
    open(spot.href);
    // 沒有真的換過去（那一頁不讓進、中途按了別的）：不要留給之後不相干的一頁。
    setTimeout(() => due === mine && (due = null), 3000);
  };
  tick();
}
/** 換頁程式放了新的一筆（platform.web.ts 通知）。 */
export function pushed(): void {
  // 剛退回分頁、接著換到別的分頁：上一頁還在放回原位，不可以把新的這一頁也捲下去。
  stop?.();
  note();
  book.pushed(pos() + (state()[MARK] ? 1 : 0));
  const back = dueAt(window.location.pathname);
  if (back) {
    const { from } = due!;
    due = null;
    book.put(pos(), { ...back });
    return settle(back, 3000, from);
  }
  // 等新的一頁畫出來再看是哪一塊：現在就量，會逼瀏覽器多排一次版，換頁會變慢。
  requestAnimationFrame(() =>
    setTimeout(() => {
      const box = mainBox();
      if (box) seen.add(box);
    }),
  );
}

/** 跟 useState 一樣，但是手機把網頁收掉再打開、重新整理、退回來時還在。name 在那一頁裡不要重複。 */
export function useStay<T>(name: string, first: T): [T, (v: T | ((old: T) => T)) => void] {
  const path = usePathname();
  const [value, set] = useState<T>(() => {
    // 剛按進來的新頁，網址還沒換過去：不可以拿到上一頁記的。
    const had = (path === window.location.pathname ? book.find(pos(), href()) : dueAt(path))?.stay?.[name];
    return had === undefined ? first : (had as T);
  });
  const now = useRef(value);
  const put = useCallback(
    (v: T | ((old: T) => T)) => {
      const next = typeof v === "function" ? (v as (old: T) => T)(now.current) : v;
      now.current = next;
      const s = book.here(pos(), href());
      s.stay = { ...s.stay, [name]: next };
      set(next);
    },
    [name],
  );
  return [value, put];
}
/** 離開時順便記一小份（播到第幾秒）：get 在縮小、離開的那一刻才問，沒有就回 null。回傳取消的方法。 */
export function keepStay(name: string, get: () => unknown): () => void {
  parts.set(name, get);
  return () => void (parts.get(name) === get && parts.delete(name));
}
/** 上一次離開時記的那一小份；拿過一次就沒了。新打開的（不是回來的）是 null。 */
export function takeStay<T>(name: string): T | null {
  const v = left[name];
  delete left[name];
  return (v as T | undefined) ?? null;
}
/** 畫面壞掉要重來：這一頁記的不算。all＝連長期的也丟掉、離開時不再記（接著要整頁重新載入）。 */
export function forgetStay(all = false): void {
  last = null;
  book.drop(pos());
  if (!all) return;
  skip = true;
  tabKv.del(KEY);
}
