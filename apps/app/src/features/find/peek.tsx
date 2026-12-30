/** 按住封面先看一眼：裡面最多三堂課（中心是最新的課表，杜杜龍 2026-12-30），手指滑到哪一堂亮哪一堂，放開就去看，放在外面就取消。按一下就放開（或用滑鼠打開）的會留著，直接點。 */
import { useCallback, useEffect, useRef, useState } from "react";
import { type HostInstance, useWindowDimensions, View } from "react-native";
import { useApi } from "@kit/data";
import { Cover, lockText, stepText } from "@kit/content";
import { go, useLayer } from "@kit/layers";
import { radius, shadow, through, useLayout, useTheme } from "@kit/theme";
import { ErrorView, fromPic, Icon, Img, Overlay, Press, Skeleton, Text } from "@kit/ui";
import { fitBlock } from "@kit/ui/fit-line.ts";
import { clock } from "@shared/time.ts";
import { type CenterPage, monthText } from "@shared/walk/center.ts";
import type { FindInside, MenuTile } from "@shared/walk/find.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { followFinger } from "./finger";
import { useMenu, type PeekAt } from "./menu-context.ts";
import { rowUnder, twoLines } from "./menu-shape.ts";
import { StarFace } from "./star.tsx";
import { hrefOf, insideUrl } from "./tile.tsx";

const MOST = 3;
/** 沒有裡面可以看的（一堂教材、一道食譜、一個檔案）：看的就是它自己。 */
const itself = (t: MenuTile): Tile => ({ kind: t.kind === "recipe" || t.kind === "file" ? t.kind : "lesson", id: t.id, path: t.path, title: t.title, sub: t.note, pic: t.pic, tint: t.tint, on: t.on, seconds: 0, gate: null });

