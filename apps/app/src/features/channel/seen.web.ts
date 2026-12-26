/**
 * 哪幾張卡片現在露出一半以上：停了多久記下來；最上面那一支影片自己靜音播（live＝它的編號）。
 * 滑走、換頁、切到別的 App 都算離開。
 */
import { type RefObject, useEffect } from "react";
import type { HostInstance } from "react-native";
import { createStore } from "@kit/store";
import { flush, tell } from "./tell.ts";

export const live = createStore<string | null>(null);
type Card = { id: string; plays: boolean; since: number };
const cards = new Map<Element, Card>();
let eye: IntersectionObserver | undefined;

const seeing = (): boolean => document.visibilityState === "visible";
/** 停了幾秒：一秒以上才算出現過。 */
function leave(x: Card): void {
  if (!x.since) return;
  const sec = (performance.now() - x.since) / 1000;
  x.since = 0;
  if (sec < 1) return;
  tell({ id: x.id, kind: "show" });
  tell({ id: x.id, kind: "dwell", sec: Math.min(600, Math.round(sec * 10) / 10) });
}
/** 露出來的影片裡最上面那一支。 */
function pick(): void {
  const on = [...cards].filter(([, x]) => x.since && x.plays).map(([el, x]) => ({ id: x.id, top: el.getBoundingClientRect().top }));
  live.set(seeing() ? (on.sort((a, b) => a.top - b.top)[0]?.id ?? null) : null);
}
function look(list: readonly IntersectionObserverEntry[]): void {
  for (const e of list) {
    const x = cards.get(e.target);
    if (!x) continue;
    if (e.isIntersecting && e.intersectionRatio >= 0.5) x.since ||= performance.now();
    else leave(x);
  }
  pick();
}
function onHide(): void {
  if (seeing()) for (const [el] of cards) (eye?.unobserve(el), eye?.observe(el));
  else {
    cards.forEach(leave);
    flush();
  }
  pick();
}
export function useSeen(box: RefObject<HostInstance | null>, id: string, plays: boolean): void {
  useEffect(() => {
    const el = box.current as unknown as Element | null;
    if (!el) return;
    if (!cards.size) document.addEventListener("visibilitychange", onHide);
    eye ??= new IntersectionObserver(look, { threshold: [0, 0.5] });
    cards.set(el, { id, plays, since: 0 });
    eye.observe(el);
    return () => {
      const x = cards.get(el);
      if (x) leave(x);
      cards.delete(el);
      eye?.unobserve(el);
      if (cards.size) return;
      document.removeEventListener("visibilitychange", onHide);
      flush();
      live.set(null);
    };
  }, [box, id, plays]);
}
