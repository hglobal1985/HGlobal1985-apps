/** 找課右邊那一條：最上面一次看完每一區（一區一排封面，和左邊對齊，每次進來隨機挑），往下滑是每一區接成一條，章名黏在上面。高度都是算好的，只畫附近的幾排。 */
import { memo, startTransition, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { brandBacks, mix, useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";
import { fitLine } from "@kit/ui/fit-line.ts";
import type { FindHead } from "@shared/walk/find.ts";
import { AllButton } from "./all-button.tsx";
import { HEAD_LOOK } from "./looks.ts";
import { useMenu } from "./menu-context.ts";
import { type Chapters as Tops, checker, coverOf, FIRST, isWide, mixed, rowsNear, shelfOf, type Shape, wideCard, windowAt } from "./menu-shape.ts";
import { bandOf, ZoneMark } from "./rail.tsx";
import { Tile } from "./tile.tsx";

/** 章名和標籤的底色：同一個顏色，兩邊才接得起來。 */
export const softOf = (background: string, ink: string): string => mix(background, ink, 0.16);
const washOf = (background: string, ink: string): object => ({ backgroundColor: background, backgroundImage: `linear-gradient(${softOf(background, ink)}, ${mix(background, ink, 0.04)})` });

export const Chapters = memo(function Chapters({ zones, shape, tops, seed }: { zones: readonly FindHead[]; shape: Shape; tops: Tops; /** 第一個畫面這次用哪一批封面（memory.ts 的 turn）。 */ seed: number }) {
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
      <View style={{ height: shape.over.total }}>{lo < shape.over.total ? zones.map((z, i) => <Shelf key={z.key} zone={z} i={i} shape={shape} seed={seed} />) : null}</View>
      {zones.map((z, i) => {
        const rows = tops.rows[i]!;
        const [from, to] = rowsNear(tops.tops[i]! + shape.head + FIRST, rows, lo, hi);
        return <Chapter key={z.key} zone={z} shape={shape} top={tops.tops[i]!} height={tops.heights[i]!} rows={rows} from={from} to={to} />;
      })}
      <View style={{ height: tops.rest }} />
    </>
  );
});
const nightOf = (key: FindHead["key"], row: number, col: number): string | undefined => (key === "brands" ? brandBacks[checker(row, col)] : undefined);
/** 第一個畫面的一排。 */
const Shelf = memo(function Shelf({ zone: z, i, shape, seed }: { zone: FindHead; i: number; shape: Shape; seed: number }) {
  const { c, tint } = useTheme();
  const { n, w, h, gap, pad } = shape.over;
  const row = shape.rail.row;
  const tiles = useMemo(() => mixed(shelfOf(z.tiles), n, seed), [z.tiles, n, seed]);
  return (
    <View style={{ height: row, flexDirection: "row", alignItems: "center", gap, paddingHorizontal: pad, backgroundColor: bandOf(c.background, tint(HEAD_LOOK[z.key].tint)) }}>
      {isWide(tiles) ? <Wide zone={z} height={h} /> : tiles.map((t, k) => <Tile key={`${t.kind}:${t.id}`} bare tile={t} head={z.key} w={w} h={h} y={(i + 0.5) * row} x={(k + 0.5) / n} night={nightOf(z.key, 0, k)} style={{ width: w }} />)}
    </View>
  );
});
const Chapter = memo(function Chapter({ zone: z, shape, top, height, rows, from, to }: { zone: FindHead; shape: Shape; top: number; height: number; rows: readonly number[]; from: number; to: number }) {
  const { c, tint } = useTheme();
  const { cols, w, gap, pad } = shape.cell;
  const cover = coverOf(shape, z.tiles);
  const ink = tint(HEAD_LOOK[z.key].tint);
  const first = shape.head + FIRST;
  return (
    <View role="region" aria-label={z.title} style={[{ height }, washOf(c.background, ink)]}>
      <View style={[{ height: shape.head, top: 0, zIndex: 2, backgroundColor: softOf(c.background, ink) }, { position: "sticky" } as object]}>
        <ChapterHead zone={z} width={shape.pane} ink={ink} />
      </View>
      {isWide(z.tiles) ? (
        <View style={{ position: "absolute", top: first, left: pad, right: pad }}>
          <Wide zone={z} height={wideCard(shape)} />
        </View>
      ) : (
        z.tiles.slice(from * cols, to * cols).map((t, k) => {
          const [r, q] = [from + Math.floor(k / cols), k % cols];
          return <Tile key={`${t.kind}:${t.id}`} tile={t} head={z.key} w={w} h={cover} y={top + first + rows[r]! + cover / 2} x={(q + 0.5) / cols} night={nightOf(z.key, r, q)} style={{ position: "absolute", width: w, top: first + rows[r]!, left: pad + q * (w + gap) }} />;
        })
      )}
    </View>
  );
});
function ChapterHead({ zone: z, width, ink }: { zone: FindHead; width: number; ink: string }) {
  const { fs, sz } = useTheme();
  const mark = Math.min(sz(28), 40);
  // 右邊的「全部」鈕最寬大約是這樣。
  const size = fitLine(z.title, width - mark - 28 - Math.min(sz(88), 120), fs(20), 13);
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingRight: 4 }}>
      {/* 按章名＝按右邊的箭頭。 */}
      <Press href={z.href} squeeze="row" label={`打開${z.title}`} style={{ flex: 1, minWidth: 0, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ZoneMark icon={HEAD_LOOK[z.key].icon} ink={ink} size={mark} />
        <Text fixed bold role="heading" aria-level={2} lines={2} style={{ flex: 1, color: ink, fontSize: size, lineHeight: size * 1.25 }}>
          {z.title}
        </Text>
      </Press>
      <AllButton name={z.title} ink={ink} href={z.href} />
    </View>
  );
}
/** 還沒有封面可以放的那一區（還沒有內容、一時讀不到）：一張寬卡，按了去它的整頁。 */
function Wide({ zone: z, height }: { zone: FindHead; height: number }) {
  const { c, fs, tint } = useTheme();
  const size = Math.min(fs(15), height * 0.34);
  return (
    <Press squeeze="row" href={z.href} label={`打開${z.title}`} style={{ flex: 1, minHeight: height, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
      <ZoneMark icon={HEAD_LOOK[z.key].icon} ink={tint(HEAD_LOOK[z.key].tint)} size={Math.min(34, height * 0.55)} />
      <Text fixed bold lines={2} style={{ flex: 1, minWidth: 0, fontSize: size, lineHeight: size * 1.25 }}>
        打開{z.title}
      </Text>
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Press>
  );
}
