/**
 * 找課的主畫面：左邊的分區固定，右邊一條往下滑（chapters.tsx）。點一格在原地打開（inside.tsx）、打字換成搜尋結果（results.tsx），
 * 都是蓋在分區那一條上面，那一條一直留著，所以關掉就在原來的地方。左右的動作由 glide 負責。
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type ScrollViewInstance, View } from "react-native";
import type { ApiState } from "@kit/data";
import { breakStay, noteStay, useStay } from "@kit/layers";
import { useLayout, useReducedMotion, useTheme } from "@kit/theme";
import { ErrorView, Pane, Skeleton } from "@kit/ui";
import { lineWidth } from "@kit/ui/fit-line.ts";
import type { HeadKey } from "@shared/gate.ts";
import { type FindHead, type FindPage, HEAD_PAGE } from "@shared/walk/find.ts";
import type { SearchPage } from "@shared/walk/search.ts";
import { useBox } from "./box";
import { Chapters, softOf } from "./chapters.tsx";
import { GiftCard, useDraw } from "./gift.tsx";
import { createGlide } from "./glide";
import { Inside } from "./inside.tsx";
import { HEAD_LOOK, headOf } from "./looks.ts";
import { cameFrom, type Opened, turn, turnNow } from "./memory.ts";
import { MenuContext, type PeekAt } from "./menu-context.ts";
import { mixed, chaptersOf, type Placed, railAt, sameSpot, shapeOf, threeOf, zoneAt } from "./menu-shape.ts";
import { Peek } from "./peek.tsx";
import { type Found, Rail } from "./rail.tsx";
import { Results, type ToZone } from "./results.tsx";

const NONE: readonly FindHead[] = [];
type Props = {
  page: ApiState<FindPage>;
  /** 正在找的字；空的就是平常的樣子。 */
  q: string;
  found: ApiState<SearchPage>;
  opened: Opened | null;
  /** 關掉打開的那一格，回到分區那一條。 */
  onShut: () => void;
  /** 首頁的捷徑帶來的：跳到那一區，跳完叫 onJumped。 */
  jump: HeadKey | undefined;
  onJumped: () => void;
  onWord: (q: string) => void;
  /** 鍵盤開著：版面先不要跟著變矮。 */
  typing: boolean;
  /** 交給上面的按鈕：回到最上面、幫我挑一個。 */
  hand: { current: { top: () => void; draw: () => void } | null };
};
export function Menu({ page, q, found, opened, onShut, jump, onJumped, onWord, typing, hand }: Props) {
  const { c, fs, sz, big, tint } = useTheme();
  const { large } = useLayout();
  const calm = useReducedMotion();
  const { ref, size, onLayout } = useBox(typing);
  const [glide] = useState(createGlide);
  const base = useRef<ScrollViewInstance>(null);
  const toZone = useRef<ToZone>(null);
  const { data, fail, reload } = page;
  // 沒有網路時手機裡存的可能是改版以前的資料：這一版不認得的分區跳過。
  const heads = useMemo<readonly FindHead[]>(() => (data?.heads ?? found.data?.zones?.map((z) => ({ key: z.key, title: z.title, count: null, href: HEAD_PAGE[z.key], tiles: [] })) ?? NONE).filter((z) => headOf(z.key)), [data, found.data]);
  // 第一個畫面的封面：進到找課就換一批，返回不換。畫出來以前就換好，不會看到它換。
  const [seed, setSeed] = useState(turn.seed);
  useLayoutEffect(() => setSeed(turnNow()), []);
  // 寰宇明星、教育中心整區的順序也跟著換（創辦人、自己的中心永遠第一個），中心輪流放哪三張照片一起換；別區照伺服器給的順序。
  const zones = useMemo(() => heads.map((z) => (z.key === "people" || z.key === "centers" ? { ...z, tiles: mixed(z.tiles, z.tiles.length, seed).map((t) => threeOf(t, seed)) } : z)), [heads, seed]);
  const keys = useMemo(() => zones.map((z) => z.key), [zones]);
  const [width, height] = [size?.width ?? 0, size?.height ?? 0];
  const shape = useMemo(() => shapeOf({ width, height, large, big, fs, sz, em: lineWidth }, zones.map((z) => z.title)), [width, height, large, big, fs, sz, zones]);
  const tops = useMemo(() => chaptersOf(shape, zones), [shape, zones]);
  const ready = !!size && !!data;

  // 資料更新多了幾格、手機轉個方向：停在同一區、同一格。
  const placed = useRef<Placed | null>(null);
  useLayoutEffect(() => {
    if (!ready) return;
    const now = { shape, tops, keys };
    const was = placed.current;
    placed.current = now;
    if (was) glide.shift((y) => sameSpot(was, now, y));
  }, [ready, glide, shape, tops, keys]);

  // 目前在第幾區：抽卡的光從這裡開始走。放在 ref，捲動時整頁不用重畫。
  const at = useRef<number | null>(null);
  useEffect(() => glide.listen((_y, zone) => void (at.current = zone)), [glide]);
  useEffect(() => {
    const inks = zones.map((z) => tint(HEAD_LOOK[z.key].tint));
    glide.paint({ row: shape.rail.row, total: shape.rail.total, view: shape.view, soft: inks.map((x) => softOf(c.background, x)), ink: inks, calm, rail: shape.rail.fits ? null : (y, zone) => railAt(shape, y, zone) });
  }, [glide, zones, shape, calm, c, tint]);

  // 打開的那一格在哪一區：剛剛按的那一區；重新整理、別人分享的就找第一個有它的。
  const tile = opened ? (zones.flatMap((z) => z.tiles).find((t) => t.kind === opened.kind && t.id === opened.id) ?? null) : null;
  const home = useMemo(() => {
    if (!opened) return -1;
    const came = cameFrom(opened);
    const near = came ? keys.indexOf(came) : -1;
    return near >= 0 ? near : zones.findIndex((z) => z.tiles.some((t) => t.kind === opened.kind && t.id === opened.id));
  }, [opened, keys, zones]);
  // 關掉時多留一下，讓封面縮回原來那一格。
  const [shown, setShown] = useState<Opened | null>(opened);
  if (opened && (shown?.kind !== opened.kind || shown.id !== opened.id)) setShown(opened);
  const leaving = !!shown && !opened;
  const [color, setColor] = useState(0);
  if (home >= 0 && color !== home) setColor(home);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setShown(null), calm ? 0 : 210);
    return () => clearTimeout(t);
  }, [leaving, calm]);

  // 標籤跟著誰走：搜尋時由結果那一塊自己接手，打開一格時停在那一區，平常跟著分區那一條。
  const searching = !!q;
  useEffect(() => (ready ? glide.base(base.current) : undefined), [glide, ready]);
  useEffect(() => {
    if (searching || !ready) return;
    glide.follow(opened ? { box: null, spot: () => (home >= 0 ? home : null) } : { box: base.current, spot: (y) => zoneAt(tops, y, shape.view) });
  }, [glide, searching, ready, opened, home, tops, shape.view]);

  /** 等打開的那一格關好才跳（返回時會先放回原位，不可以跟它搶）。 */
  const wish = useRef<number | null>(null);
  const jumpTo = useCallback((i: number, now?: boolean) => glide.jump(tops.tops[i] ?? 0, now), [glide, tops]);
  useEffect(() => {
    if (opened || wish.current === null) return;
    breakStay();
    jumpTo(wish.current, true);
    wish.current = null;
  }, [opened, jumpTo]);
  const pick = useCallback(
    (i: number) => {
      if (searching) return toZone.current?.go(keys[i]!);
      if (!opened) return jumpTo(i);
      wish.current = i;
      onShut();
    },
    [searching, opened, keys, jumpTo, onShut],
  );
  // 打開時記住分區那一條捲到哪：重新整理以後，返回一樣回到剛剛那一格。別人分享的網址沒有記過，返回就到它那一區。
  const [spot, keepSpot] = useStay("find-y", -1);
  const had = useRef(opened);
  useEffect(() => {
    if (!ready) return;
    if (opened && !had.current) keepSpot(glide.spot());
    if (!opened !== !had.current) noteStay();
    had.current = opened;
  }, [ready, opened, glide, keepSpot]);
  const back = useRef(opened ? spot : -1);
  useEffect(() => {
    if (!ready || back.current < 0) return;
    const y = back.current;
    back.current = -1;
    glide.shift(() => y);
  }, [ready, glide]);
  const shutInside = useCallback(() => {
    if (opened && !cameFrom(opened) && spot < 0 && home >= 0) wish.current = home;
    onShut();
  }, [opened, spot, home, onShut]);
  const slide = useCallback((i: number) => (opened ? pick(i) : jumpTo(i, true)), [opened, pick, jumpTo]);
  // 給左邊的兩個動作永遠是同一個，打開、關掉一格時左邊不用重畫。
  const act = useRef({ pick, slide });
  useEffect(() => {
    act.current = { pick, slide };
  }, [pick, slide]);
  const onPick = useCallback((i: number) => act.current.pick(i), []);
  const onSlide = useCallback((i: number) => act.current.slide(i), []);
  const zone = jump ? keys.indexOf(jump) : -1;
  useEffect(() => {
    if (!jump || !ready) return;
    if (zone >= 0) {
      breakStay();
      jumpTo(zone);
    }
    onJumped();
  }, [jump, ready, zone, jumpTo, onJumped]);

  const [peek, setPeek] = useState<PeekAt | null>(null);
  const shut = useCallback(() => setPeek(null), []);
  const draw = useDraw(keys, at, (i) => !opened && !searching && jumpTo(i, true));
  useEffect(() => {
    hand.current = { top: () => glide.jump(0), draw: () => !draw.busy && draw.start() };
  });
  const tools = useMemo(() => ({ glide, shape, peek: setPeek }), [glide, shape]);
  // 還在找的時候，左邊先不要變淡。
  const hits = useMemo<Found>(() => (searching && found.data ? new Map(found.data.zones?.map((z) => [z.key, z.total])) : null), [searching, found.data]);
  const covered = !!opened || searching;
  return (
    <MenuContext value={tools}>
      <View ref={ref} onLayout={onLayout} style={{ flex: 1, minHeight: 0, flexDirection: "row", overflow: "hidden" }}>
        {!size ? null : !zones.length && fail ? (
          <View style={{ flex: 1 }}>
            <ErrorView fail={fail} onRetry={reload} />
          </View>
        ) : (
          <>
            {zones.length ? <Rail zones={zones} shape={shape} found={hits} lamp={draw.lamp} glide={glide} onPick={onPick} onSlide={onSlide} /> : <View style={{ width: shape.rail.w, backgroundColor: c.surfaceMuted }}>{WAIT.map((n) => <WaitRow key={n} height={shape.rail.row} width={shape.rail.w} chip={shape.rail.chip} side={shape.rail.look === "side"} />)}</View>}
            <View style={{ flex: 1, minWidth: 0 }}>
              {data ? (
                <View {...({ inert: covered } as object)} style={{ flex: 1, minHeight: 0 }}>
                  <Pane scrollRef={base} onRefresh={reload} onScroll={glide.tell}>
                    <Chapters zones={zones} shape={shape} tops={tops} seed={seed} />
                  </Pane>
                </View>
              ) : fail ? (
                <ErrorView fail={fail} onRetry={reload} />
              ) : (
                WAIT.map((n) => <WaitCovers key={n} n={shape.over.n} height={shape.rail.row} w={shape.over.w} h={shape.over.h} gap={shape.over.gap} pad={shape.over.pad} />)
              )}
              {shown ? <Inside key={`${shown.kind}:${shown.id}`} at={shown} tile={tile} shape={shape} ink={tint(HEAD_LOOK[zones[color]?.key ?? "courses"].tint)} leaving={leaving} onBack={shutInside} /> : null}
              {searching ? <Results q={q} found={found} keys={keys} onWord={onWord} to={toZone} /> : null}
            </View>
          </>
        )}
      </View>
      {peek ? <Peek at={peek} onClose={shut} /> : null}
      {draw.gift || draw.fail ? <GiftCard draw={draw} title={(k) => zones.find((z) => z.key === k)?.title ?? ""} /> : null}
    </MenuContext>
  );
}
const WAIT = [0, 1, 2, 3, 4, 5, 6, 7];
/** 左邊的底已經是灰的：圖示和名稱的位置用比較淡的那一色。 */
function WaitRow({ height, width, chip, side }: { height: number; width: number; chip: number; side: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ height, alignItems: "center", justifyContent: "center", gap: side ? 9 : 5, flexDirection: side ? "row" : "column" }}>
      <View style={{ height: chip, width: chip, borderRadius: chip * 0.3, backgroundColor: c.background }} />
      <View style={{ height: 12, width: side ? width - chip - 34 : width * 0.66, borderRadius: 6, backgroundColor: c.background }} />
    </View>
  );
}
const WaitCovers = ({ n, height, w, h, gap, pad }: { n: number; height: number; w: number; h: number; gap: number; pad: number }) => (
  <View style={{ height, flexDirection: "row", alignItems: "center", gap, paddingHorizontal: pad }}>
    {Array.from({ length: n }, (_, i) => (
      <Skeleton key={i} fixed height={h} width={w} radius={10} />
    ))}
  </View>
);
