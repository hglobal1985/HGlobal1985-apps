/**
 * 整個畫面淡淡的煙火（杜杜龍 2027-01-02：「把煙花做成全螢幕的小動畫」）：上上下下都會開，中間慢慢飄下金色的火花；手指按到按鈕時濺出星光。
 * 只在逛的那幾頁放（首頁、找課、我的）；條碼那一頁不放；有影片或聲音在播就停，短影音、看課、聊天室、管理中心完全沒有。大門自己有一整片煙火。
 */
import { useEffect } from "react";
import { View } from "react-native";
import { useVoice } from "../../../kit/src/feel/voice.ts";
import { useReducedMotion } from "../../../kit/src/theme/reduced.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { z } from "../../../kit/src/theme/tokens.ts";
import { useLayout } from "../../../kit/src/theme/layout.ts";
import { Embers } from "./embers.tsx";
import { Fireworks, PAGE_SHOTS, WIDE_SHOTS } from "./fireworks.tsx";
import { FILL } from "./marks.ts";
import { sparkle } from "./sparkle";

const OPEN = /^\/(?:home|find|me)\/?$/;
/** 這幾種頁連按鈕的星光都不放。 */
const PLAIN = /^\/(?:$|reel(?:\/|$)|admin(?:\/|$)|studio(?:\/|$)|chat\/[^/])/;

export function Air({ path }: { path: string }) {
  const { dark } = useTheme();
  const { width } = useLayout();
  const still = useReducedMotion();
  const busy = !!useVoice();
  const tap = !still && !busy && !PLAIN.test(path);
  useEffect(() => (tap ? sparkle() : undefined), [tap]);
  if (still || busy || !OPEN.test(path)) return null;
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none", zIndex: z.sticky, opacity: dark ? 0.6 : 0.42 }]}>
      <Fireworks list={width >= 700 ? WIDE_SHOTS : PAGE_SHOTS} day={!dark} />
      <Embers n={width >= 700 ? 22 : 14} day={!dark} />
    </View>
  );
}
