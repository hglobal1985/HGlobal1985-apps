/**
 * 整個畫面偶爾放一朵煙火、手指按到按鈕時濺出來的星光。
 * 只在逛的那幾頁放（首頁、找課、我的）；條碼那一頁不放；有影片或聲音在播就停，短影音、看課、聊天室、管理中心完全沒有。大門自己有一整片煙火。
 */
import { useEffect } from "react";
import { View } from "react-native";
import { useVoice } from "../../../kit/src/feel/voice.ts";
import { useReducedMotion } from "../../../kit/src/theme/reduced.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { z } from "../../../kit/src/theme/tokens.ts";
import { Fireworks, PAGE_SHOTS } from "./fireworks.tsx";
import { FILL } from "./marks.ts";
import { sparkle } from "./sparkle";

const OPEN = /^\/(?:home|find|me)\/?$/;
/** 這幾種頁連按鈕的星光都不放。 */
const PLAIN = /^\/(?:$|reel(?:\/|$)|admin(?:\/|$)|studio(?:\/|$)|chat\/[^/])/;

export function Air({ path }: { path: string }) {
  const { dark } = useTheme();
  const still = useReducedMotion();
  const busy = !!useVoice();
  const tap = !still && !busy && !PLAIN.test(path);
  useEffect(() => (tap ? sparkle() : undefined), [tap]);
  if (still || busy || !OPEN.test(path)) return null;
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none", zIndex: z.sticky, opacity: dark ? 0.85 : 0.6 }]}>
      <Fireworks list={PAGE_SHOTS} day={!dark} />
    </View>
  );
}
