/** 展開的樣子：上面一排圖示，按過的那一區打開成一整塊；左右滑直接換下一區。 */
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { type HostInstance, ScrollView, type ScrollViewInstance, View } from "react-native";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { shadow, useLayout, useReducedMotion, useTheme } from "@kit/theme";
import { FillGrid, Icon, Press, Text } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import type { FindHead, FindMine } from "@shared/walk/find.ts";
import { HEAD_LOOK } from "./looks.ts";
import { dragSide, slideIn } from "./motion";
import { TileCard } from "./tile-card.tsx";

const GAP = 9;
const RAIL_DROP = 10;
/** 這一區的顏色，和放在上面的字。 */
function useInk(key: HeadKey): [ink: string, on: string] {
  const { c, dark, tint } = useTheme();
  return [tint(HEAD_LOOK[key].tint), dark ? c.background : c.textOnAccent];
}
export function OpenHead({ heads, head: h, onGo, onClose }: { heads: FindHead[]; head: FindHead; onGo: (k: HeadKey) => void; onClose: () => void }) {
  const { c, sp, simple } = useTheme();
  const { gutter, desk } = useLayout();
  const { state } = useSession();
  const quiet = useReducedMotion() || simple;
  const [ink, on] = useInk(h.key);
  const mine = useApi<FindMine>(state === "member" ? "/find/mine" : null);
  const pct = mine.data?.learned[h.key];
  const pane = useRef<HostInstance>(null);
  // 換區的時候從哪一邊進來；直接按圖示的也照左右的順序。
  const list = heads.filter((x) => x.tiles.length);
  const at = list.findIndex((x) => x.key === h.key);
  const was = useRef(at);
  useLayoutEffect(() => {
    if (was.current !== at && !quiet) slideIn(pane.current, swipe.current ?? (at > was.current ? 1 : -1));
    was.current = at;
    swipe.current = null;
  }, [at, quiet]);
  const swipe = useRef<1 | -1 | null>(null);
  const next = useRef<(by: 1 | -1) => void>(() => undefined);
  useEffect(() => {
    next.current = (by) => {
      swipe.current = by;
      onGo(list[(at + by + list.length) % list.length]!.key);
    };
  });
  const more = list.length > 1;
  useEffect(() => (more ? dragSide(pane.current, { on: (by) => next.current(by), still: quiet }) : undefined), [more, quiet]);
  return (
    <View>
      <Rail heads={heads} now={h.key} onGo={onGo} gutter={gutter} />
      <View {...({ dataSet: { in: "rise" } } as object)} style={{ borderWidth: 2, borderColor: ink, borderRadius: 18, backgroundColor: c.surface, boxShadow: shadow.float, overflow: "hidden" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingLeft: sp(14), paddingRight: sp(8), paddingVertical: sp(8), backgroundColor: ink }}>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text variant="title" lines={2} style={{ color: on }}>
              {h.title}
            </Text>
            {state === "member" ? <Learned pct={pct} on={on} /> : null}
          </View>
          <Press onPress={onClose} aria-expanded label={`收起${h.title}`} style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 44, paddingHorizontal: sp(12), borderRadius: 999, backgroundColor: c.glass }}>
            <Icon name="ph-caret-up-fill" size={15} color={on} />
            <Text variant="callout" bold style={{ color: on }}>
              收起
            </Text>
          </Press>
        </View>
        <View ref={pane} style={[{ padding: sp(11) }, { touchAction: "pan-y" } as object]}>
          <FillGrid items={h.tiles} keyOf={(t) => `${t.kind}:${t.id}`} min={152} gap={10} max={4} render={(t, w) => <TileCard tile={t} width={w} ink={ink} />} />
          <Text variant="caption" bold center tone="muted" style={{ paddingTop: sp(12) }}>
            {desk || !more ? "按住卡片先看一眼" : "按住卡片先看一眼・左右滑換下一區"}
          </Text>
        </View>
      </View>
    </View>
  );
}
/** 學過百分之幾：晚一點才會來，位置先留著，不會跳。 */
function Learned({ pct, on }: { pct: number | undefined; on: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), opacity: pct === undefined ? 0 : 1 }} aria-hidden={pct === undefined}>
      <View style={{ width: 74, height: 6, borderRadius: 9, backgroundColor: c.glass, overflow: "hidden" }}>
        <View style={{ width: `${pct ?? 0}%`, height: 6, borderRadius: 9, backgroundColor: on }} />
      </View>
      <Text variant="caption" bold style={{ color: on }}>
        學過 {pct ?? 0}%
      </Text>
    </View>
  );
}
function Rail({ heads, now, onGo, gutter }: { heads: FindHead[]; now: HeadKey; onGo: (k: HeadKey) => void; gutter: number }) {
  const { sz } = useTheme();
  const { width } = useLayout();
  const box = useRef<ScrollViewInstance>(null);
  const first = useRef(true);
  const d = Math.min(64, sz(48));
  const i = heads.findIndex((x) => x.key === now);
  const aim = useCallback(() => Math.max(0, gutter + i * (d + GAP) + d / 2 - width / 2), [gutter, i, d, width]);
  // 現在這一區的圖示盡量在中間：第一次直接到位，之後滑過去。
  useLayoutEffect(() => {
    box.current?.scrollTo({ x: aim(), animated: !first.current });
    first.current = false;
  }, [aim]);
  return (
    <ScrollView ref={box as RefObject<ScrollViewInstance>} horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter, flexGrow: 0 }} contentContainerStyle={{ gap: GAP, paddingHorizontal: gutter, paddingTop: 2 }}>
      {heads.map((h) => (
        <Dot key={h.key} head={h} d={d} on={h.key === now} onGo={onGo} />
      ))}
    </ScrollView>
  );
}
function Dot({ head: h, d, on, onGo }: { head: FindHead; d: number; on: boolean; onGo: (k: HeadKey) => void }) {
  const { c } = useTheme();
  const [ink, over] = useInk(h.key);
  const direct = !h.tiles.length;
  return (
    <View {...({ dataSet: { fly: h.key } } as object)} style={{ height: d + RAIL_DROP }}>
      <Press
        label={direct ? `打開${h.title}` : h.title}
        href={direct ? (h.href ?? undefined) : undefined}
        onPress={direct ? undefined : () => onGo(h.key)}
        aria-expanded={direct ? undefined : on}
        style={
          on
            ? { width: d, height: d + RAIL_DROP + 2, paddingBottom: RAIL_DROP, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: ink }
            : { width: d, height: d, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }
        }
      >
        <Icon name={HEAD_LOOK[h.key].icon} size={25} color={on ? over : ink} />
      </Press>
    </View>
  );
}