export function Peek({ at, onClose }: { at: PeekAt; onClose: () => void }) {
  const { c, fs, sp, big } = useTheme();
  const { glide } = useMenu();
  const l = useLayout();
  const win = useWindowDimensions();
  const { tile: t } = at;
  const url = insideUrl(t);
  const { data, fail, reload } = useApi<FindInside>(url);
  // 中心：裡面只有課表，先看最新的那一張。
  const center = useApi<CenterPage>(t.kind === "center" ? `/centers/${t.id}` : null);
  const plan = center.data?.schedules[0];
  const items = url ? data?.items.slice(0, MOST) : [itself(t)];
  const rows = useRef<(HostInstance | null)[]>([]);
  const [on, setOn] = useState(-1);
  const [held, setHeld] = useState(at.by === "finger");
  useLayer(true, onClose);
  const latest = useRef({ items, onClose });
  useEffect(() => {
    latest.current = { items, onClose };
  });
  useEffect(() => {
    if (at.by !== "finger") return;
    glide.lock(true);
    const under = (x: number, y: number) =>
      rowUnder(y, x, rows.current.flatMap((el) => {
        const r = (el as unknown as { getBoundingClientRect?: () => DOMRect } | null)?.getBoundingClientRect?.();
        return r ? [{ x: r.left, y: r.top, w: r.width, h: r.height }] : [];
      }));
    const off = followFinger({
      move: (x, y) => setOn(under(x, y)),
      up(x, y, moved) {
        glide.lock(false);
        setHeld(false);
        // 沒有滑、直接放開：留著，讓他用點的。
        if (!moved) return setOn(-1);
        const { items: list, onClose: shut } = latest.current;
        const path = list?.[under(x, y)]?.path;
        shut();
        if (path) go(path);
      },
      cancel: () => (glide.lock(false), setHeld(false), setOn(-1)),
    });
    return () => (glide.lock(false), off());
  }, [at, glide]);
  const wide = Math.min(win.width - sp(24), 420);
  // 橫著拿的手機很矮：不放上面那張大封面，三堂課才放得下。
  const tall = win.height > 560;
  const rowH = big ? fs(16) * 1.3 * 2 + 34 : Math.min(96, (win.height - 330) / 3 > 76 ? 88 : 76);
  const cover = tall && t.kind !== "center" ? Math.min(wide * 0.5, win.height - rowH * MOST - 170) : 0;
  const more = (data?.total ?? 0) - (items?.length ?? 0);
  return (
    <Overlay label={`先看「${t.title}」裡面`}>
      <Press squeeze="none" sound={false} label="關閉" tabIndex={-1} onPress={onClose} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.dim, opacity: 0.6, ...({ cursor: "default" } as object) }} />
      <View {...({ dataSet: { in: "pop", hold: "" } } as object)} style={[{ width: wide, marginHorizontal: "auto", marginVertical: "auto", gap: sp(8), paddingBottom: l.side ? 0 : 40 }, through]}>
        {cover > 90 ? (
          <Press squeeze="row" href={hrefOf(t)} onPress={onClose} label={`打開「${t.title}」`} style={{ height: cover, width: t.who ? cover : (cover * 16) / 9, alignSelf: "center", borderRadius: t.who ? cover : radius.lg, boxShadow: shadow.lift }}>
            {t.who ? <StarFace name={t.title} pic={t.pic} who={t.who} size={cover} /> : <Cover pic={t.pic} title={t.title} tint={t.tint} w={(cover * 16) / 9} radius={radius.lg} logo={t.logo} eager />}
          </Press>
        ) : null}
        <Text fixed bold center lines={2} style={{ color: c.textOnAccent, fontSize: Math.min(fs(18), 30), lineHeight: Math.min(fs(18), 30) * 1.25 }}>
          {twoLines(t)?.join("\n") ?? t.title}
        </Text>
        {t.kind === "center" && !center.fail ? (
          center.data ? (
            <Press squeeze="row" href={hrefOf(t)} onPress={onClose} label={plan ? `${monthText(plan.ym)}課表` : "還沒有課表"} style={{ borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surface }}>
              {plan ? <Img {...fromPic(plan.pic)} w={760} ratio={Math.max(plan.pic.ratio ?? 1.41, wide / (win.height * 0.6))} fit="contain" eager /> : <Text center style={{ padding: sp(24) }}>還沒有課表</Text>}
            </Press>
          ) : (
            <Skeleton fixed height={wide / 1.41} radius={16} />
          )
        ) : items ? (
          items.map((x, i) => <Row key={`${x.kind}:${x.id}`} tile={x} height={rowH} width={wide} on={on === i} held={held} first={i === 0} onPress={onClose} keep={(el) => void (rows.current[i] = el)} />)
        ) : fail ? (
          <View style={{ borderRadius: radius.lg, backgroundColor: c.surface }}>
            <ErrorView fail={fail} onRetry={reload} />
          </View>
        ) : (
          [0, 1, 2].map((i) => <Skeleton key={i} fixed height={rowH} radius={16} />)
        )}
        <Text fixed center lines={2} style={{ color: c.textOnAccent, opacity: 0.9, fontSize: Math.min(fs(14), 24), lineHeight: Math.min(fs(14), 24) * 1.35 }}>
          {t.kind === "center" ? "點一下看課表和地址停車" : held ? "滑到想看的那一個，放開就打開" : more > 0 ? "點封面就看得到全部" : "點一個就打開"}
        </Text>
      </View>
    </Overlay>
  );
}
function Row({ tile: t, height, width, on, held, first, onPress, keep }: { tile: Tile; height: number; width: number; on: boolean; held: boolean; first: boolean; onPress: () => void; keep: (el: HostInstance | null) => void }) {
  const { c, fs } = useTheme();
  const ref = useCallback((el: HostInstance | null) => keep(el), [keep]);
  const pic = Math.min((height - 14) * (16 / 9), width * 0.38);
  const room = [width - pic - 32, height - fs(13) * 1.4 - 16] as const;
  const size = fitBlock(t.title, room[0], room[1], Math.min(fs(17), 30), 13);
  const lock = lockText(t.gate);
  const say = on ? "放開就打開" : (stepText(t.gate) ?? (t.sub || (first ? "最新" : "")));
  return (
    <View ref={ref}>
      <Press
        squeeze="row"
        href={t.path}
        onPress={onPress}
        label={t.title}
        style={{ height, flexDirection: "row", alignItems: "center", gap: 10, padding: 7, borderRadius: 16, borderWidth: 3, borderColor: on ? c.gold : c.surface, backgroundColor: on ? c.warningSoft : c.surface, transform: [{ scale: on ? 1.02 : held ? 0.985 : 1 }] }}
      >
        <View style={{ width: pic }}>
          <Cover pic={t.pic} title={t.title} tint={t.tint} w={pic} radius={10} lock={lock} time={t.seconds ? clock(t.seconds) : ""} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text fixed bold lines={3} style={{ fontSize: size, lineHeight: size * 1.25 }}>
            {t.title}
          </Text>
          {say ? (
            <Text fixed lines={1} tone={on ? "accent" : "muted"} bold={on} style={{ fontSize: Math.min(fs(13), 24), lineHeight: Math.min(fs(13), 24) * 1.4 }}>
              {say}
            </Text>
          ) : null}
        </View>
        {on ? <Icon name="chevron-forward" size={20} fixed color={c.accentText} /> : null}
      </Press>
    </View>
  );
}
