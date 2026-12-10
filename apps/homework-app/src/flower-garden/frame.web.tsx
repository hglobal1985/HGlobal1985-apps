/** 花園 3D（網頁版）：用 iframe 嵌同一個網站的 /flower-garden-3d/ 頁面，API 由這裡代打（見 bridge.ts）。 */
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { View } from "react-native";
import { frameSrc, isFrameMsg, relay, type FrameHandle, type FrameProps } from "./bridge";

export const FlowerFrame = forwardRef<FrameHandle, FrameProps>(function FlowerFrame({ cid, focus, onEvent }, ref) {
  const el = useRef<HTMLIFrameElement | null>(null);
  const evt = useRef(onEvent);
  evt.current = onEvent;
  const send = (m: object) => el.current?.contentWindow?.postMessage(m, window.location.origin);
  useImperativeHandle(ref, () => ({ send }), []);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || !el.current || e.source !== el.current.contentWindow || !isFrameMsg(e.data)) return;
      if (e.data.hgfg === "api") void relay(e.data).then(send);
      else evt.current(e.data);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  return (
    <View style={{ flex: 1 }}>
      <iframe ref={el} key={cid} src={frameSrc(cid, focus)} title="花園" allow="fullscreen" style={{ border: 0, width: "100%", height: "100%", display: "block" }} />
    </View>
  );
});
