/**
 * 不是 /api 的網址：先轉址（舊網址、換過的代碼、多出來的斜線），再由伺服器畫出第一個畫面和分享預覽卡。
 * 這裡只決定順序；畫面長相在 reel-page.ts、frame-page.ts（負責：2 看），網址是什麼、預覽卡在 domains/share。
 * 網頁分幾段送（inParts）：要先決定的事（轉到別處、找不到、登入 Cookie）都要在送第一個字之前做完。
 */
import { lessonMoved, metaOf, resolveAt } from "../domains/share/index.ts";
import { openWithPass } from "../domains/session/keep.ts";
import type { App } from "../kernel/app.ts";
import type { Ctx } from "../kernel/ctx.ts";
import { HttpError, centralError, redirect } from "../kernel/http.ts";
import { logError } from "../kernel/log.ts";
import { previewOf } from "../kernel/preview.ts";
import { loadSession } from "../kernel/session.ts";
import { type At, type AtKind, HEADS, HEAD_PAGE, MEMBER_CODE, type ReelFeed, type Run, type TabKey, asksAt, atMoved, atUrl, centerTitle, hello, lookMark, movedPath, newsOf, runNow, tabOf, twHour } from "../shared.ts";
import { movedAdmin } from "../../../../packages/shared/src/pages/index.ts";
import { SITE_NAME, tabTitle } from "../../../../packages/shared/src/tab-title.ts";
import { titleOf } from "../../../../packages/shared/src/titles.ts";
import type { Skeleton } from "../../../app/stage/view/frame.ts";
import { upgradingPage } from "./down.ts";
import { festAttr, festNow, festOf, lookNow } from "./fest.ts";
import { fileAt, shellAssets } from "./files.ts";
import { frameRest, frameTop } from "./frame-page.ts";
import { guidePage, wantsGuide } from "./guide.ts";
import { hasNext, pageHeaders } from "./headers.ts";
import { realOf } from "./real.ts";
import { reelJs, reelRest, reelTop } from "./reel-page.ts";
import { type BootData, whoOf } from "./types.ts";

export async function page(c: Ctx, app: App): Promise<Response> {
  if (c.writes) return new Response("這個網址不能這樣用", { status: 405, headers: { allow: "GET, HEAD", "content-type": "text/plain; charset=utf-8" } });
  if (c.env.CLOSED === "1") return down(c);
  // 手機已經有存好的短影音頁：瀏覽器順便來問的這一次，回空的就好；順便說現在是哪一版、哪一款佈景，它才知道存的舊了沒有。
  if (hasNext(c.url.pathname, c.req.headers)) return new Response(null, { status: 204, headers: { "cache-control": "no-store", ...(await marksOf(c)) } });
  try {
    return await open(c, app);
  } catch (e) {
    if (!(e instanceof HttpError) && !centralError(e)) c.after(logError(c, "畫第一個畫面", e, { who: c.real?.id ?? "", version: c.env.GIT_SHA ?? "" }), "記錄錯誤");
    return down(c);
  }
}
/** 停機、出錯：整頁「網站正在升級中」，會自己再試；這時候放好的登入 Cookie 照樣帶回去（finish 會加）。 */
async function down(c: Ctx): Promise<Response> {
  // 過節時是那一款的樣子；資料庫正忙就不等了，手機自己記得上次看到的日期。
  const runs = await Promise.race([festNow(c), new Promise<Run[]>((ok) => setTimeout(() => ok([]), 250))]);
  return new Response(upgradingPage(festAttr(runs, c.ms)), { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "180" } });
}
/** 轉到自己網站裡的網址：開頭一定只有一條斜線，不可以被帶去別的網站。 */
const to = (path: string, status: 302 | 308 = 302): Response => redirect(path.replace(/^[/\\]+/, "/"), status, { "cache-control": "no-store" });

