/** 舞台要跟伺服器說的話，全部集中在這裡。 */
import type { ReelFeed, ReelTab, StageEvent } from "../../../../packages/shared/src/stage.ts";
import { recall, remember } from "./env.ts";

/** 訪客的編號：沒登入也能按讚、記看過；和 App 用同一個（packages/kit 的 session）。 */
function guestId(): string {
  const old = recall("hg:guest");
  if (old && /^[A-Za-z0-9-]{16,64}$/.test(old)) return old;
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  remember("hg:guest", id);
  return id;
}
export class Offline extends Error {}

export async function call<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    const headers: Record<string, string> = { "x-client-platform": "web", "x-guest-id": guestId() };
    if (body !== undefined) headers["content-type"] = "application/json";
    res = await fetch(`/api/v3${path}`, { method, headers, credentials: "same-origin", body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Offline();
  }
  if (!res.ok) throw Object.assign(new Error(String(res.status)), { status: res.status });
  return (res.status === 204 ? undefined : await res.json()) as T;
}
export const feedPath = (tab: ReelTab, cursor: string | null): string => `/reels/feed?tab=${tab}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
export const getFeed = (tab: ReelTab, cursor: string | null): Promise<ReelFeed> => call("GET", feedPath(tab, cursor));
export const putLike = (t: { kind: string; id: string }, on: boolean): Promise<{ likes: number }> => call("PUT", `/likes/${t.kind}/${encodeURIComponent(t.id)}`, { on });
export const putFollow = (t: { kind: string; id: string }, on: boolean): Promise<{ subs: number }> => call("PUT", `/follows/${t.kind}/${encodeURIComponent(t.id)}`, { on });

/** 行為紀錄：關掉頁面時也要送得出去，所以用 sendBeacon（不能帶檔頭，訪客編號放在內容裡）。 */
export function sendEvents(events: StageEvent[], closing: boolean): void {
  const body = JSON.stringify({ guest: guestId(), events });
  try {
    if (closing && navigator.sendBeacon?.("/api/v3/reels/events", new Blob([body], { type: "application/json" }))) return;
  } catch {
    /* 改用一般的送法 */
  }
  void fetch("/api/v3/reels/events", { method: "POST", headers: { "content-type": "application/json", "x-client-platform": "web" }, credentials: "same-origin", keepalive: true, body }).catch(() => undefined);
}
