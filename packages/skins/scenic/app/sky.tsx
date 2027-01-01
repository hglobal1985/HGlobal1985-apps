/**
 * 整個畫面淡淡的小動畫（佈景第㉜樣）：花瓣、泡泡、螢火…慢慢的飄；手指按到按鈕時濺出幾個。
 * 只在逛的那幾頁放（首頁、找課、我的）；條碼那一頁不放；有影片或聲音在播就停，短影音、看課、聊天室、管理中心完全沒有。大門自己有一整片。
 */
import { useEffect } from "react";
import { View } from "react-native";
import { useVoice } from "../../../kit/src/feel/voice.ts";
import { useLayout } from "../../../kit/src/theme/layout.ts";
import { useReducedMotion } from "../../../kit/src/theme/reduced.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { z } from "../../../kit/src/theme/tokens.ts";
import type { Scenic } from "../spec.ts";
import { Drift, FILL } from "./parts.tsx";
import { sparkle } from "./sparkle";

const OPEN = /^\/(?:home|find|me)\/?$/;
/** 這幾種頁連按鈕濺出來的都不放。 */
const PLAIN = /^\/(?:$|reel(?:\/|$)|admin(?:\/|$)|studio(?:\/|$)|chat\/[^/])/;
export const airOf = (x: Scenic) =>
  function Air({ path }: { path: string }) {
    const { dark } = useTheme();
    const { width } = useLayout();
    const still = useReducedMotion();
    const busy = !!useVoice();
    const tap = !still && !busy && !PLAIN.test(path);
    useEffect(() => (tap ? sparkle(x.bits) : undefined), [tap]);
    if (still || busy || !OPEN.test(path)) return null;
    return (
      <View aria-hidden style={[FILL, { pointerEvents: "none", zIndex: z.sticky }]}>
        <Drift x={x} n={width >= 700 ? Math.round(x.air.n * 1.7) : x.air.n} opacity={dark ? x.air.night : x.air.day} />
      </View>
    );
  };
