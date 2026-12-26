/** 這一台的手機通知：現在的狀態、打開、關掉。畫面按了馬上變，登記失敗才退回來。 */
import { useCallback, useEffect, useState } from "react";
import { errorText } from "@kit/data";
import { useViewer } from "@kit/session";
import { flashText } from "@kit/ui";
import { disablePush, enablePush, onBack, PUSH_SAY, pushState, type PushState } from "./push";

export function usePush(): { state: PushState | null; busy: boolean; turn: (on: boolean) => Promise<boolean> } {
  const who = useViewer()?.id ?? "";
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!who) return;
    let live = true;
    const look = () => void pushState(who).then((s) => live && setState(s), () => undefined);
    look();
    // 去手機的設定改完權限再回來：重新看一次。
    const stop = onBack(look);
    return () => {
      live = false;
      stop();
    };
  }, [who]);
  const turn = useCallback(
    async (on: boolean) => {
      const was = state;
      setBusy(true);
      setState(on ? "on" : "off");
      try {
        const next = on ? await enablePush(who) : await disablePush();
        setState(next);
        if (on && next !== "on") flashText(PUSH_SAY[next], "bad");
        return next === "on";
      } catch (e) {
        setState(was);
        flashText(errorText(e), "bad");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [who, state],
  );
  return { state, busy, turn };
}
