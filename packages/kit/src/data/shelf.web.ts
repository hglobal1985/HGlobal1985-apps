/**
 * 看過的內容存一份在手機裡（網頁版，用瀏覽器的 Cache Storage）。做兩件事：
 *  ① 關掉再打開：先畫上次看到的，新的到了再換，不會一片空白。
 *  ② 沒有網路：看過的課程、中心、課表、講義照樣看得到。
 * 畫面不用管這裡：useApi／useMore 自己會存、自己會拿（query.ts）。講義由檢視畫面叫 keepDoc／keptDoc。
 */
import { BIGGEST_DOC, DOCS, LONGEST, MOST, MOST_DOCS, OF, SHELF, SOUNDS } from "./shelf-rules.ts";

export type Kept = { data: unknown; /** 同一版程式存的。舊版存的可能少了新畫面要用的欄位，有網路時不可以先拿來畫。 */ same: boolean };
const at = (path: string): string => `/__kept${path}`;
const ver = (): string => (window as { __BOOT__?: { sha?: string } }).__BOOT__?.sha ?? "";
const idle = (fn: () => void): void => void (typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1200));

/** 等畫面閒下來再一起存，不跟正在畫的搶。 */
const waiting = new Map<string, { who: string; data: unknown }>();
let soon = false;
export function keep(path: string, who: string, data: unknown): void {
  waiting.set(path, { who, data });
  if (soon) return;
  soon = true;
  idle(() => void flush().catch(() => undefined)); // 私密模式、空間滿了：存不了就算了
}
async function flush(): Promise<void> {
  soon = false;
  const jobs = [...waiting];
  waiting.clear();
  const box = await caches.open(SHELF);
  for (const [path, { who, data }] of jobs) {
    const text = JSON.stringify(data);
    if (text.length <= LONGEST) await box.put(at(path), new Response(text, { headers: { "content-type": "application/json", [OF.who]: who, [OF.ver]: ver() } }));
  }
  await trim(box, MOST);
}
/** 存進去的排在最後面，所以最前面的就是最舊的。 */
async function trim(box: Cache, most: number): Promise<void> {
  const all = await box.keys();
  for (const k of all.slice(0, Math.max(0, all.length - most))) await box.delete(k);
}
export async function kept(path: string, who: string): Promise<Kept | null> {
  const mine = waiting.get(path);
  if (mine) return mine.who === who ? { data: mine.data, same: true } : null;
  try {
    const r = await caches.match(at(path), { cacheName: SHELF });
    return r && r.headers.get(OF.who) === who ? { data: await r.json(), same: r.headers.get(OF.ver) === ver() } : null;
  } catch {
    return null;
  }
}
/** 伺服器說沒有了、不能看了：存的那一份也丟掉。 */
export function unkeep(path: string): void {
  waiting.delete(path);
  void open(SHELF, (box) => box.delete(at(path)));
}
/** 登出：全部清掉。 */
export function clearKept(): void {
  waiting.clear();
  for (const name of [SHELF, DOCS, SOUNDS]) void open(name, () => caches.delete(name));
}
const open = async <T>(name: string, run: (box: Cache) => Promise<T>): Promise<T | null> => {
  try {
    return await run(await caches.open(name));
  } catch {
    return null;
  }
};

/** 看過的講義：打開以後在背後存一份原檔（太大的、開省流量的不存）。 */
export async function keepDoc(id: string, who: string, url: string, size: number): Promise<void> {
  if (!(size > 0 && size <= BIGGEST_DOC) || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  await open(DOCS, async (box) => {
    if (await box.match(`/__doc/${id}`)) return;
    const r = await fetch(url, { credentials: "include" });
    if (r.status !== 200) return;
    await box.put(`/__doc/${id}`, new Response(await r.blob(), { headers: { "content-type": r.headers.get("content-type") ?? "application/octet-stream", [OF.who]: who } }));
    await trim(box, MOST_DOCS);
  });
}
/** 存過的那一份；沒有就是 null。用完自己 URL.revokeObjectURL。 */
export const keptDoc = (id: string, who: string): Promise<string | null> =>
  open(DOCS, async (box) => {
    const r = await box.match(`/__doc/${id}`);
    return r && r.headers.get(OF.who) === who ? URL.createObjectURL(await r.blob()) : null;
  });
