/**
 * 聽課清單：存在這支手機裡，下次打開還在；上一筆、下一筆都照它。
 *   void hearCourse(課程, 教材);   // 從這一筆開始，只聽聲音，聽完這門課
 *   void addLesson(教材, 課程);    // 排到最後面
 */
import type { HeardList, Heards } from "@shared/watch/listen.ts";
import { freshHeard, type Heard, hearLater, hearNow, lastHeard, nextHeard, ownHeard } from "@shared/watch/listen.ts";
import { api, errorText, withQuery } from "@kit/data";
import { sessionStore } from "@kit/session";
import { createStore, kv } from "@kit/store";
import { flashText, showFlash, undoBar } from "@kit/ui";
import { clock, player, playing } from "../player/store.ts";
import { dropSound, findSaved, keepSpot, saved, saveSound } from "./save";

const KEY = "hg:listen";
function read(): Heards {
  try {
    const q = JSON.parse(kv.get(KEY) ?? "null") as Heards | null;
    if (Array.isArray(q?.items)) return { items: q.items, at: q.at, who: q.who ?? "" };
  } catch {
    // 存壞了就當作沒有。
  }
  return { items: [], at: null, who: "" };
}
export const queue = createStore<Heards>(read());
export function keep(change: Partial<Heards>): void {
  const next = { ...queue.get(), ...change };
  queue.set(next);
  kv.set(KEY, JSON.stringify(next));
}
/** 換人、登出：上一個人的清單不留著。還在認、用別人的身分看時不動。 */
function mineOnly(): void {
  const { state, viewer, viewAs } = sessionStore.get();
  if (viewAs || state === "unknown") return;
  const next = ownHeard(queue.get(), viewer?.id ?? "");
  if (next !== queue.get()) keep(next);
}
sessionStore.subscribe(mineOnly);
mineOnly();

const step = (h: Heard | null) => h && { id: h.tile.id, title: h.tile.title, on: h.course };
player.follow({ next: (id) => step(nextHeard(queue.get().items, id)), last: (id) => step(lastHeard(queue.get().items, id)) });
playing.subscribe(() => {
  const t = playing.get().track;
  if (t?.listen && t.info && t.info.lesson !== queue.get().at) keep({ at: t.info.lesson });
});

clock.subscribe(() => {
  const { track, moved } = playing.get();
  if (track?.listen && track.info && moved) keepSpot(track.info.lesson, clock.get().time);
});

const ask = (q: Record<string, string | undefined>) => api<HeardList>("GET", withQuery("/listen", q));
const start = (id: string, on: string) => player.openLesson(id, { on, listen: true }).catch((e: unknown) => flashText(errorText(e)));
const NONE = "這裡面沒有可以聽的";

/** 聽清單裡的這一筆，順序不變。 */
export function hearAt(h: Heard): void {
  keep({ at: h.tile.id });
  void start(h.tile.id, h.course);
}
/** 現在就聽這一批：排到最前面，從第一筆開始。 */
export function hear(add: readonly Heard[]): void {
  if (!add.length) return flashText(NONE);
  const { items, at } = queue.get();
  keep({ items: hearNow(items, at, add) });
  hearAt(add[0]!);
}
/** 排到後面。清單本來是空的就直接開始聽。 */
export function later(add: readonly Heard[], what: string): void {
  if (!add.length) return flashText(NONE);
  const { items, at } = queue.get();
  const next = hearLater(items, at, add);
  if (next.length === items.length) return flashText("已經在聽課清單裡了");
  keep({ items: next });
  showFlash({ title: "加到聽課清單了", body: what, icon: "headset-outline" });
}
/** 從這一筆開始，聽完這門課：馬上接著播，清單晚一點到。 */
export async function hearCourse(course: string, from: string): Promise<void> {
  const old = queue.get();
  const [got] = await Promise.all([ask({ course, from }).catch((e: unknown) => flashText(errorText(e))), start(from, course)]);
  if (got?.items.length) keep({ items: hearNow(old.items, old.at, got.items) });
}
/** 網址帶來的（/listen?list=清單、?course=課程&from=教材）。 */
export async function hearFrom(q: { list?: string; course?: string; from?: string }): Promise<void> {
  try {
    hear((await ask(q)).items);
  } catch (e) {
    flashText(errorText(e));
  }
}
export async function addLesson(id: string, course: string, title: string): Promise<void> {
  try {
    later((await ask({ ids: `${id}~${course}` })).items, title);
  } catch (e) {
    flashText(errorText(e));
  }
}
export function takeOff(h: Heard): void {
  const old = queue.get().items;
  keep({ items: old.filter((x) => x.tile.id !== h.tile.id) });
  undoBar(`拿掉「${h.tile.title}」了`, () => keep({ items: old }));
}
/** 全部清掉；正在聽的那一筆留著，不會突然沒有聲音。 */
export function clear(): void {
  const old = queue.get();
  const now = playing.get().track;
  keep({ items: old.items.filter((x) => now?.listen && now.info?.lesson === x.tile.id) });
  undoBar("清空聽課清單了", () => keep(old));
}
/** 存到手機：一筆一筆來，不搶正在聽的那一筆的網路；有一筆存不了就說原因，其他的繼續。 */
export async function toPhone(list: readonly Heard[]): Promise<void> {
  const todo = list.filter((h) => saved.get()[h.tile.id] === undefined);
  let ok = 0;
  let why = "";
  for (const h of todo) {
    await saveSound(h).then(
      () => (ok += 1),
      (e: unknown) => (why = errorText(e)),
    );
  }
  if (ok) showFlash({ title: ok === 1 && todo.length === 1 ? "存到手機了" : `${ok} 筆存到手機了`, body: why || "沒有網路也能聽", icon: "headset-outline" });
  else if (why) flashText(why, "bad");
}
export function offPhone(list: readonly Heard[]): void {
  void dropSound(list.map((h) => h.tile.id)).then(() => flashText("手機裡的已經刪掉，有網路時還是可以聽"));
}
/** 打開這一頁時向伺服器對一次：換成新的名稱和封面，已經不能聽的拿掉。沒有網路就照舊的。 */
export async function check(): Promise<void> {
  void findSaved().catch(() => undefined);
  const asked = new Set(queue.get().items.map((x) => x.tile.id));
  if (!asked.size) return;
  const now = await ask({ ids: queue.get().items.map((x) => `${x.tile.id}~${x.course}`).join(",") }).catch(() => null);
  if (!now) return;
  const { items } = queue.get();
  const next = items.flatMap((x) => (asked.has(x.tile.id) ? freshHeard([x], now) : x));
  keep({ items: next });
  if (next.length < items.length) flashText(`有 ${items.length - next.length} 筆下架了或現在不能聽，已經從清單拿掉`);
}
