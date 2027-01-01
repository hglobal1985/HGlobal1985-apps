/**
 * 清單的一列可以左右滑，工具列直接出現在那一列上（手機 App 版；網頁版是 slide-row.web.tsx）：
 *   <SlideRow name="小明" count={5} keep={80} tools={(close) => <SlideTools acts={…} />}>
 *     {(open) => <Press onLongPress={open} …>…</Press>}
 *   </SlideRow>
 * 左滑、右滑、長按都是同一條；電腦是滑鼠移上去右邊出現「⋯」（按右鍵也可以）。一次只開一列；點別處、捲動就收起來。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, View } from "react-native";
import { feel } from "../feel/feel.ts";
import { useReducedMotion } from "../theme/device";
import { through } from "../theme/through.ts";
import { Press } from "./press";
import { useScrollBoxValue } from "./scroll-box.ts";
import { EDGE, goesOn, isSlide, slideFit, type SlideRowProps } from "./slide-row-types.ts";
import { SlideCell } from "./slide-tools.tsx";

export type { SlideAct, SlideRowProps } from "./slide-row-types.ts";
const MS = 200;
let shown: (() => void) | null = null;

export function SlideRow({ name, count, keep = 0, tools, children }: SlideRowProps) {
  const calm = useReducedMotion();
  const scroll = useScrollBoxValue();
  const [width, setWidth] = useState(0);
  const [side, setSide] = useState<0 | 1 | -1>(0);
  const x = useRef(new Animated.Value(0)).current;
  const { left, cell } = slideFit(width, keep, count);
  const wide = width - left;
  const m = useMemo(() => {
    const to = (v: number, then?: () => void) => Animated.timing(x, { toValue: v, duration: calm ? 0 : MS, useNativeDriver: true }).start(() => then?.());
    const s = { side: 0 as 0 | 1 | -1, was: false };
    const shut = (way = s.side) => {
      if (!s.side) return;
      s.side = 0;
      if (shown === shutMe) shown = null;
      to(way * wide, () => s.side || setSide(0));
    };
    const shutMe = () => shut();
    const show = (at: 1 | -1) => {
      if (shown !== shutMe) shown?.();
      shown = shutMe;
      s.side = at;
      x.setValue(at * wide);
      setSide(at);
    };
    const open = () => {
      if (s.side) return;
      show(1);
      to(0);
    };
    const end = (dx: number, ms: number, ok: boolean) => {
      const yes = ok && goesOn(dx, ms);
      if (s.was) return yes ? shut(dx > 0 ? 1 : -1) : to(0);
      if (!yes || Math.sign(dx) !== -s.side) return shut();
      feel("tap");
      to(0);
    };
    let at = 0;
    const pan = PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.x0 >= EDGE && isSlide(g.dx, g.dy) === true,
      onPanResponderGrant: (_, g) => {
        at = Date.now();
        s.was = !!s.side;
        if (!s.was) show(g.dx < 0 ? 1 : -1);
      },
      onPanResponderMove: (_, g) => x.setValue(s.was ? g.dx : s.side > 0 ? Math.min(wide, Math.max(0, wide + g.dx)) : Math.max(-wide, Math.min(0, g.dx - wide))),
      onPanResponderRelease: (_, g) => end(g.dx, Date.now() - at, true),
      onPanResponderTerminate: (_, g) => end(g.dx, 1, false),
    });
    return { open, shut: shutMe, pan };
  }, [x, wide, calm]);
  useEffect(() => (side ? scroll?.listen(m.shut) : undefined), [side, scroll, m]);
  useEffect(() => () => void (shown === m.shut && (shown = null)), [m]);
  return (
    <View {...m.pan.panHandlers} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ overflow: "hidden" }}>
      {children(m.open)}
      {side ? (
        <View style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
          <Press label="收起工具" squeeze="none" onPress={m.shut} style={{ position: "absolute", inset: 0 }} />
          <View style={[{ position: "absolute", left, right: 0, top: 0, bottom: 0, overflow: "hidden" }, through]}>
            <Animated.View aria-label={`${name}的工具`} style={{ position: "absolute", inset: 0, transform: [{ translateX: x }] }}>
              <SlideCell value={cell}>{tools(m.shut)}</SlideCell>
            </Animated.View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
