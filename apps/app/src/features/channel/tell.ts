/** 看了什麼、停了多久：只給「推薦給你」排順序用。先存著，十秒送一次、離開時馬上送；訪客不記。 */
import { api } from "@kit/data";
import { sessionStore } from "@kit/session";
import type { ChannelEvent } from "@shared/locker.ts";

const MOST = 100;
let waiting: ChannelEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
export function flush(): void {
  clearTimeout(timer);
  timer = undefined;
  const events = waiting.splice(0, MOST);
  if (events.length) void api("POST", "/channel/events", { events }, { keepalive: true }).catch(() => undefined);
}
export function tell(e: ChannelEvent): void {
  if (sessionStore.get().state !== "member") return;
  waiting = [...waiting, e].slice(-MOST);
  timer ??= setTimeout(flush, 10_000);
}
