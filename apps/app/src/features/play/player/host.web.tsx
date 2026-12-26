/**
 * 播放器本體（網頁版），整個網站只有這一個，一直待在 App 最外層：YouTube 的外框一搬動就會重新載入，所以它不動，
 * 換成自己對齊「頁面留好的那一格」（slot.tsx）；離開那一頁就縮到角落，按全螢幕就鋪滿。影片永遠是同一支、不會斷。
 */
import { usePathname } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as Point } from "react";
import { useWindowDimensions } from "react-native";
import { useSession } from "@kit/session";
import { useFloor } from "@kit/theme";
import { shadow, video, z } from "@kit/theme/tokens.ts";
import { useCcSync } from "../captions/sync.ts";
import { useAgain } from "./again.ts";
import { Captions } from "./captions.tsx";
import { Blur, Controls, poke } from "./controls.tsx";
import { useKeys } from "./keys.web.ts";
import { useLockScreen } from "./lock-screen.web.ts";
import { bars, dragged, setDragged, small, spot, wide } from "./look.ts";
import { Mini } from "./mini.tsx";
import { type Box, fitBox, MINI_BAR, smallBox } from "./place.ts";
import { player, playing } from "./store.ts";
import { isSound } from "./types.ts";
import { useWide } from "./wide.web.ts";

type View = "none" | "page" | "small" | "full";
/** 縮小、放大的動畫：等速、半秒（杜杜龍指定最短半秒）。這段時間點到的都不算。 */
const MOVE_MS = 500;

/** 這一格離視窗左上角多遠。用排版的位置算，換頁動畫移動中也不會量錯。 */
function spotBox(el: HTMLElement): Box {
  let [x, y] = [0, 0];
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) [x, y] = [x + e.offsetLeft, y + e.offsetTop];
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
const sameBox = (a: Box | null, b: Box): boolean => !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
function useSpotBox(el: HTMLElement | null): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    if (!el) return;
    const look = () => el.offsetWidth && setBox((old) => (sameBox(old, spotBox(el)) ? old : spotBox(el)));
    look();
    // 上面多一條「沒有網路」時，這一格自己沒變大小、但是往下移了：外面每一層都看著。
    const eye = new ResizeObserver(look);
    for (let e: HTMLElement | null = el; e && e !== document.body; e = e.parentElement) eye.observe(e);
    return () => eye.disconnect();
  }, [el]);
  return el ? box : null;
}

export default function PlayerHost() {
  useCcSync();
  const box = useRef<HTMLDivElement>(null);
  const n = playing.use();
  const here = spot.use();
  const how = wide.use();
  const kind = small.use();
  const own = dragged.use();
  const showing = bars.use();
  const path = usePathname();
  const reels = path === "/";
  /** 在聽課模式那一頁：控制鈕都在頁面上，只有聲音的不用再縮在角落。 */
  const heard = path === "/listen" && !!n.track?.listen && isSound(n.track.source);
  const floor = useFloor();
  const win = useWindowDimensions();
  const mine = !!here && here.course === n.track?.place;
  const place = useSpotBox(mine ? (here.el as HTMLElement) : null);
  const view: View = !n.track || !n.on ? "none" : how !== "no" ? "full" : mine ? "page" : reels || heard ? "none" : "small";

  useWide(box);
  useKeys(view === "page" || view === "full");
  useLockScreen();
  useAgain(reels);
  useCleanUp(view, mine, reels);
  // 小視窗、小圓球放不下 YouTube 原本的畫面：縮小就收回去。
  useEffect(() => {
    if (view !== "page" && view !== "full" && n.raw) player.raw(false);
  }, [view, n.raw]);
  const mount = useRef<HTMLDivElement>(null);
  useEffect(() => player.mount(mount.current), []);

  const at: Box = view === "full" ? { x: 0, y: 0, w: win.width, h: win.height } : view === "small" ? smallBox(kind, { w: win.width, h: win.height }, floor, own) : (place ?? { x: -9999, y: 0, w: 320, h: 180 });
  const moving = useMove(box, view, kind, at);
  const drag = useDrag(box, at, view === "small");

  const isMini = view === "small" && kind === "mini";
  const isBall = view === "small" && kind === "ball";
  const top = isMini ? MINI_BAR : 0;
  const ratio = n.ratio ?? 16 / 9;
  // 圓球裡的影片填滿圓圈，其他地方整支看得到。這一塊一定要剛好是影片的大小：YouTube 的標題、標誌就是靠它裁掉的（tube.ts）。
  const pic = n.raw ? { w: at.w, h: at.h - top } : isBall ? { w: Math.round(at.h * Math.max(ratio, 1)), h: Math.round(at.h * Math.max(1, 1 / ratio)) } : fitBox(at.w, at.h - top, ratio);
  const style: CSSProperties = {
    position: "fixed", left: at.x, top: at.y, width: at.w, height: at.h, overflow: "hidden", background: video.black, transformOrigin: "50% 50%",
    zIndex: view === "full" ? z.layer : z.mini, visibility: view === "none" ? "hidden" : "visible", pointerEvents: view === "none" ? "none" : "auto",
    borderRadius: isBall ? at.h / 2 : isMini ? 14 : 0, boxShadow: view === "small" ? shadow.float : undefined, touchAction: view === "small" ? "none" : "manipulation", userSelect: "none",
  };
  return (
    <div ref={box} style={style} data-player={view} {...(view === "small" ? drag.on : {})} onPointerMove={view === "small" ? drag.on.onPointerMove : (e) => e.pointerType === "mouse" && poke()}>
      {view === "page" || view === "full" ? <Blur src={n.track?.pic?.src ?? null} /> : null}
      <div ref={mount} style={{ position: "absolute", width: pic.w, height: pic.h, overflow: "hidden", left: Math.round((at.w - pic.w) / 2), top: top + Math.round((at.h - top - pic.h) / 2) }} />
      {view === "small" ? <Mini kind={kind} still={() => moving() || drag.moved()} /> : null}
      {view === "page" || view === "full" ? (
        <>
          {n.raw ? null : <Captions w={at.w} h={at.h} gap={view === "full" ? Math.max(0, (at.h - pic.h) / 2 - 90) : 0} lift={showing && !n.muted} />}
          <Controls />
        </>
      ) : null}
    </div>
  );
}

