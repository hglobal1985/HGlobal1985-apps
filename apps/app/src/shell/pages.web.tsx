/**
 * 換頁（網頁版）：每一頁一層，疊在同一個位置，只有最上面那一頁看得到。
 * 被蓋住的頁用 React 的 Activity 藏起來：捲到哪、填到哪都還在，但是計時、連線、影片都停掉；回來時馬上看得到，不用重抓。
 * 只用位移和透明度做動畫（不會卡），長相由佈景決定（skin.page）。
 */
import { createStandardRouterNavigator, StackRouter, TabRouter } from "expo-router";
import { Activity, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { cameByGesture } from "@kit/layers";
import { currentSkin, type Keyframes } from "@kit/skin";
import { isWeb } from "@kit/theme";
import type { TabKey } from "@shared/routes.ts";
import { PageCrash } from "./crash.tsx";
import { tabNow } from "./slots.ts";

type Route = { key: string; name: string };
type Content = { state: { index: number; routes: Route[] }; descriptors: Record<string, { render: () => ReactNode }> };
/** 疊太深時，最底下那幾頁先收掉（省記憶體）；退回去時再重畫，資料還在記憶體裡。 */
const KEEP = 8;

const still = (): boolean => isWeb && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function play(el: HTMLElement | null, { from }: Keyframes): void {
  if (!el || still()) return;
  const { page } = currentSkin();
  const start: Keyframe = { transform: `translate3d(${from.x ?? 0}px, ${from.y ?? 0}px, 0) scale(${from.scale ?? 1})`, opacity: from.opacity ?? 1 };
  el.animate([start, { opacity: 1, offset: 0.55 }, { transform: "none", opacity: 1 }], { duration: page.ms, easing: page.ease });
}

function Layer({ on, show, enter, children }: { on: boolean; /** 自己不是最上面，但是上面那頁還在滑進來，先不要消失。 */ show: boolean; enter: Keyframes | null; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const how = useRef(enter);
  useLayoutEffect(() => {
    how.current = enter;
  }, [enter]);
  useLayoutEffect(() => {
    if (on && how.current) play(box.current, how.current);
  }, [on]);
  return (
    <div ref={box} inert={!on} style={{ position: "absolute", inset: 0, display: show ? "flex" : "none", flexDirection: "column", pointerEvents: on ? undefined : "none" }}>
      <Activity mode={show ? "visible" : "hidden"}>{children}</Activity>
    </div>
  );
}

/** 記住上一次停在哪一頁，換頁時才知道是往裡走還是往回退。 */
function useMove(state: Content["state"]): { from: string | null; dir: 1 | -1 | 0; gesture: boolean } {
  const here = state.routes[state.index]!.key;
  const [m, setM] = useState({ here, index: state.index, from: null as string | null, dir: 0 as 1 | -1 | 0, gesture: false });
  if (m.here === here) return m;
  const next = { here, index: state.index, from: m.here, dir: (state.index >= m.index ? 1 : -1) as 1 | -1, gesture: cameByGesture() };
  setM(next);
  return next;
}

function StackView({ state, descriptors }: Content) {
  const move = useMove(state);
  // 新的一頁滑進來時，舊的那一頁多留一下，才不會中間露出底色。只在換頁的那一刻決定，時間到就收掉。
  const [under, setUnder] = useState({ move, key: null as string | null });
  if (under.move !== move) setUnder({ move, key: move.dir === 1 ? move.from : null });
  useEffect(() => {
    if (!under.key) return;
    const t = setTimeout(() => setUnder((u) => ({ ...u, key: null })), 260);
    return () => clearTimeout(t);
  }, [under]);
  const { page } = currentSkin();
  return (
    <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
      {state.routes.map((r, i) => {
        const on = i === state.index;
        if (!on && state.index - i > KEEP) return null;
        const back: Keyframes = { from: { x: -24, opacity: 0.6 } };
        return (
          <Layer key={r.key} on={on} show={on || r.key === under.key} enter={!move.dir || move.gesture ? null : move.dir === 1 ? page.push : back}>
            {descriptors[r.key]!.render()}
          </Layer>
        );
      })}
    </div>
  );
}

function TabsView({ state, descriptors }: Content) {
  const move = useMove(state);
  const here = state.routes[state.index]!;
  // 沒進去過的分頁不畫；進去過的留著，切回來馬上看得到。
  const [seen, setSeen] = useState<readonly string[]>([here.key]);
  if (!seen.includes(here.key)) setSeen([...seen, here.key]);
  useEffect(() => tabNow.set((here.name === "index" ? "reels" : here.name) as TabKey), [here.name]);
  const { page } = currentSkin();
  return (
    <div style={{ position: "relative", flex: 1, overflow: "hidden" }}>
      {state.routes.map((r, i) => {
        const on = i === state.index;
        return on || seen.includes(r.key) ? (
          <Layer key={r.key} on={on} show={on} enter={!move.dir || move.gesture ? null : page.tab(move.dir)}>
            {descriptors[r.key]!.render()}
          </Layer>
        ) : null;
      })}
    </div>
  );
}

const Stack = createStandardRouterNavigator(StackView as never, StackRouter as never) as unknown as ComponentType<object>;
const Tabs = createStandardRouterNavigator(TabsView as never, TabRouter as never) as unknown as ComponentType<object>;

/** 全站的頁面，一頁疊一頁。 */
export const PageStack = () => <Stack {...{ unstable_screenErrorBoundary: PageCrash }} />;
/** 五個分頁。返回＝回到上一個看的分頁。 */
export const PageTabs = () => <Tabs {...{ backBehavior: "history" }} />;
