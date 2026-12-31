/**
 * 頭像輪播（杜杜龍 2026-12-18 永久）：有好幾張人物照的人，全站的頭像都每秒換一張，順序隨機、每張都輪得到，第一張也隨機。
 * 每一頁都一樣，沒有「這一頁不換」「這一頁照順序」的開關（杜杜龍 2026-12-31 寫死）；播放器裡的大張照片用同一套洗牌（use-face.ts）。
 * Avatar 照舊只畫第一張；這裡等手機有空才載入，把下一張疊在看得到的頭像上，清單不用重畫。
 * 省流量省電：只換看得到的；好幾位輪流出現的圓圈（data-turn）只在輪到別人時換；滑動中、切到背景就停；下一張先下載好才換，壞掉的跳過；開了「減少動態效果」就不換。
 */
import { useEffect } from "react";
import { useApi } from "@kit/data";
import { useReducedMotion } from "@kit/theme";
import { sized } from "@kit/ui/media-url.ts";
import { FACE_MS, faceNow, groupsOf, keyOf, nextOf } from "./faces-core.ts";

/** 每張停一秒（FACE_MS），淡入四分之一秒。 */
const STAY = FACE_MS;
const FADE = 250;

export default function Faces() {
  const still = useReducedMotion();
  const { data } = useApi<{ list: string[][] }>(still ? null : "/faces", { fresh: 3600 });
  const list = data?.list;
  useEffect(() => (list?.length && !still ? turn(groupsOf(list)) : undefined), [list, still]);
  return null;
}

/** 一個正在輪播的頭像。el＝Avatar 自己畫的那張，over＝疊在上面的。 */
type Spin = { el: HTMLImageElement; group: readonly string[]; at: number; bag: number[]; bad: Set<number>; over: HTMLImageElement | null; seen: boolean; /** 還沒挑第一張。 */ fresh: boolean; next: number; swap: MutationObserver };

function turn(groups: ReadonlyMap<string, readonly string[]>): () => void {
  const spins = new Map<Element, Spin>();
  let look = 0;
  let moved = 0;
  const rest = (s: Spin) => {
    clearTimeout(s.next);
    s.next = 0;
  };
  const go = (s: Spin) => {
    if (!s.next && s.seen && !document.hidden) s.next = window.setTimeout(step, s.fresh ? 0 : STAY, s);
  };
  const step = (s: Spin) => {
    // 錯開：挑完第一張多等 0～1 秒，才不會整頁同一瞬間一起閃。
    s.next = window.setTimeout(step, s.fresh ? STAY + Math.random() * STAY : STAY, s);
    if (performance.now() - moved < 200) return;
    // 好幾位輪流的圓圈：正在看的那一位不換，換下去的時候才換，下次輪到就是另一張。
    const mine = s.el.closest("[data-turn] > *");
    if (mine && mine.ariaHidden !== "true") return;
    const n = s.group.length;
    if (s.bad.size > n - 2) return drop(s);
    let i = s.fresh ? Math.floor(Math.random() * n) : nextOf(s.bag, n, s.at);
    s.fresh = false;
    if (i === s.at) return;
    while (s.bad.has(i)) i = nextOf(s.bag, n, s.at);
    const img = new Image();
    img.src = sized(s.group[i]!, Number(/[?&]w=(\d+)/.exec(s.el.src)?.[1] ?? 160));
    img.decode().then(() => s.next && show(s, i, img), () => s.bad.add(i));
  };
  const show = (s: Spin, i: number, img: HTMLImageElement) => {
    const old = s.over;
    img.ariaHidden = "true";
    img.alt = "";
    img.draggable = false;
    img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover";
    // 緊接在照片後面：獎章、邊框畫在照片上面，放到最後會把它們蓋住（杜杜龍 2026-12-27 回報創辦人的獎章不見）。
    (old?.isConnected ? old : s.el).after(img);
    s.over = img;
    s.at = i;
    faceNow.set(keyOf(s.group[0]!), i);
    img.animate([{ opacity: 0 }, { opacity: 1 }], FADE).finished.then(() => old?.remove(), () => old?.remove());
  };
  const drop = (s: Spin) => {
    rest(s);
    s.swap.disconnect();
    s.over?.remove();
    for (const [box, x] of spins) if (x === s) (spins.delete(box), io.unobserve(box));
  };
  const io = new IntersectionObserver((list) => {
    for (const e of list) {
      const s = spins.get(e.target);
      if (!s) continue;
      s.seen = e.isIntersecting;
      if (s.seen) go(s);
      else rest(s);
    }
  });
  /** 每秒找一次新出現的頭像；不在畫面上的收掉。 */
  const find = () => {
    for (const s of spins.values()) if (!s.el.isConnected) drop(s);
    for (const el of document.querySelectorAll<HTMLImageElement>('img[data-img="face"]')) {
      const box = el.parentElement;
      const group = box && !spins.has(box) ? groups.get(keyOf(el.src)) : undefined;
      if (!box || !group || group.length < 2) continue;
      if (getComputedStyle(box).position === "static") box.style.position = "relative";
      const s: Spin = { el, group, at: group.findIndex((u) => keyOf(u) === keyOf(el.src)), bag: [], bad: new Set(), over: null, seen: false, fresh: true, next: 0, swap: new MutationObserver(() => el.parentElement !== box && drop(s)) };
      // 清單把這一格換成別人：疊上去的馬上拿掉，不可以在別人的名字旁邊出現他的臉。
      s.swap.observe(box, { childList: true });
      spins.set(box, s);
      io.observe(box);
    }
    look = window.setTimeout(find, STAY);
  };
  const wake = () => {
    clearTimeout(look);
    if (document.hidden) spins.forEach(rest);
    else {
      find();
      spins.forEach(go);
    }
  };
  const scroll = () => {
    moved = performance.now();
  };
  document.addEventListener("visibilitychange", wake);
  document.addEventListener("scroll", scroll, { capture: true, passive: true });
  wake();
  return () => {
    clearTimeout(look);
    document.removeEventListener("visibilitychange", wake);
    document.removeEventListener("scroll", scroll, { capture: true });
    [...spins.values()].forEach(drop);
    io.disconnect();
  };
}
