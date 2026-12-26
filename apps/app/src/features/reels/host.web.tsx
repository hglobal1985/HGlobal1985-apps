/**
 * 短影音這一頁（網頁版）。畫面是舞台（apps/app/stage），放在 App 外面，才能比 App 早出現、換分頁也不用重新載入。
 * 這裡只告訴它：現在要不要播、擺在哪裡、按了之後做什麼、現在是誰。
 */
import { usePathname } from "expo-router";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RequestError } from "@kit/data";
import { takeVoice } from "@kit/feel";
import { useSession } from "@kit/session";
import { ErrorView, lazyPart, Loading } from "@kit/ui";
import { useAgain } from "@/shell/again.ts";
import { act } from "./act.ts";
import { drawnFirst, meOf, openStage, seen, stageNow, whoOf } from "./open-stage.web.ts";
import type { Panel } from "./panels.tsx";

const Panels = lazyPart(() => import("./panels.tsx"));
/** 第一支開始播以後才下載面板的程式：不跟影片搶，按下去時已經好了。 */
const PANELS_MS = 2500;

/** App 的分頁列第一次畫好時，黃色膠囊會彈一下：等它停了再把舞台自己畫的那一條收起來，換手才看不出來。 */
const SETTLE_MS = 700;
let settled = !drawnFirst;

/** 這一塊離畫面四邊各多遠。用排版的位置算，換頁動畫移動中也不會量錯。 */
function edges(el: HTMLElement) {
  let [left, top] = [0, 0];
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) [left, top] = [left + e.offsetLeft, top + e.offsetTop];
  return { top, left, right: innerWidth - left - el.offsetWidth, bottom: innerHeight - top - el.offsetHeight };
}

export function Host() {
  const box = useRef<HTMLDivElement>(null);
  /** 離開以後還在背後出聲時登記的那一張：回來就還掉。 */
  const voice = useRef<(() => void) | null>(null);
  const here = usePathname() === "/";
  const who = useSession();
  const [stage, setStage] = useState(stageNow);
  const [bad, setBad] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);

  useEffect(() => {
    if (stage || !here || bad) return;
    let on = true;
    openStage().then(
      (s) => on && setStage(s),
      () => on && setBad(true),
    );
    return () => void (on = false);
  }, [stage, here, bad]);

  useEffect(() => stage?.attach({ action: (a) => act(a, () => stage.state().sec, setPanel), events: () => undefined }), [stage]);
  useEffect(() => {
    if (!stage || !here) return;
    const t = setTimeout(() => void Panels.load().catch(() => undefined), PANELS_MS);
    return () => clearTimeout(t);
  }, [stage, here]);
  useEffect(() => stage?.identity(whoOf(who), meOf(who)), [stage, who]);
  useAgain("reels", () => stage?.refresh());

  // 換到別頁的那一刻就停：不等換頁動畫，下一頁才不會被它蓋住。
  useLayoutEffect(() => {
    const el = box.current;
    if (!stage || !here || !el) return;
    voice.current?.();
    voice.current = null;
    stage.show();
    seen();
    const fit = () => settled && el.offsetWidth && stage.fit(edges(el));
    const eye = new ResizeObserver(fit);
    eye.observe(el);
    const t = setTimeout(() => ((settled = true), fit()), settled ? 0 : SETTLE_MS);
    return () => {
      clearTimeout(t);
      eye.disconnect();
      stage.hide();
      // 他打開了「離開以後聲音繼續播」：別的地方要出聲時，請它連聲音都停。
      if (!stage.el.hidden) voice.current = takeVoice("reels", () => stage.hide(true));
    };
  }, [stage, here]);

  return (
    <div ref={box} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      {stage && panel ? <Panels stage={stage} what={panel} onClose={() => setPanel(null)} /> : null}
      {stage ? null : bad ? <ErrorView fail={new RequestError("短影音下載不到", 0)} onRetry={() => setBad(false)} /> : <Loading />}
    </div>
  );
}
