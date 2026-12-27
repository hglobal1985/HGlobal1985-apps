/**
 * 短影音以外的每一頁（從圖示、連結、重新打開進來的）。
 *  ・以前開過的：馬上給上次的，新的在背後抓好留給下一次；畫面上的資料由 App 自己換成最新的。
 *  ・沒開過、自己按重新整理的：照常問伺服器；六秒沒回應、沒有網路，用上次存的。
 *  ・沒開過、也沒有網路：用存好的首頁把 App 打開，看過的內容 App 會從手機裡拿（packages/kit/src/data/shelf.web.ts）。
 */
import { take } from "./next.ts";
import { H, markKept, NEXT, PAGES } from "./names.ts";
import { clean, isPage, net, now, onlyNew, swapped, tellLook } from "./store.ts";

/** 打包時填入：沒網路又沒存過時的整頁（apps/learn/src/shell/down.ts）。 */
declare const __OFFLINE__: string;
/** 不留在手機裡的頁：後台、編輯、聊天內容、登入；一次性的邀請；分享進來的短影音（下次不會是同一個網址）。 */
const PRIVATE = /^\/(admin|studio|chat\/|gate|auth|session|api|line|reel\/|join\/|review-invite\/|invite\/)/;
const MOST = 15;
const SLOW_MS = 6000;
/** 放超過這麼久的不直接給：先問伺服器。 */
const GOOD_MS = 3 * 86400_000;
const HOME = "/home";

/** 人自己按了重新整理。 */
export const RELOAD = /^(reload|no-cache|no-store)$/;
/** 主畫面 App 重開時會先開首頁、馬上再換到上次那一頁（stage/run/head.ts）：那一下重新載入不是人按的。 */
let given = 0;
export const homeGiven = (): void => void (given = Date.now());

export async function page(e: FetchEvent): Promise<Response> {
  const { pathname: path, search } = new URL(e.request.url);
  const mine = now();
  // 自己按重新整理的人要看最新的；網址後面還帶東西的（指定哪一個教材…）要讓伺服器決定。
  const again = RELOAD.test(e.request.cache) && Date.now() - given > 5000;
  const kept = again || search ? Promise.resolve(null) : recent(path);
  const live = (async () => {
    const early = (await e.preloadResponse) as Response | undefined;
    const r = early && early.status !== 204 ? early : await fetch(e.request);
    if (isPage(r)) e.waitUntil(onlyNew(r).then(async () => (await kept) && tellLook(e.resultingClientId, r)).catch(() => undefined));
    if (isPage(r) && !PRIVATE.test(path)) e.waitUntil(save(path, r.clone(), mine).catch(() => undefined));
    return r;
  })();
  e.waitUntil(live.catch(() => undefined));
  const had = await kept;
  if (had) return had;
  const late = new Promise<Response | null>((ok) => setTimeout(() => void saved(path).then(ok), SLOW_MS));
  try {
    return (await Promise.race([live, late])) ?? (await live);
  } catch {
    return (await saved(path)) ?? (await saved(HOME)) ?? new Response(__OFFLINE__, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
  }
}
/** 存過的那一頁。登入的小記號對不上（那時候是會員、現在沒有登入）就當作沒有：網路慢、沒有網路時也一樣。 */
async function saved(path: string): Promise<Response | null> {
  if (path === "/") return take(true);
  const r = await (await caches.open(PAGES)).match(path);
  return r && !(await swapped(r)) ? r : null;
}
async function recent(path: string): Promise<Response | null> {
  const r = path === "/" ? null : await saved(path).catch(() => null);
  return r && Date.now() - Number(r.headers.get(H.at)) < GOOD_MS ? r : null;
}
async function save(path: string, r: Response, mine: number): Promise<void> {
  const who = r.headers.get("x-hg-who");
  // 短影音另外準備（next.ts）；這一刻不知道是誰的不存。
  if (path === "/" || !who || who === "?") return;
  const text = await r.text();
  // 網頁的後半沒有查到資料（伺服器那一刻剛好忙）：不存，留著原本那一份。
  if (mine !== now() || text.includes('"boot":null}</script>')) return;
  const body = markKept(text);
  const c = await caches.open(PAGES);
  await c.delete(path);
  await c.put(path, new Response(body, { headers: clean(r, { [H.who]: who, [H.at]: String(Date.now()) }) }));
  await onlyNew(r);
  const all = (await c.keys()).filter((k) => new URL(k.url).pathname !== HOME);
  for (const k of all.slice(0, Math.max(0, all.length - MOST))) await c.delete(k);
}
/** 存著的整頁裡有沒有別人的（在別的地方登出了、換了帳號，這裡都不會經過登入登出的網址）。 */
export async function others(me: string): Promise<boolean> {
  for (const name of [NEXT, PAGES]) {
    const box = await caches.open(name);
    for (const k of await box.keys()) {
      const who = (await box.match(k))?.headers.get(H.who);
      if (who && who !== me) return true;
    }
  }
  return false;
}
/** 沒網路時任何一頁都靠首頁這一份把 App 打開：閒下來先存好，一天換一次。 */
export async function shell(): Promise<void> {
  if (net() === "none" || (await recentHome())) return;
  const mine = now();
  const r = await fetch(HOME, { cache: "no-store" });
  if (isPage(r)) await save(HOME, r, mine);
}
const recentHome = async (): Promise<boolean> => {
  const r = await saved(HOME);
  return !!r && Date.now() - Number(r.headers.get(H.at)) < 86400_000;
};
