/**
 * 手機先存著的聊天：一打開就有上次的內容，不用等網路。
 * 只放在這支手機；登出、換人就整份清掉；用別人的身分看時不讀也不寫。
 * 名字：home＝清單第一頁、r:房間＝最後幾十則、draft:房間＝打到一半的字、out＝還沒傳出去的。
 */
import { AppState } from "react-native";
import { sessionStore } from "@kit/session";
import { kv } from "@kit/store";

const HEAD = "hg:chat";
const at = (name: string): string => `${HEAD}:${name}`;
/** 最多存幾間聊天室；一份最長幾個字（手機給網站的空間不多）。 */
const ROOMS = 20;
const LONGEST = 60_000;
type Head = { me: string; names: string[] };

/** 正在使用的人；沒登入、還在認、用別人的身分看時是 null。 */
export function chatMe(): string | null {
  const s = sessionStore.get();
  return s.viewAs || s.state === "guest" ? null : (s.viewer?.id ?? null);
}
/** 換了人（登入、登出、換身分看）就叫：把手上的東西丟掉重來。 */
export function onPerson(fn: () => void): void {
  let was = chatMe();
  sessionStore.subscribe(() => {
    const now = chatMe();
    if (now === was) return;
    was = now;
    fn();
  });
}
let head: Head | null = null;
function mine(): Head | null {
  const me = chatMe();
  if (!me) return null;
  head ??= parse<Head>(kv.get(HEAD));
  if (head && head.me !== me) wipe();
  return (head ??= { me, names: [] });
}
function parse<T>(text: string | null): T | null {
  try {
    return JSON.parse(text ?? "null") as T | null;
  } catch {
    return null;
  }
}
/** 整份清掉。 */
export function wipe(): void {
  const old = head ?? parse<Head>(kv.get(HEAD));
  for (const n of old?.names ?? []) kv.del(at(n));
  kv.del(HEAD);
  head = null;
  waiting.clear();
}
export function readKept<T>(name: string): T | null {
  const w = waiting.get(name);
  if (w) return w() as T | null;
  return mine()?.names.includes(name) ? parse<T>(kv.get(at(name))) : null;
}

const waiting = new Map<string, () => unknown>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** 晚一點存（一直在變的東西不要每次都寫）；get 回 null＝刪掉。 */
export function keepSoon(name: string, get: () => unknown): void {
  if (!chatMe()) return;
  waiting.set(name, get);
  timer ??= setTimeout(flushKept, 600);
}
export function flushKept(): void {
  clearTimeout(timer);
  timer = undefined;
  const h = mine();
  const jobs = [...waiting];
  waiting.clear();
  if (!h) return;
  for (const [name, get] of jobs) {
    const v = get();
    const text = v === null || v === undefined ? "" : JSON.stringify(v);
    h.names = h.names.filter((n) => n !== name);
    if (!text || text.length > LONGEST) kv.del(at(name));
    else {
      kv.set(at(name), text);
      h.names.push(name);
    }
  }
  // 太久沒看的聊天室先丟掉。
  const rooms = h.names.filter((n) => n.startsWith("r:"));
  for (const n of rooms.slice(0, Math.max(0, rooms.length - ROOMS))) {
    kv.del(at(n));
    h.names = h.names.filter((x) => x !== n);
  }
  kv.set(HEAD, JSON.stringify(h));
}
// 縮小、關掉之前先存好；確定登出了就清掉。
AppState.addEventListener("change", (s) => void (s !== "active" && waiting.size && flushKept()));
const onSession = (): void => void (sessionStore.get().state === "guest" && !sessionStore.get().viewAs && wipe());
sessionStore.subscribe(onSession);
onSession();
