/**
 * 不管在哪一頁都要跑的小程式（聊天的紅色數字、迷你播放器、背景音樂、即時連線…）。
 * 第一個畫面好了、手機有空時才下載，不跟第一頁搶。各區要加：寫一個檔 export default 一個元件，在下面加一行。
 */
import { Component, lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { reportCrash } from "@kit/data";
import { sayOf } from "@kit/session/core.ts";
import { takeSay } from "@kit/session/old";
import { flashText } from "@kit/ui";

const PARTS: Record<string, ComponentType> = {
  icons: lazy(() => import("./load-icons")),
};

export function Always() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // 剛從會員中心回來：登入方式加好了、或沒加成功，說一句。
    const say = sayOf(takeSay());
    if (say) flashText(say.text, say.ok ? "good" : "bad");
    const t = setTimeout(() => setReady(true), 1500);
    return () => clearTimeout(t);
  }, []);
  if (!ready) return null;
  return (
    <>
      {Object.entries(PARTS).map(([name, Part]) => (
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
