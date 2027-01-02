/**
 * 聽課模式「存到手機」：把這一筆的聲音整個放進瀏覽器的箱子，沒網路（搭飛機、收訊不好）也能聽，也不花流量。
 * 自己按了才存；登出、換人登入時整箱清掉（kit 的 clearKept、離線程式）。伺服器說不能聽了，存的也丟掉。
 */
import type { PlayInfo } from "@shared/watch/course.ts";
import type { Heard } from "@shared/watch/listen.ts";
import { api, mine, RequestError } from "@kit/data";
import { OF, SOUNDS } from "@kit/data/shelf-rules.ts";
import { createStore, kv } from "@kit/store";
import { OPUS } from "../player/opus-can";

export const CAN_SAVE = typeof caches !== "undefined";
/** 教材編號 → 存到幾成；100＝存好了。 */
export const saved = createStore<Readonly<Record<string, number>>>({});
const SOUND = "/__sound/";
const INFO = "/__sound-info/";
const who = (): string => mine() ?? "";
const mark = (id: string, pct: number | null): void => {
  const { [id]: _, ...rest } = saved.get();
  saved.set(pct === null ? rest : { ...rest, [id]: pct });
};

/** 這支手機裡存了哪些（打開聽課頁時看一次）。 */
export async function findSaved(): Promise<void> {
  if (!CAN_SAVE) return;
  const box = await caches.open(SOUNDS);
  const ids: string[] = [];
  for (const k of await box.keys()) {
    const path = new URL(k.url).pathname;
    if (path.startsWith(INFO) && (await box.match(k))?.headers.get(OF.who) === who()) ids.push(decodeURIComponent(path.slice(INFO.length)));
  }
  saved.set({ ...Object.fromEntries(ids.map((id) => [id, 100])), ...Object.fromEntries(Object.entries(saved.get()).filter(([, n]) => n < 100)) });
}

/** 一邊下載一邊寫進去，一小時的課也不會把記憶體吃光。 */
export async function saveSound(h: Heard): Promise<void> {
  const id = h.tile.id;
  if (saved.get()[id] !== undefined) return;
  mark(id, 0);
  try {
    const [info, { url }] = await Promise.all([api<PlayInfo>("GET", `/lessons/${id}/play?on=${encodeURIComponent(h.course)}`), api<{ url: string }>("GET", `/lessons/${id}/sound${OPUS ? "?opus=1" : ""}`)]);
    const res = await fetch(url, { credentials: url.startsWith("/") ? "include" : "omit" });
    if (res.status !== 200 || !res.body) throw new RequestError("聲音檔下載不了，請再試一次", 0);
    const total = Number(res.headers.get("content-length")) || 0;
    let had = 0;
    const count = new TransformStream<Uint8Array, Uint8Array>({
      transform(part, to) {
        had += part.length;
        const pct = total ? Math.min(99, Math.floor((had / total) * 100)) : 0;
        if (pct > (saved.get()[id] ?? 0)) mark(id, pct);
        to.enqueue(part);
      },
    });
    const box = await caches.open(SOUNDS);
    const head = { [OF.who]: who() };
    await box.put(SOUND + id, new Response(res.body.pipeThrough(count), { headers: { ...head, "content-type": res.headers.get("content-type") ?? "audio/mpeg" } }));
    // 聲音整個到了才寫這一份；中途斷掉的不算存好。
    await box.put(INFO + id, new Response(JSON.stringify(info), { headers: { ...head, "content-type": "application/json" } }));
    mark(id, 100);
  } catch (e) {
    mark(id, null);
    void dropSound([id]);
    throw (e as { name?: string }).name === "QuotaExceededError" ? new RequestError("手機的空間不夠了，刪掉一些再存", 0) : e;
  }
}
export async function dropSound(ids: readonly string[]): Promise<void> {
  if (!CAN_SAVE) return;
  const box = await caches.open(SOUNDS);
  for (const id of ids) {
    mark(id, null);
    await Promise.all([box.delete(SOUND + id), box.delete(INFO + id)]);
  }
}

const SPOTS = "hg:listen:spots";
const spots = (): Record<string, number> => {
  try {
    return (JSON.parse(kv.get(SPOTS) ?? "{}") as Record<string, number> | null) ?? {};
  } catch {
    return {};
  }
};
/** 存在手機裡的聽到第幾秒：沒網路時問不到伺服器，照這裡接著聽。 */
export function keepSpot(id: string, sec: number): void {
  const all = spots();
  if (saved.get()[id] !== 100 || Math.abs((all[id] ?? 0) - sec) < 5) return;
  kv.set(SPOTS, JSON.stringify({ ...Object.fromEntries(Object.entries(all).filter(([k]) => saved.get()[k] === 100)), [id]: Math.floor(sec) }));
}

/** 正在播的、先準備好的下一筆都還要用，留最近三個。 */
const urls: string[] = [];
/** 手機裡存的那一份，聲音換成手機裡的檔；沒有存＝null。 */
export async function savedPlay(id: string): Promise<PlayInfo | null> {
  if (!CAN_SAVE) return null;
  const box = await caches.open(SOUNDS).catch(() => null);
  const [info, sound] = await Promise.all([box?.match(INFO + id), box?.match(SOUND + id)]);
  if (!info || !sound || info.headers.get(OF.who) !== who()) return null;
  const url = URL.createObjectURL(await sound.blob());
  urls.push(url);
  if (urls.length > 3) URL.revokeObjectURL(urls.shift()!);
  const i = (await info.json()) as PlayInfo;
  const at = spots()[id] ?? i.from;
  const over = at !== null && (at < i.start + 5 || (i.end !== null && at > i.end - 15));
  return { ...i, sound: url, opus: null, from: over ? null : at };
}
