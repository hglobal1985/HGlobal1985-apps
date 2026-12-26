/**
 * 用說的。輸入框旁邊放一顆麥克風：`<Field right={<VoiceButton onText={setText} onEnd={run} />} />`
 * 按一下開始聽、變成紅色；再按一下＝說完了。聽到的字會一直回報。自己畫畫面的用 useVoice。
 */
import { useEffect, useRef, useState } from "react";
import { feel, useQuiet } from "../feel/index.ts";
import { useTheme } from "../theme/theme.tsx";
import { flashText } from "../ui/flash.ts";
import { Icon } from "../ui/icon";
import { Press } from "../ui/press";
import { type Listening, type ListenOptions, listen, type VoiceFail } from "./listen.ts";
import { recognizer } from "./recognizer";

const SAY: Record<VoiceFail, string> = { silent: "沒有聽到聲音，請再按一次", denied: "請先允許使用麥克風", broken: "請按鍵盤上的麥克風說話" };
export type VoiceOptions = Pick<ListenOptions, "silence" | "quick"> & {
  onText: (text: string) => void;
  /** 說完了（一定有字才會叫）。 */
  onEnd?: (text: string) => void;
};
export function useVoice(o: VoiceOptions): { on: boolean; toggle: () => void; cancel: () => void } {
  const [on, setOn] = useState(false);
  useQuiet(on);
  const run = useRef<Listening | null>(null);
  const now = useRef(o);
  useEffect(() => {
    now.current = o;
  });
  const cancel = () => {
    run.current?.cancel();
    run.current = null;
  };
  useEffect(() => cancel, []);
  const start = () => {
    const R = recognizer();
    if (!R) return flashText(SAY.broken, "plain");
    try {
      run.current = listen(R, {
        silence: o.silence,
        quick: o.quick,
        onText: (t) => now.current.onText(t),
        onEnd: (t, fail) => {
          run.current = null;
          setOn(false);
          if (t) now.current.onEnd?.(t);
          else if (fail) flashText(SAY[fail], "plain");
        },
      });
      feel("tap");
      setOn(true);
    } catch {
      flashText(SAY.broken, "plain");
    }
  };
  return { on, toggle: () => (run.current ? run.current.stop() : start()), cancel: () => (cancel(), setOn(false)) };
}

export function VoiceButton({ label = "用說的", size = 44, ...o }: VoiceOptions & { label?: string; size?: number }) {
  const { c, sz } = useTheme();
  const v = useVoice(o);
  const box = sz(size);
  return (
    <Press label={v.on ? "說完了" : label} onPress={v.toggle} style={{ width: box, height: box, borderRadius: box / 2, alignItems: "center", justifyContent: "center", backgroundColor: v.on ? c.danger : c.accentSoft }}>
      <Icon name={v.on ? "stop" : "mic"} size={size / 2} color={v.on ? c.surface : c.accent} />
    </Press>
  );
}
