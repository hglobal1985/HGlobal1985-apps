/** 舞台要跟伺服器說的話，全部集中在這裡。 */
import { isGuestId } from "../../../../packages/kit/src/session/core.ts";
import { type Reel, type ReelFeed, type ReelTab, SEEN_COOKIE, SEEN_MAX, type StageEvent, readSeen, seenMark } from "../../../../packages/shared/src/stage.ts";
import { cookie, recall, remember } from "./env.ts";

/** 和 App 用同一個名字（packages/kit/src/session/session.ts；tests/keys.test.ts 會核對）。 */
export const GUEST_KEY = "hglobal:learn:guest-id";
export const VIEW_AS_KEY = "hglobal:learn:view-as";

/** 訪客的編號：沒登入也能按讚、記看過，登入後伺服器會併到會員身上。 */
function guestId(): string {
  const old = recall(GUEST_KEY);
  if (isGuestId(old)) return old;
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  remember(GUEST_KEY, id);
  return id;
}
/** 會員不必帶訪客編號；正在用別人的身分看（只有這個分頁）就告訴伺服器。 */
function headers(): Record<string, string> {
  let as: string | null = null;
  try {
    as = sessionStorage.getItem(VIEW_AS_KEY);
  } catch {
    /* 讀不到就當作沒有 */
  }
  return { "x-client-platform": "web", ...(window.__HG?.who === "member" ? {} : { "x-guest-id": guestId() }), ...(as ? { "x-view-as": as } : {}) };
}
export class Offline extends Error {}

export async function call<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    const h = headers();
    if (body !== undefined) h["content-type"] = "application/json";
    res = await fetch(`/api/v3${path}`, { method, headers: h, credentials: "same-origin", body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Offline();
  }
  if (!res.ok) throw Object.assign(new Error(String(res.status)), { status: res.status, words: await wordsOf(res) });
  return (res.status === 204 ? undefined : await res.json()) as T;
}
/** 伺服器說的原因（例如「只能看不能改」）；網站忙的時候（5xx）一律用同一句話，不用它的。 */
async function wordsOf(res: Response): Promise<string> {
  if (res.status >= 500) return "";
  const x = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return x?.error?.message ?? "";
}
type Ask = { cursor?: string | null; /** 打開別人分享的那一段（整個網址）：第一支放它，後面接平常的推薦。 */ open?: string; /** 正在看的那一支會留著：開場短片少放一支。 */ keep?: boolean };
export const feedPath = (tab: ReelTab, { cursor, open, keep }: Ask = {}): string => `/reels/feed?tab=${tab}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}${open ? `&open=${encodeURIComponent(open)}` : ""}${keep ? "&keep=1" : ""}`;
export const getFeed = (tab: ReelTab, o?: Ask): Promise<ReelFeed> => call("GET", feedPath(tab, o));
type Target = { kind: string; id: string };
export const postLike = (t: Target, on: boolean): Promise<{ on: boolean; n: number }> => call("POST", "/like", { ...t, on });
export const postFollow = (t: Target, on: boolean): Promise<{ on: boolean; n: number }> => call("POST", "/follow", { kind: t.kind, id: t.id, on });

/**
 * 看過的記在 Cookie，下次打開時整頁的第一個請求就帶得到，伺服器才知道要換別支：
 * 開場短片記最近十二支；訪客另外記最近看過的影片（會員的伺服器自己有記）。
 */
const CLIPS = "hg_clip";
const keep = (name: string, v: string) => void (document.cookie = `${name}=${v}; path=/; max-age=2592000; samesite=lax`);
export function saw(r: Reel): void {
  const id = r.target.id;
  if (r.target.kind === "clip") return keep(CLIPS, [id, ...(cookie(CLIPS) ?? "").split(".").filter((x) => x && x !== id)].slice(0, 12).join("."));
  if (window.__HG?.who === "member") return;
  const mark = seenMark(r.id);
  keep(SEEN_COOKIE, [mark, ...readSeen(cookie(SEEN_COOKIE)).filter((x) => x !== mark)].slice(0, SEEN_MAX).join(""));
}

/** 影片真的開始動花了幾毫秒：進「網站健康」的速度（和 App 的 shell/speed.web.ts 同一個打法，只加次數、不記是誰）。 */
const plays: { k: "play" | "yt"; ms: number }[] = [];
export function played(ms: number, yt: boolean): void {
  if (ms > 0 && ms < 120_000) plays.push({ k: yt ? "yt" : "play", ms: Math.round(ms) });
  if (plays.length >= 10) sendPlays();
}
function sendPlays(): void {
  if (plays.length) navigator.sendBeacon?.("/api/v3/speed", new Blob([JSON.stringify({ list: plays.splice(0) })], { type: "application/json" }));
}

/** 行為紀錄：關掉頁面時也要送得出去，所以用 sendBeacon（不能帶檔頭，訪客編號放在內容裡）。 */
export function sendEvents(events: StageEvent[], closing: boolean): void {
  if (closing) sendPlays();
  // v＝這一頁是哪一版（後台看哪一次更新以後變慢）；pad＝自稱 Mac 的新 iPad
  const body = JSON.stringify({ guest: guestId(), v: window.__HG?.v, pad: /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1, events });
  try {
    if (closing && navigator.sendBeacon?.("/api/v3/reels/events", new Blob([body], { type: "application/json" }))) return;
  } catch {
    /* 改用一般的送法 */
  }
  void fetch("/api/v3/reels/events", { method: "POST", headers: { ...headers(), "content-type": "application/json" }, credentials: "same-origin", keepalive: true, body }).catch(() => undefined);
}
