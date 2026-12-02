/**
 * 中央花園的擺設（杜杜龍 2026-12-02）：商店買的裝飾（彩虹、花圃、花草、天空、美食、玩具、建築…；小動物不在這裡，維持原樣自己走動）。
 * - 點一下＝互動（彈跳）並選取；選取後可以拖曳移動、按「＋」「－」放大縮小、按「✓」完成。
 * - 最後的位置與大小記在伺服器（PUT /farm/layout，存螢幕內的比例位置），該會員所有課程通用；擺設永遠被夾在螢幕範圍內。
 * - 沒擺過的用預設位置（天空類在天空、其他在草地）。參觀別人的花園時只看、不能動。
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Platform, Pressable, Text, View } from "react-native";
import type { DecoLayout } from "@homework/contract";
import { DECO_SCALE } from "@homework/contract";
import { ART, type ArtName } from "./art";
import { artSize } from "./pixel";
import { Sprite } from "./sprite";

export type DecoDef = { id: string; cat: string; emoji: string };
type Pos = { x: number; y: number; s: number };
const ART_OF: Record<string, { name: ArtName; px: number }> = { deco_rainbow: { name: "rainbow", px: 3 }, deco_flowers: { name: "flowers", px: 2.6 } };
const EMOJI_BOX = 42;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** 基本尺寸（縮放倍率 1 時）。 */
function baseSize(id: string): { w: number; h: number } {
  const a = ART_OF[id];
  if (!a) return { w: EMOJI_BOX, h: EMOJI_BOX };
  const { w, h } = artSize(ART[a.name]);
  return { w: w * a.px, h: h * a.px };
}

/** 預設位置（螢幕像素，左上角）：天空類排在建築兩側的天空，其他排在草地上。 */
export function defaultSpots(items: DecoDef[], g: { offX: number; W: number; s: number; skyTop: number; lawnTop: number }): Record<string, { left: number; top: number }> {
  const out: Record<string, { left: number; top: number }> = {};
  let si = 0;
  let gi = 0;
  for (const it of items) {
    if (it.id === "deco_rainbow") out[it.id] = { left: g.offX + g.W * 0.12, top: 44 };
    else if (it.cat === "天空") {
      out[it.id] = { left: g.offX + (si % 2 ? g.W * (0.64 + (si % 4) * 0.09) : g.W * (0.03 + (si % 4) * 0.09)), top: 40 + g.skyTop + (si % 3) * 26 * g.s };
      si += 1;
    } else {
      const row = Math.floor(gi / 9);
      const col = gi % 9;
      out[it.id] = { left: g.offX + g.W * (0.03 + col * 0.105) + (row % 2) * 14, top: 40 + g.lawnTop + row * 40 * g.s + (col % 2) * 12 };
      gi += 1;
    }
  }
  return out;
}