async function open(c: Ctx, app: App): Promise<Response> {
  const search = c.url.search;
  const path = c.url.pathname.replace(/\/{2,}/g, "/").replace(/(?!^)\/$/, "");
  if (path !== c.url.pathname) return to(path + search, 308);

  const site = app.site.find("GET", path);
  if (site) {
    c.params = site.params;
    return (await site.route.run(c)) as Response;
  }
  const file = await fileAt(c, path);
  if (file) return file;
  // 主畫面的圖示第一次打開（/?t=通行證）：先換成登入，再轉到乾淨的網址。
  const entered = await openWithPass(c);
  if (entered) return entered;
  const moved = movedPath(path, search) ?? movedAdmin(path, search);
  if (moved) return to(moved);
  if (path.startsWith("/dev/") && c.env.DEV !== "1") return frame(c, app, path, search, NONE);

  await loadSession(c);
  let at: At | null = null;
  if (asksAt(path, search)) {
    // 會員中心剛好沒有回答：先畫外框，App 會自己再問；不可以說成沒有這一頁。
    at = await resolveAt(c, path, search).catch((e: unknown) => (centralError(e) || (e instanceof HttpError && (e.status === 503 || e.status === 429)) ? null : Promise.reject(e)));
    if (at?.to) return to(atMoved(at.to, path, search), MEMBER_CODE.test(path.split("/")[1]!) ? 308 : 302);
    const away = at?.kind === "course" && search ? lessonMoved(await c.catalog(), at.id, search) : null;
    if (away) return to(away);
  }
  return frame(c, app, path, search, at);
}
/** 找課那幾區自己的整頁（每一區標題右邊的「全部」）：名稱後台改得到，和 App 裡的標題寫一樣的字。 */
async function headTitle(c: Ctx, path: string, search: string): Promise<string | undefined> {
  const key = HEADS.find((k) => HEAD_PAGE[k] === path || HEAD_PAGE[k] === path + search);
  return key && (await c.settings("heads")).list.find((x) => x.key === key)?.title;
}
const NONE: At = { kind: "none", id: "", to: null, first: [] };

