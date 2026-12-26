/**
 * 短影音這一頁（手機 App 版）：用內嵌網頁放同一個舞台，換頁、登入這些動作傳回 App 做。
 * 先留好接口；登入狀態怎麼帶進內嵌網頁，等手機 App 開工時一起做。
 */
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState, type ComponentType, type Ref } from "react";
import { WebView, type WebViewProps } from "react-native-webview";
import { apiUrl } from "@kit/data";
import { lazyPart } from "@kit/ui";
import type { StageAction } from "@shared/stage.ts";
import { act } from "./act.ts";
import type { Panel } from "./panels.tsx";

const Panels = lazyPart(() => import("./panels.tsx"));

type Handle = { injectJavaScript(code: string): void };
const Web = WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<Handle> }>;
/** 在舞台裡跑：舞台好了就接上，動作用訊息傳出來。（規矩例外：這一行在內嵌網頁裡跑） */
const WIRE = `(function f(){var s=window.__stage;if(!s)return setTimeout(f,50);s.fit({top:0,right:0,bottom:0,left:0});s.attach({action:function(a){ReactNativeWebView.postMessage(JSON.stringify(a))},events:function(){}})})();true;`;

export function Host() {
  const web = useRef<Handle>(null);
  const on = useIsFocused();
  const [panel, setPanel] = useState<Panel | null>(null);
  // 規矩例外：這一行在內嵌網頁裡跑。
  useEffect(() => web.current?.injectJavaScript(`window.__stage&&window.__stage.${on ? "show" : "hide"}();true;`), [on]);
  return (
    <>
      <Web
        ref={web}
        source={{ uri: new URL("/", apiUrl("/")).href }}
        injectedJavaScript={WIRE}
        onMessage={(e) => {
          const a = JSON.parse(e.nativeEvent.data) as StageAction;
          act(a, () => ("reel" in a && a.reel ? a.reel.start : 0), setPanel);
        }}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        style={{ flex: 1, backgroundColor: "transparent" }}
      />
      {panel ? <Panels stage={null} what={panel} onClose={() => setPanel(null)} /> : null}
    </>
  );
}
