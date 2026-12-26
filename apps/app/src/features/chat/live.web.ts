/**
 * 即時連線（網頁版）：有新訊息、已讀、收回，伺服器馬上送過來。
 * 斷了自己接回去，越久越慢地試；縮小時告訴伺服器「沒有在看」，手機才會響。
 */
import { createStore } from "@kit/store";
import { apiUrl } from "@kit/data";
import type { ChatPacket } from "@shared/chat.ts";
import type { LiveOf } from "./live.ts";

export type { LiveOf } from "./live.ts";
export const linked = createStore(false);
/** 斷線後隔幾秒再試。 */
const WAITS = [1, 2, 4, 8, 15, 30, 60, 120];
const PING = 30_000;
/** 這麼久沒有聲音＝其實已經斷了（換了網路、手機睡著）。 */
const DEAD = 70_000;

let of: LiveOf | null = null;
let ws: WebSocket | null = null;
let tries = 0;
let heard = 0;
let again: ReturnType<typeof setTimeout> | undefined;
let beat: ReturnType<typeof setTimeout> | undefined;
let room = 0;

const front = (): boolean => document.visibilityState === "visible";
export const watching = (): boolean => front() && document.hasFocus();
export function onWatching(fn: () => void): () => void {
  document.addEventListener("visibilitychange", fn);
  for (const k of ["focus", "blur"]) window.addEventListener(k, fn);
  return () => {
    document.removeEventListener("visibilitychange", fn);
    for (const k of ["focus", "blur"]) window.removeEventListener(k, fn);
  };
}
const send = (text: string): void => void (ws?.readyState === 1 && ws.send(text));
const tellLook = (): void => send(`look:${watching() ? room : 0}`);
export function look(conv: number): void {
  if (conv === room) return;
  room = conv;
  tellLook();
}

function dial(): void {
  clearTimeout(again);
  again = undefined;
  if (!of || ws) return;
  const url = new URL(apiUrl("/chat/live"), window.location.href);
  url.protocol = url.protocol.replace("http", "ws");
  let mine: WebSocket;
  try {
    mine = ws = new WebSocket(url);
  } catch {
    return later();
  }
  const mineStill = () => ws === mine;
  mine.onmessage = (e) => {
    if (!mineStill()) return;
    heard = Date.now();
    if (typeof e.data !== "string" || e.data === "pong") return;
    let p: ChatPacket;
    try {
      p = JSON.parse(e.data) as ChatPacket;
    } catch {
      return;
    }
    if (!linked.get()) {
      // 一接上先送來現在的版本。
      tries = 0;
      linked.set(true);
      tellLook();
      of?.up(p.v);
    } else of?.take(p);
  };
  mine.onclose = (e) => {
    if (!mineStill()) return;
    drop();
    if (e.code === 4001) of?.out();
    else if (e.code === 4000) dial();
    else later();
  };
  heard = Date.now();
  beat = setTimeout(pulse, PING);
}
function pulse(): void {
  if (!ws) return;
  if (Date.now() - heard > DEAD) {
    drop();
    return dial();
  }
  send("ping");
  beat = setTimeout(pulse, PING);
}
/** 放掉現在這一條。 */
function drop(): void {
  const old = ws;
  ws = null;
  clearTimeout(beat);
  linked.set(false);
  try {
    old?.close();
  } catch {
    /* 已經關了 */
  }
}
function later(): void {
  if (!of || again !== undefined) return;
  // 縮小的時候不用一直試，回到前景會馬上接。
  if (!front()) return;
  const s = WAITS[Math.min(tries++, WAITS.length - 1)]!;
  again = setTimeout(dial, s * 1000 * (0.8 + Math.random() * 0.4));
}
/** 回到前景、網路回來了：馬上看看還通不通。 */
function wake(): void {
  if (!of) return;
  tellLook();
  if (!front()) return;
  if (ws && Date.now() - heard > 5000) {
    // iPhone 切出去十幾秒連線就斷了，卻不一定會說（看起來還是通的）：回來先問一聲，三秒沒回就重接。
    const old = ws;
    const at = heard;
    send("ping");
    setTimeout(() => {
      if (ws !== old || heard !== at) return;
      drop();
      dial();
    }, 3000);
  } else if (!ws) {
    tries = 0;
    dial();
  }
}
const bye = (): void => drop();

export function startLive(on: LiveOf): () => void {
  of = on;
  document.addEventListener("visibilitychange", wake);
  for (const k of ["focus", "blur", "online", "pageshow"]) window.addEventListener(k, wake);
  window.addEventListener("pagehide", bye);
  dial();
  return () => {
    of = null;
    clearTimeout(again);
    again = undefined;
    drop();
    document.removeEventListener("visibilitychange", wake);
    for (const k of ["focus", "blur", "online", "pageshow"]) window.removeEventListener(k, wake);
    window.removeEventListener("pagehide", bye);
  };
}
