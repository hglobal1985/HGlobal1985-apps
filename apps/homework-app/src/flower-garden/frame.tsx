/**
 * 花園 3D（手機 App）：用 react-native-webview 打開網站上的 /flower-garden-3d/ 頁面，API 由這裡代打（見 bridge.ts）。
 * 為什麼不用 Expo DOM：範本是一整頁網頁（three.js＋自己的畫面），不是 React 元件，用 WebView 直接打開最不用改範本。
 * 只允許停在花園 3D 頁面，點到其他網址一律擋下。
 */
import { forwardRef, useImperativeHandle, useRef, type ComponentType, type Ref } from "react";
import { View } from "react-native";
import RNWebView, { type WebViewMessageEvent, type WebViewProps } from "react-native-webview";
import { WEB_ORIGIN } from "@/central/config";
import { frameSrc, isFrameMsg, relay, type FrameHandle, type FrameProps } from "./bridge";

const HOME = WEB_ORIGIN + "/flower-garden-3d/";
// 套件的型別宣告（WebView<P = undefined>）在新版 TypeScript 會變成不能用，這裡重新標好型別
type Handle = { injectJavaScript: (script: string) => void };
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<Handle> }>;

export const FlowerFrame = forwardRef<FrameHandle, FrameProps>(function FlowerFrame({ cid, focus, onEvent }, ref) {
  const web = useRef<Handle | null>(null);
  const send = (m: object) => web.current?.injectJavaScript(`window.__hgReply && window.__hgReply(${JSON.stringify(m)});true;`);
  useImperativeHandle(ref, () => ({ send }), []);
  return (
    <View style={{ flex: 1 }}>
      <WebView
        key={cid}
        ref={web}
        source={{ uri: WEB_ORIGIN + frameSrc(cid, focus) }}
        originWhitelist={[WEB_ORIGIN]}
        onShouldStartLoadWithRequest={(r: { url: string }) => r.url.startsWith(HOME)}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: "#bfe6ff" }}
        onError={() => onEvent({ hgfg: "fallback", reason: "load" })}
        onHttpError={() => onEvent({ hgfg: "fallback", reason: "load" })}
        onMessage={(e: WebViewMessageEvent) => {
          if (!e.nativeEvent.url.startsWith(HOME)) return;
          let m: unknown;
          try {
            m = JSON.parse(e.nativeEvent.data);
          } catch {
            return;
          }
          if (!isFrameMsg(m)) return;
          if (m.hgfg === "api") void relay(m).then(send);
          else onEvent(m);
        }}
      />
    </View>
  );
});
