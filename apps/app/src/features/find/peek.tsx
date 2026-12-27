/** 卡片的背面：最新三門。按住的時候放開就翻回去；按小圖示打開的留著，可以直接點進去。 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, Pressable, useWindowDimensions, View } from "react-native";
import { errorText, useApi } from "@kit/data";
import { useLayer } from "@kit/layers";
import { shadow, useTheme } from "@kit/theme";
import { useVisible } from "@kit/theme/visible";
import { Cover } from "@kit/content";
import { Icon, Overlay, Press, Skeleton, Text } from "@kit/ui";
import type { BigTile, FindPeek, PeekRow } from "@shared/walk/find.ts";
import { flipIn, flipOut, onRelease } from "./motion";
import { type Spot, peekPath } from "./tile-card.tsx";

export default function Peek({ tile, at, hold, ink, onClose }: { tile: BigTile; at: Spot; hold: boolean; ink: string; onClose: () => void }) {
  const { c, dark, sp, sz, simple } = useTheme();
  const win = useWindowDimensions();
  const { height } = useVisible();
  const { data, fail } = useApi<FindPeek>(peekPath(tile));
  const box = useRef<HostInstance>(null);
  const [tall, setTall] = useState(0);
  const gone = useRef(false);
  const close = useCallback(() => {
    if (gone.current) return;
    gone.current = true;
    if (simple) onClose();
    else flipOut(box.current, onClose);
  }, [onClose, simple]);
  useLayer(true, close);
  useLayoutEffect(() => {
    if (!simple) flipIn(box.current);
  }, [simple]);
  useEffect(() => (hold ? onRelease(close) : undefined), [hold, close]);
  const w = Math.min(win.width - 24, Math.max(at.w, Math.min(420, sz(330))));
  // 對準那張卡的中間，超出畫面就往裡面推。
  const left = Math.min(Math.max(12, at.x + at.w / 2 - w / 2), win.width - 12 - w);
  const top = Math.max(12, Math.min(at.y + at.h / 2 - (tall || sz(250)) / 2, height - 12 - (tall || sz(250))));
  const onInk = dark ? c.background : c.textOnAccent;
  return (
    <Overlay label={`${tile.title}先看一眼`}>
      <Pressable aria-label="關閉" tabIndex={-1} onPress={close} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
      <View ref={box} onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={{ position: "absolute", left, top, width: w, maxHeight: height - 24, borderRadius: 16, borderWidth: 2, borderColor: ink, backgroundColor: c.surface, boxShadow: shadow.float, overflow: "hidden" }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(8), paddingHorizontal: sp(14), paddingVertical: sp(10), backgroundColor: ink }}>
          <Text variant="headline" lines={2} style={{ color: onInk }}>
            {data?.title ?? tile.title}
          </Text>
          <Text variant="caption" bold style={{ color: onInk }}>
            {data?.label ?? ""}
          </Text>
        </View>
        {data ? (
          data.rows.length ? data.rows.map((r, i) => <Row key={r.path + i} row={r} line={i > 0} />) : <Say text="裡面還沒有內容" />
        ) : fail ? (
          <Say text={errorText(fail)} />
        ) : (
          [1, 2, 3].map((n) => (
            <View key={n} style={{ padding: sp(10) }}>
              <Skeleton height={sz(40)} radius={8} />
            </View>
          ))
        )}
      </View>
    </Overlay>
  );
}
const Say = ({ text }: { text: string }) => (
  <View style={{ padding: 18 }}>
    <Text center tone="muted">
      {text}
    </Text>
  </View>
);
function Row({ row: r, line }: { row: PeekRow; line: boolean }) {
  const { c, sp, sz, big } = useTheme();
  return (
    <Press href={r.path} squeeze="row" style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(56), paddingHorizontal: sp(12), paddingVertical: sp(7), borderTopWidth: line ? 1 : 0, borderTopColor: c.border }}>
      {/* 字很大的時候，位置讓給字。 */}
      {big ? null : (
        <View style={{ width: 68 }}>
          <Cover pic={r.pic} title={r.title} tint={r.tint} w={68} radius={7} eager />
        </View>
      )}
      <Text bold lines={2} style={{ flex: 1, minWidth: 0 }}>
        {r.title}
      </Text>
      {r.lock ? <Icon name="lock-closed" size={14} color={c.textMuted} /> : null}
      {r.note ? (
        <Text variant="caption" tone="muted">
          {r.note}
        </Text>
      ) : null}
    </Press>
  );
}
