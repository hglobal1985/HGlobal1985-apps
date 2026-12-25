/** 其他頁：有網路就照常；沒有網路（或慢到六秒沒回應）用上次存的，沒存過就清楚說沒網路。 */
import { take } from "./next.ts";
import { H, PAGES } from "./names.ts";
import { clean, isPage, now } from "./store.ts";

/** 打包時填入：沒網路又沒存過時的整頁（apps/learn/src/shell/down.ts）。 */
declare const __OFFLINE__: string;
/** 不留在手機裡的頁：後台、編輯、聊天內容、登入；分享進來的短影音（下次不會是同一個網址）。 */
const PRIVATE = /^\/(admin|studio|chat\/|gate|auth|session|api|line|reel\/)/;
const MOST = 15;
const SLOW_MS = 6000;

export async function page(e: FetchEvent): Promise<Response> {
  const path = new URL(e.request.url).pathname;
  const mine = now();
  const live = (async () => {
    const early = (await e.preloadResponse) as Response | undefined;
    const r = early && early.status !== 204 ? early : await fetch(e.request);
    if (isPage(r) && !PRIVATE.test(path)) e.waitUntil(save(path, r.clone(), mine));
    return r;
  })();
  live.catch(() => undefined);
  const late = new Promise<Response | null>((ok) => setTimeout(() => void saved(path).then(ok), SLOW_MS));
  try {
    return (await Promise.race([live, late])) ?? (await live);
  } catch {
    return (await saved(path)) ?? (await (await caches.open(PAGES)).match("/home")) ?? new Response(__OFFLINE__, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
  }
}
const saved = async (path: string): Promise<Response | null> => (path === "/" ? take(true) : ((await (await caches.open(PAGES)).match(path)) ?? null));
async function save(path: string, r: Response, mine: number): Promise<void> {
  if (path === "/") return; // 短影音另外準備（next.ts）
  const body = await r.arrayBuffer();
  if (mine !== now()) return;
  const c = await caches.open(PAGES);
  await c.delete(path);
  await c.put(path, new Response(body, { headers: clean(r, { [H.until]: "0" }) }));
  const all = (await c.keys()).filter((k) => new URL(k.url).pathname !== "/home");
  for (const k of all.slice(0, Math.max(0, all.length - MOST))) await c.delete(k);
}