const Item = memo(function Item({ def, area, pos, selected, editable, onSelect, onMove }: { def: DecoDef; area: { w: number; h: number }; pos: Pos; selected: boolean; editable: boolean; onSelect: () => void; onMove: (p: Pos, final: boolean) => void }) {
  const base = baseSize(def.id);
  const w = base.w * pos.s;
  const h = base.h * pos.s;
  const left = clamp(pos.x * area.w - w / 2, 0, Math.max(0, area.w - w));
  const top = clamp(pos.y * area.h - h / 2, 0, Math.max(0, area.h - h));
  const pop = useRef(new Animated.Value(1)).current;
  // 拖曳時只動 Animated 的位移（不重畫整個花園），放開才把最終位置交給上層存起來——這樣拖曳才會順
  const drag = useRef(new Animated.ValueXY()).current;
  const live = useRef({ pos, area, w, h, left, top });
  live.current = { pos, area, w, h, left, top };
  useLayoutEffect(() => {
    drag.setValue({ x: 0, y: 0 }); // 新的位置已經畫上去，位移歸零
  }, [left, top, drag]);
  const bounce = () => Animated.sequence([Animated.timing(pop, { toValue: 1.3, duration: 110, useNativeDriver: true }), Animated.spring(pop, { toValue: 1, friction: 3, tension: 200, useNativeDriver: true })]).start();
  const pan = useMemo(() => {
    const off = (g: { dx: number; dy: number }) => {
      const l = live.current;
      return { x: clamp(g.dx, -l.left, Math.max(0, l.area.w - l.w) - l.left), y: clamp(g.dy, -l.top, Math.max(0, l.area.h - l.h) - l.top) };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => editable,
      onMoveShouldSetPanResponder: () => editable,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        if (Math.abs(g.dx) + Math.abs(g.dy) < 4) return;
        drag.setValue(off(g));
      },
      onPanResponderRelease: (_e, g) => {
        const l = live.current;
        if (Math.abs(g.dx) + Math.abs(g.dy) < 6) {
          drag.setValue({ x: 0, y: 0 });
          bounce();
          onSelect();
          return;
        }
        const o = off(g);
        onMove({ x: (l.left + o.x + l.w / 2) / l.area.w, y: (l.top + o.y + l.h / 2) / l.area.h, s: l.pos.s }, true);
      },
      onPanResponderTerminate: () => drag.setValue({ x: 0, y: 0 }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, drag, onMove, onSelect]);
  const a = ART_OF[def.id];
  return (
    <Animated.View {...pan.panHandlers} accessibilityRole="button" accessibilityLabel={`擺設，點一下互動，拖曳移動`} style={[{ position: "absolute", left, top, width: w, height: h, alignItems: "center", justifyContent: "center", transform: [{ translateX: drag.x }, { translateY: drag.y }, { scale: pop }], zIndex: selected ? 5 : 1, borderWidth: selected ? 2 : 0, borderStyle: "dashed", borderColor: "#ff6f91", borderRadius: 10 }, (Platform.OS === "web" ? { touchAction: "none", cursor: "grab", userSelect: "none" } : null) as object]}>
      {a ? <Sprite name={a.name} px={a.px * pos.s} /> : <Text style={{ fontSize: 34 * pos.s, lineHeight: EMOJI_BOX * pos.s }}>{def.emoji}</Text>}
    </Animated.View>
  );
});

export function DecoLayer({ items, layout, area, defaults, editable, onSave }: { items: DecoDef[]; layout: DecoLayout; area: { w: number; h: number }; defaults: Record<string, { left: number; top: number }>; editable: boolean; onSave: (id: string, p: Pos) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, Pos>>({});
  // 伺服器的配置更新後，清掉本機暫存
  useEffect(() => setLocal({}), [layout]);
  const posOf = (it: DecoDef): Pos => {
    if (local[it.id]) return local[it.id]!;
    const l = layout[it.id];
    if (l) return { x: l.x, y: l.y, s: l.s };
    const d = defaults[it.id] ?? { left: 20, top: 100 };
    const b = baseSize(it.id);
    return { x: (d.left + b.w / 2) / area.w, y: (d.top + b.h / 2) / area.h, s: 1 };
  };
  const cur = items.find((x) => x.id === sel);
  const curPos = cur ? posOf(cur) : null;
  const maxS = (id: string) => Math.min(DECO_SCALE[1], (Math.min(area.w, area.h) * 0.9) / Math.max(baseSize(id).w, baseSize(id).h));
  const resize = (d: number) => {
    if (!cur || !curPos) return;
    const s = clamp(Math.round((curPos.s + d) * 100) / 100, DECO_SCALE[0], maxS(cur.id));
    const p = { ...curPos, s };
    setLocal((m) => ({ ...m, [cur.id]: p }));
    onSave(cur.id, p);
  };
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width: area.w, height: area.h }}>
      {items.map((it) => (
        <Item
          key={it.id}
          def={it}
          area={area}
          pos={posOf(it)}
          selected={sel === it.id}
          editable={editable}
          onSelect={() => setSel((c) => (c === it.id ? null : it.id))}
          onMove={(p, final) => {
            setLocal((m) => ({ ...m, [it.id]: p }));
            if (final) onSave(it.id, p);
          }}
        />
      ))}
      {editable && cur && curPos ? (
        <View style={{ position: "absolute", left: clamp(curPos.x * area.w - 82, 4, area.w - 168), top: clamp(curPos.y * area.h + baseSize(cur.id).h * curPos.s / 2 + 8, 4, area.h - 56), flexDirection: "row", gap: 8, zIndex: 9 }}>
          {[["－", () => resize(-0.25)], ["＋", () => resize(0.25)], ["✓", () => setSel(null)]].map(([t, f]) => (
            <Pressable key={t as string} accessibilityRole="button" accessibilityLabel={t === "－" ? "縮小" : t === "＋" ? "放大" : "完成"} onPress={f as () => void} style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: t === "✓" ? "#5fbf55" : "#fff2b8", borderWidth: 3, borderColor: "#4a3a5a", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontSize: 24, fontWeight: "900", color: t === "✓" ? "#fff" : "#4a3a5a" }}>{t as string}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