async function frame(c: Ctx, app: App, path: string, search: string, at: At | null): Promise<Response> {
  const ua = c.req.headers.get("user-agent") ?? "";
  const [assets, card, runs] = await Promise.all([shellAssets(c), metaOf(c, path, search, at), festNow(c)]);
  const fest = festOf(runs, assets, c.ms);
  const reels = path === "/" || path.startsWith("/reel/");
  const zone = await headTitle(c, path, search);
  const title = (path.startsWith("/album/") ? card.name : null) ?? zone ?? titleOf(path) ?? at?.title ?? (at?.kind === "none" ? "找不到這一頁" : asksAt(path, search) ? "" : undefined);
  // 還不知道叫什麼的先用預覽卡的名字，App 接手後會自己改；短影音只寫站名。
  const meta = { ...card, ...(reels || title ? { tab: tabTitle(reels ? "" : title) } : {}) };
  // LINE、Facebook 等 App 的內建瀏覽器：先給很小的那一頁，按了才用手機自己的瀏覽器打開。
  if (wantsGuide(path, ua, c.req.headers.get("cookie"))) return new Response(guidePage({ meta, assets, fest }), { headers: pageHeaders(assets, "guide") });

  // 分享出來的短影音：那一段排第一支，後面接他自己的推薦。
  const shared = path !== "/" || c.q("rp") || c.q("c") || c.q("reel") ? `&open=${encodeURIComponent(c.url.href)}` : "";
  const ask = async () => {
    const asked = c.viewer ? (app.inside(c, "/notices/pulse").catch(() => null) as Promise<{ chat?: number; n?: number } | null>) : null;
    const [boot, feed] = await Promise.all([
      app.boot(c, path, search, at ? { [atUrl(path, search)]: at } : {}),
      reels ? (app.inside(c, `/reels/feed?tab=for${shared}`).catch(() => null) as Promise<ReelFeed | null>) : null,
    ]);
    // 聊天的紅色數字不值得讓整頁等：晚一點點就算了，App 會自己再問。
    const pulse = asked && (await Promise.race([asked, new Promise<null>((ok) => setTimeout(() => ok(null), 50))]));
    if (asked) c.after(asked, "聊天數字");
    if (pulse) boot.data["/notices/pulse"] = pulse;
    return { boot, feed, unread: newsOf({ n: pulse?.n ?? 0, chat: pulse?.chat ?? 0 }) };
  };
  const rest = (x: { boot: BootData | null; feed: ReelFeed | null; unread: number }): string[] => {
    const both = { who: whoOf(x.boot ?? c), boot: x.boot, assets, meta, ua, unread: x.unread };
    if (reels) return reelRest({ ...both, feed: x.feed, ...(x.feed?.lost ? { lost: x.feed.lost } : {}) });
    return [frameRest({ ...both, ...(at ? { kind: at.kind } : {}), real: realOf({ path, search, at, boot: x.boot, assets, ua, ms: c.ms }, (e) => c.after(logError(c, "先畫真的內容", e, { version: c.env.GIT_SHA ?? "" }), "記錄錯誤")) })];
  };
  // 網頁的開頭已經送出去了，這裡出錯（查不到、畫不出來）不能再改成「升級中」那一頁：後面給沒有資料的，舞台和 App 會自己再問。
  const late = () =>
    ask()
      .then(rest)
      .catch((e: unknown) => {
        if (!(e instanceof HttpError) && !centralError(e)) c.after(logError(c, "畫第一個畫面", e, { who: c.real?.id ?? "", version: c.env.GIT_SHA ?? "" }), "記錄錯誤");
        return rest({ boot: null, feed: null, unread: 0 });
      });
  // 離線程式存看過的頁時要知道是誰的；看預覽版時不可以存進手機，關掉預覽以後才不會又打開它。
  const headers = { ...pageHeaders(assets, previewOf(c) ? "guide" : "page"), "x-hg-who": c.viewer?.id ?? (c.unknown ? "?" : "-"), "x-hg-ver": assets.v, ...lookHead(lookMark(assets.look ?? "", runNow(runs, c.ms))) };
  if (reels) return inParts(c, reelTop({ meta, assets, fest }), late, { headers: { ...headers, ...early(card.first) } }, reelJs(assets));
  const kind = at?.kind;
  // 首頁的標題是打招呼（App 畫的也是這一句）；瀏覽器分頁上還是寫「首頁」。
  const hi = path === "/home" ? { title: [hello(twHour(c.ms)), c.viewer?.name].filter(Boolean).join("，"), sub: SITE_NAME } : zone && path === "/find" ? { title, back: true, skeleton: "cards" as const } : { title, sub: path === "/me" && c.viewer?.center ? centerTitle(c.viewer.center.name) : undefined };
  const top = frameTop({ meta, assets, fest, tab: tabOf(path) ?? (kind ? TAB_OF[kind] : null), ...hi, ...(kind ? { skeleton: SKELETON[kind] } : {}) });
  return inParts(c, top, late, { headers, status: kind === "none" ? 404 : 200 });
}
const lookHead = (look: string): Record<string, string> => (look ? { "x-hg-look": look } : {});
const marksOf = (c: Ctx): Promise<Record<string, string>> => Promise.all([shellAssets(c), lookNow(c)]).then(([a, look]) => ({ "x-hg-ver": a.v, ...lookHead(look) }), () => ({}));
/** 分享的那一支長什麼樣子早就知道：寫在檔頭，手機還沒收到網頁就開始抓封面。奇怪的網址不寫。 */
const early = (image: string | null | undefined): Record<string, string> => (image && /^[\w\-./?&=%:~+]+$/.test(image) ? { link: `<${image}>; rel=preload; as=image; fetchpriority=high` } : {});
/** 第一支等這麼久還沒查好，就先送程式。手機收開頭那一段、回覆一次大約就是這麼久，等它不會讓網路空著。 */
const FIRST_MS = 120;
/** 開頭馬上送，其他查好再送。查資料要馬上開始，不可以等瀏覽器來拿。js＝排在第一段後面的程式。 */
function inParts(c: Ctx, top: string, late: () => Promise<string[]>, init: ResponseInit, js = ""): Response {
  if (c.req.method === "HEAD") return new Response(null, init);
  const text = new TextEncoder();
  const rest = late();
  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      const send = (s: string) => void (s && out.enqueue(text.encode(s)));
      send(top);
      const slow = js && (await Promise.race([rest.then(() => false), new Promise<boolean>((ok) => setTimeout(() => ok(true), FIRST_MS))]));
      if (slow) send(js);
      const [first = "", ...more] = await rest;
      send(first);
      if (!slow) send(js);
      send(more.join(""));
      out.close();
    },
  });
  return new Response(body, init);
}
const TAB_OF: Record<AtKind, TabKey | null> = { course: "find", series: "find", brand: "find", center: "find", person: "find", locker: "find", list: "find", recipe: "find", pick: "find", none: null };
const SKELETON: Record<AtKind, Skeleton> = { course: "play", series: "cards", brand: "cards", center: "cards", person: "cards", locker: "list", list: "list", recipe: "course", pick: "list", none: "none" };