/** 不該留著的時候收起來：只是先準備好就離開了、播完才離開、換人登入；到了短影音那一頁就停下來。 */
function useCleanUp(view: View, mine: boolean, reels: boolean): void {
  const idle = playing.use((n) => !!n.track && !n.on);
  const over = playing.use((n) => n.phase === "ended" || n.phase === "bad");
  const me = useSession().viewer?.id ?? "";
  const was = useRef(me);
  useEffect(() => {
    if (idle && !mine) player.close();
  }, [idle, mine]);
  useEffect(() => {
    if (view === "small" && over) player.close();
  }, [view, over]);
  useEffect(() => {
    if (reels) player.pause();
  }, [reels]);
  useEffect(() => {
    if (was.current && was.current !== me) player.close();
    was.current = me;
  }, [me]);
}

/** 縮小、放大：從原來的位置等速移過去。回傳「還在動嗎」。 */
function useMove(box: { current: HTMLDivElement | null }, view: View, kind: string, at: Box): () => boolean {
  const last = useRef({ view, kind, at });
  const until = useRef(0);
  useLayoutEffect(() => {
    const old = last.current;
    last.current = { view, kind, at };
    if ((old.view === view && old.kind === kind) || old.view === "none" || view === "none" || view === "full" || old.view === "full") return;
    until.current = Date.now() + MOVE_MS;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const [dx, dy] = [old.at.x + old.at.w / 2 - at.x - at.w / 2, old.at.y + old.at.h / 2 - at.y - at.h / 2];
    box.current?.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${old.at.h / at.h})` }, { transform: "none" }], { duration: MOVE_MS, easing: "linear" });
  });
  return () => Date.now() < until.current;
}

/** 按住可以拖：拖的時候只動畫面，放開才記位置。 */
function useDrag(box: { current: HTMLDivElement | null }, at: Box, on: boolean) {
  const d = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(0);
  const move = (e: Point) => {
    const s = d.current;
    if (!s || !box.current) return;
    const [dx, dy] = [e.clientX - s.x, e.clientY - s.y];
    if (!s.moved && Math.hypot(dx, dy) < 7) return;
    if (!s.moved) box.current.setPointerCapture(e.pointerId);
    s.moved = true;
    box.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const end = (e: Point) => {
    const s = d.current;
    d.current = null;
    if (!s?.moved || !box.current) return;
    dragged.current = Date.now();
    box.current.style.transform = "";
    if (e.type === "pointerup") setDragged({ x: Math.round(at.x + e.clientX - s.x), y: Math.round(at.y + e.clientY - s.y) });
  };
  return {
    moved: () => Date.now() - dragged.current < 350,
    on: { onPointerDown: (e: Point) => on && !e.button && (d.current = { x: e.clientX, y: e.clientY, moved: false }), onPointerMove: move, onPointerUp: end, onPointerCancel: end },
  };
}
