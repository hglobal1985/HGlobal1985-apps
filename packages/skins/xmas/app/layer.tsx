/**
 * 整個畫面的下雪、偶爾飛過去的雪橇、手指按到按鈕時濺出來的小雪花。
 * 只在逛的那幾頁下（首頁、找課、我的、大門）；條碼那一頁不下，雪花蓋到會掃不到；有影片或聲音在播就停，短影音、看課、聊天室、管理中心完全沒有。
 */
import { useEffect } from "react";
import { View } from "react-native";
import { useVoice } from "../../../kit/src/feel/voice.ts";
import { useReducedMotion } from "../../../kit/src/theme/reduced.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { z } from "../../../kit/src/theme/tokens.ts";
import { useLayout } from "../../../kit/src/theme/layout.ts";
import { Pic } from "../../../kit/src/skin/pic";
import { Flakes } from "./flakes.tsx";
import { act, FILL } from "./marks.ts";
import { SLEIGH } from "../pics.ts";
import { sparkle } from "./sparkle";

const SNOWY = /^\/(?:home|find|me|gate)\/?$/;
/** 這幾種頁連按鈕的小雪花都不放。 */
const PLAIN = /^\/(?:$|reel(?:\/|$)|admin(?:\/|$)|studio(?:\/|$)|chat\/[^/])/;

export function Air({ path }: { path: string }) {
  const { dark } = useTheme();
  const { width } = useLayout();
  const still = useReducedMotion();
  const busy = !!useVoice();
  const tap = !still && !busy && !PLAIN.test(path);
  useEffect(() => (tap ? sparkle() : undefined), [tap]);
  if (still || busy || !SNOWY.test(path)) return null;
  return (
    <View aria-hidden style={[FILL, { overflow: "hidden", pointerEvents: "none", zIndex: z.sticky }]}>
      <Flakes n={width >= 900 ? 36 : 24} color={dark || path.startsWith("/gate") ? "#DCEAF5" : "#9DC3DF"} />
      {path.startsWith("/gate") ? null : (
        <View {...act("sleigh")} style={[{ position: "absolute", top: "13%", left: 0, width: "100%" }, { animationDuration: "46s", animationDelay: "-3s" } as object]}>
          <Pic svg={SLEIGH} w={150} h={44} />
        </View>
      )}
    </View>
  );
}
