/** 挑哪一段：整支影片排成一條小圖，拖黃色那一格換別段；點長條的別的地方會直接跳過去。 */
import { useMemo, useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import { useTheme } from "@kit/theme";
import { Img, Text } from "@kit/ui";
import { openerEnd } from "@shared/openers.ts";
import { clock } from "@shared/time.ts";

export function Strip({ long, start, pics, off, onChange }: { long: number; start: number; pics: readonly (string | null)[]; off?: boolean; onChange: (start: number) => void }) {
  const { c, sz, sp } = useTheme();
  const [wide, setWide] = useState(1);
  const secs = openerEnd(long, start) - start;
  const last = Math.max(0, long - secs);
  // 一小時的影片，50 秒只有幾點寬，手指點不到：格子至少這麼寬，位置照比例換算。
  const box = Math.min(wide, Math.max(sz(72), (wide * secs) / Math.max(1, long)));
  const room = Math.max(1, wide - box);
  const live = useRef({ room, box, last, start, onChange, at: 0 });
  Object.assign(live.current, { room, box, last, start, onChange });
  const drag = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          const s = live.current;
          const x = e.nativeEvent.locationX;
          const left = s.last ? (s.start / s.last) * s.room : 0;
          // 按在格子外面：先把格子搬過來，再跟著手指走。
          if (x < left || x > left + s.box) s.start = Math.min(s.last, Math.max(0, ((x - s.box / 2) / s.room) * s.last));
          s.at = s.start;
          s.onChange(s.start);
        },
        onPanResponderMove: (_, g) => {
          const s = live.current;
          // 手指往上下移開越遠，走得越慢：三小時的影片也對得準。
          const fine = 1 / (1 + Math.max(0, Math.abs(g.dy) - 30) / 40);
          s.onChange(Math.min(s.last, Math.max(0, s.at + (g.dx / s.room) * s.last * fine)));
        },
      }).panHandlers,
    [],
  );
  const key = (e: { nativeEvent: { key?: string }; preventDefault?: () => void }) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, PageDown: -30, PageUp: 30 }[e.nativeEvent.key ?? ""] ?? 0;
    if (!by) return;
    e.preventDefault?.();
    onChange(Math.min(last, Math.max(0, start + by)));
  };
  const high = sz(58);
  return (
    <View style={{ gap: sp(6) }}>
      <View
        {...(off ? {} : drag)}
        {...(off ? {} : ({ tabIndex: 0, onKeyDown: key } as object))}
        role="slider"
        aria-label="要放哪一段"
        aria-valuetext={`${clock(start)} 到 ${clock(start + secs)}`}
        onLayout={(e) => setWide(Math.max(1, e.nativeEvent.layout.width))}
        style={[{ height: high, opacity: off ? 0.6 : 1 }, { touchAction: "none", cursor: off ? "default" : "grab", userSelect: "none" } as object]}
      >
        <View style={{ pointerEvents: "none", position: "absolute", top: 4, bottom: 4, left: 0, right: 0, borderRadius: 10, overflow: "hidden", flexDirection: "row", backgroundColor: c.surfaceMuted }}>
          {pics.map((p, i) => (
            <View key={i} style={{ flex: 1 }}>
              <Img src={p} w={80} fill fallback="none" />
            </View>
          ))}
          <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.dim, opacity: 0.45 }} />
        </View>
        <View style={{ pointerEvents: "none", position: "absolute", top: 0, bottom: 0, width: box, left: last ? (start / last) * room : 0, borderRadius: 12, borderWidth: 4, borderColor: c.gold, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.gold, opacity: 0.25 }} />
          <View style={{ backgroundColor: c.gold, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 }}>
            <Text variant="caption" bold fixed style={{ color: c.goldText }}>
              {Math.round(secs)} 秒
            </Text>
          </View>
        </View>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: sp(8) }}>
        <Text variant="caption" tone="muted">0:00</Text>
        <Text variant="caption" tone="warning" bold style={{ flexShrink: 1, textAlign: "center" }}>
          {last ? "拖這一格，換別段" : "整支都放"}
        </Text>
        <Text variant="caption" tone="muted">{clock(long)}</Text>
      </View>
    </View>
  );
}
