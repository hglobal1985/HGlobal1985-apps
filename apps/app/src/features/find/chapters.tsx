/** 找課右邊那一條：最上面一次看完十區（每一區一排封面，和左邊對齊），往下滑是十區接成一條，章名黏在上面。高度都是算好的，只畫附近的幾排。 */
import { memo, startTransition, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { mix, useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";
import { fitLine } from "@kit/ui/fit-line.ts";
import { count } from "@shared/text.ts";
import type { FindHead } from "@shared/walk/find.ts";
import { HEAD_LOOK } from "./looks.ts";
import { useMenu } from "./menu-context.ts";
import { type Chapters as Tops, isWide, rowsIn, rowsNear, type Shape, wideCard, windowAt } from "./menu-shape.ts";
import { Tile } from "./tile.tsx";

/** 章名和標籤的底色：同一個顏色，兩邊才接得起來。 */
export const softOf = (background: string, ink: string): string => mix(background, ink, 0.16);
const washOf = (background: string, ink: string): object => ({ backgroundColor: background, backgroundImage: `linear-gradient(${softOf(background, ink)}, ${mix(background, ink, 0.04)})` });

export const Chapters = memo(function Chapters({ zones, shape, tops, end }: { zones: readonly FindHead[]; shape: Shape; tops: Tops; /** 最下面：還沒找到的話。 */ end: ReactNode }) {
  const { glide } = useMenu();
  const { view } = shape;
  const [[lo, hi], setNear] = useState(() => windowAt(0, view, null));
  useEffect(() => {
    // 每捲半個畫面才重新決定要畫哪幾排。
    const half = Math.max(1, view / 2);
    return glide.listen((y, _zone, from) => {
      const next = windowAt(from === null ? Math.max(0, Math.round(y / half)) * half : y, view, from);
      const put = () => setNear((had) => (had[0] === next[0] && had[1] === next[1] ? had : next));
      // 跳到別區要和位置一起換；平常捲動時分段慢慢畫，不搶手指。
      if (from === null) startTransition(put);
      else put();
    });
  }, [glide, view]);
  return (
    <>
      <View style={{ height: shape.over.total }}>{lo < shape.over.total ? zones.map((z, i) => <Shelf key={z.key} zone={z} i={i} shape={shape} />) : null}</View>
      {zones.map((z, i) => {
        const [from, to] = isWide(z.tiles) ? [0, 1] : rowsNear(tops.tops[i]! + shape.head + 6, shape.cell.step, rowsIn(z.tiles, shape.cell.cols), lo, hi);
        return <Chapter key={z.key} zone={z} shape={shape} top={tops.tops[i]!} height={tops.heights[i]!} from={from} to={to} />;
      })}
      <View style={{ minHeight: tops.rest }}>{end}</View>
    </>
  );
});
/** 第一個畫面的一排。 */
const Shelf = memo(function Shelf({ zone: z, i, shape }: { zone: FindHead; i: number; shape: Shape }) {
  const { n, w, h, gap, pad } = shape.over;
  const row = shape.rail.row;
  return (
    <View style={{ height: row, flexDirection: "row", alignItems: "center", gap, paddingHorizontal: pad }}>
      {isWide(z.tiles) ? <Wide zone={z} height={h} /> : z.tiles.slice(0, n).map((t, k) => <Tile key={`${t.kind}:${t.id}`} bare tile={t} head={z.key} w={w} h={h} y={(i + 0.5) * row} x={(k + 0.5) / n} style={{ width: w }} />)}
    </View>
  );
});
const Chapter = memo(function Chapter({ zone: z, shape, top, height, from, to }: { zone: FindHead; shape: Shape; top: number; height: number; from: number; to: number }) {
  const { c, tint } = useTheme();
  const { cols, w, cover, step, gap, pad } = shape.cell;
  const ink = tint(HEAD_LOOK[z.key].tint);
  const first = shape.head + 6;
  return (
    <View role="region" aria-label={z.title} style={[{ height }, washOf(c.background, ink)]}>
      <View style={[{ height: shape.head, top: 0, zIndex: 2, backgroundColor: softOf(c.background, ink) }, { position: "sticky" } as object]}>
        <ChapterHead zone={z} width={shape.pane - pad} ink={ink} />
      </View>
      {isWide(z.tiles) ? (
        <View style={{ position: "absolute", top: first, left: pad, right: pad }}>
          <Wide zone={z} height={wideCard(shape)} />
        </View>
      ) : (
        z.tiles.slice(from * cols, to * cols).map((t, k) => {
          const [r, q] = [from + Math.floor(k / cols), k % cols];
          return <Tile key={`${t.kind}:${t.id}`} tile={t} head={z.key} w={w} h={cover} y={top + first + r * step + cover / 2} x={(q + 0.5) / cols} style={{ position: "absolute", width: w, top: first + r * step, left: pad + q * (w + gap) }} />;
        })
      )}
    </View>
  );
});
function ChapterHead({ zone: z, width, ink }: { zone: FindHead; width: number; ink: string }) {
  const { fs, sz, big } = useTheme();
  const { icon, unit } = HEAD_LOOK[z.key];
  const amount = z.count === null ? "" : `${count(z.count)} ${unit}`;
  const all = z.href ? fs(14) * 3.4 + 18 : 0;
  // 字放很大時，先不寫數量：左邊已經有了。
  const room = width - Math.min(sz(24), 34) - 24 - all;
  const wide = !big && amount && room > fs(13) * (amount.length * 0.62 + 1) + fs(20) * z.title.length;
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 7, paddingLeft: 10, paddingRight: 4 }}>
      <Icon name={icon} size={Math.min(sz(24), 34)} fixed color={ink} />
      <Text fixed bold role="heading" aria-level={2} lines={2} style={{ flexShrink: 1, color: ink, fontSize: fitLine(z.title, room, fs(20), 13), lineHeight: fitLine(z.title, room, fs(20), 13) * 1.25 }}>
        {z.title}
      </Text>
      <View style={{ flex: 1 }} />
      {wide ? (
        <Text variant="caption" style={{ paddingRight: all ? 0 : 6 }}>
          {amount}
        </Text>
      ) : null}
      {z.href ? (
        <Press href={z.href} label={`${z.title}，看全部`} style={{ flexDirection: "row", alignItems: "center", minHeight: sz(44), paddingHorizontal: 4 }}>
          <Text variant="callout" bold style={{ color: ink }}>
            全部
          </Text>
          <Icon name="chevron-forward" size={15} color={ink} />
        </Press>
      ) : null}
    </View>
  );
}
/** 沒有封面可以放的那一區：一張寬卡，按了直接過去（繳作業、還讀不到的雲端頻道）。 */
function Wide({ zone: z, height }: { zone: FindHead; height: number }) {
  const { c, fs, tint } = useTheme();
  const link = z.tiles[0];
  const href = link?.path ?? z.href;
  const size = Math.min(fs(15), height * 0.34);
  const text = link?.title ?? (href ? `打開${z.title}` : "這裡還沒有內容");
  const body = (
    <>
      <Icon name={HEAD_LOOK[z.key].icon} size={Math.min(26, height * 0.55)} fixed color={tint(HEAD_LOOK[z.key].tint)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text fixed bold lines={2} style={{ fontSize: size, lineHeight: size * 1.25, color: href ? c.text : c.textMuted }}>
          {text}
        </Text>
        {link?.note && height > size * 1.25 + fs(13) * 1.3 + 8 ? (
          <Text fixed tone="muted" lines={2} style={{ fontSize: Math.min(size, fs(13)), lineHeight: Math.min(size, fs(13)) * 1.3 }}>
            {link.note}
          </Text>
        ) : null}
      </View>
      {href ? <Icon name="chevron-forward" size={18} color={c.textMuted} /> : null}
    </>
  );
  const box = { flex: 1, minHeight: height, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border } as const;
  return href ? (
    <Press squeeze="row" href={href} label={text} style={box}>
      {body}
    </Press>
  ) : (
    <View style={box}>{body}</View>
  );
}
