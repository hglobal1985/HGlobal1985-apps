/** 舞台要跟伺服器說的話，全部集中在這裡。 */
import { isGuestId } from "../../../../packages/kit/src/session/core.ts";
import type { ReelFeed, ReelTab, StageEvent } from "../../../../packages/shared/src/stage.ts";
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

/** 看過的開場短片（最近十二支）：下次打開時伺服器從這裡知道要換別支。用 Cookie，整頁第一次請求就帶得過去。 */
const CLIPS = "hg_clip";
export function sawClip(id: string): void {
  const rest = (cookie(CLIPS) ?? "").split(".").filter((x) => x && x !== id);
  document.cookie = `${CLIPS}=${[id, ...rest].slice(0, 12).join(".")}; path=/; max-age=2592000; samesite=lax`;
}

/** 行為紀錄：關掉頁面時也要送得出去，所以用 sendBeacon（不能帶檔頭，訪客編號放在內容裡）。 */
export function sendEvents(events: StageEvent[], closing: boolean): void {
  const body = JSON.stringify({ guest: guestId(), events });
  try {
    if (closing && navigator.sendBeacon?.("/api/v3/reels/events", new Blob([body], { type: "application/json" }))) return;
  } catch {
    /* 改用一般的送法 */
  }
  void fetch("/api/v3/reels/events", { method: "POST", headers: { ...headers(), "content-type": "application/json" }, credentials: "same-origin", keepalive: true, body }).catch(() => undefined);
}
