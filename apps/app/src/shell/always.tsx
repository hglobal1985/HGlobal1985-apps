/**
 * 不管在哪一頁都要跑的小程式（聊天的紅色數字、迷你播放器、背景音樂、即時連線…）。
 * 第一個畫面好了、手機有空時才下載，不跟第一頁搶。各區要加：寫一個檔 export default 一個元件，在下面加一行。
 */
import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { reportCrash } from "@kit/data";
import { warmPage } from "@kit/layers";
import { sayOf } from "@kit/session/core.ts";
import { takeSay } from "@kit/session/old";
import { flashText } from "@kit/ui";
import { TABS } from "@shared/routes.ts";
import { isQuiet } from "./music-where.ts";
import { early, needNow } from "./slots.ts";

const PARTS: Record<string, ComponentType> = {
  account: lazy(() => import("@/features/account/watch")),
  air: lazy(() => import("./air")),
  badge: lazy(() => import("./icon-badge")),
  chat: lazy(() => import("@/features/chat/part")),
  exit: lazy(() => import("./exit-hint")),
  faces: lazy(() => import("./faces")),
  icons: lazy(() => import("./load-icons")),
  install: lazy(() => import("./install/banner")),
  music: lazy(() => import("./music")),
  reels: lazy(() => import("@/features/reels/part")),
  player: lazy(() => import("@/features/play/player/host")),
  speed: lazy(() => import("@/features/ops/watch")),
  stats: lazy(() => import("@/features/stats/watch")),
};
/** 真的要用時才下載的（needNow 叫它）。 */
const ASKED: Record<string, ComponentType> = {
  uploads: lazy(() => import("@/features/files/upload-bar")),
  viewer: lazy(() => import("@/features/files/viewer")),
};

export function Always() {
  const [ready, setReady] = useState(false);
  const now = early.use();
  useEffect(() => {
    // 剛從會員中心回來：登入方式加好了、或沒加成功，說一句。
    const say = sayOf(takeSay());
    if (say) flashText(say.text, say.ok ? "good" : "bad");
    let gone = false;
    const rest = () => {
      if (gone) return;
      gone = true;
      setReady(true);
      // 其他分頁的程式也先下載好：第一次按過去就不用等。斷線那一條提示要先有，斷了線才下載得到。
      for (const x of TABS) void warmPage(x.path);
      void import("./bar-rows").catch(() => undefined);
    };
    // 一進來就要有音樂（杜杜龍 2026-12-27）：第一個畫面出來就先準備。短影音不放音樂，照舊等有空。
    const tune = isQuiet(globalThis.location?.pathname ?? "/") ? undefined : setTimeout(() => needNow("music"), 300);
    let late: ReturnType<typeof setTimeout> | undefined;
    const t = setTimeout(() => {
      // 首頁自己先下載：短影音看幾秒就按「首頁」的人最多，和其他幾十個小檔一起排隊會輪到最後。網路很慢也不等太久。
      late = setTimeout(rest, 2500);
      void import("./later").then((m) => m.later(), () => undefined);
      void Promise.resolve(warmPage("/home")).then(rest, rest);
    }, 1500);
    return () => {
      gone = true;
      clearTimeout(t);
      clearTimeout(tune);
      clearTimeout(late);
    };
  }, []);
  return (
    <>
      {[...Object.entries(PARTS).filter(([name]) => ready || now.includes(name)), ...Object.entries(ASKED).filter(([name]) => now.includes(name))].map(([name, Part]) => (
        <Quiet key={name} name={name}>
          <Suspense fallback={null}>
            <Part />
          </Suspense>
        </Quiet>
      ))}
    </>
  );
}
/** 背後的小程式壞掉：回報就好，不影響畫面。 */
class Quiet extends Component<{ name: string; children: ReactNode }, { bad: boolean }> {
  override state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  override componentDidCatch(e: unknown) {
    reportCrash(e, `always:${this.props.name}`);
  }
  override render() {
    return this.state.bad ? null : this.props.children;
  }
}
