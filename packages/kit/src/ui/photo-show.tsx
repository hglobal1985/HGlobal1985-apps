/**
 * 一頁一頁自己換的照片牆（中心最上面的封面）：每一格各自用隨機的漸變進場，下一頁先在看不見的地方載好，換的時候不會閃白。
 * 左右滑可以自己換；往回滑看得到剛剛那一頁。一直播下去，不會停在最後一張。
 *   <PhotoShow next={下一頁放什麼} ratio={2.4} seconds={4} move="random" render={(i) => …} />
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useReducedMotion } from "../theme/reduced.ts";
import { useTheme } from "../theme/theme.tsx";
import { useSwipe } from "./use-swipe.ts";

/** 每一種進場長什麼樣子在 theme/kit.css 的 [data-show]。 */
export const SHOW_MOVES = ["fade", "soft-l", "soft-r", "soft-t", "iris", "zoom", "far", "left", "right", "up", "mist", "turn"] as const;
export type ShowMove = (typeof SHOW_MOVES)[number];
type Cell = { /** 第幾張。 */ i: number; move: ShowMove; /** 晚多久才開始（毫秒）。 */ wait: number };
type Page = { id: number; cells: Cell[] };
export type PhotoShowProps = {
  /** 下一頁放哪幾張；每叫一次給下一頁，自己決定怎麼隨機。 */
  next: () => readonly number[];
  ratio: number;
  /** 換好以後停幾秒（換場的時間另外算，照片才看得清楚）；0＝不自己換。 */
  seconds: number;
  move: "random" | "fade" | "none";
  label: string;
  /** 一格：loaded 在圖載好時叫。 */
  render: (i: number, of: number, loaded: () => void) => ReactNode;
};
/** 記得最近幾頁，可以往回滑。 */
const KEEP = 12;
/** 一格換場要多久（毫秒，和 kit.css 的 [data-show] 一樣）。 */
const MOVE_MS = 1000;
/** 下一頁還沒載好最多多等幾次（一次 0.3 秒），網路很慢也不會卡住不動。 */
const WAITS = 14;
function pageOf(id: number, list: readonly number[], move: PhotoShowProps["move"]): Page {
  const order = list.map((_, k) => k).sort(() => Math.random() - 0.5);
  return { id, cells: list.map((i, k) => ({ i, move: move === "random" ? SHOW_MOVES[Math.floor(Math.random() * SHOW_MOVES.length)]! : "fade", wait: order[k]! * 140 })) };
}
export function PhotoShow({ next, ratio, seconds, move, label, render }: PhotoShowProps) {
  const { c } = useTheme();
  const calm = useReducedMotion();
  // at＝正在看第幾頁；was＝剛剛那一頁，墊在下面，新的才有東西可以漸變；後面那一頁先載。
  const [s, set] = useState(() => ({ list: [pageOf(0, next(), move), pageOf(1, next(), move)], at: 0, was: null as Page | null }));
  const done = useRef(new Map<number, number>());
  const turn = useCallback(
    (by: 1 | -1) =>
      set((old) => {
        const at = old.at + by;
        if (at < 0) return old;
        const list = at + 1 < old.list.length ? old.list : [...old.list, pageOf(old.list.at(-1)!.id + 1, next(), move)];
        const cut = Math.max(0, at - KEEP);
        return { list: list.slice(cut), at: at - cut, was: old.list[old.at]! };
      }),
    [next, move],
  );
  const now = s.list[s.at]!;
  const then = s.list[s.at + 1]!;
  useEffect(() => {
    if (!seconds || calm) return;
    const moving = move === "none" ? 0 : MOVE_MS + Math.max(...now.cells.map((x) => x.wait));
    let left = WAITS;
    let t = setTimeout(function go() {
      const ready = (done.current.get(then.id) ?? 0) >= then.cells.length;
      if (ready || left-- <= 0) return turn(1);
      t = setTimeout(go, 300);
    }, seconds * 1000 + moving);
    return () => clearTimeout(t);
  }, [now, then, seconds, calm, turn, move]);
  const swipe = useSwipe(turn);
  const layer = (p: Page, how: "under" | "now" | "wait") => (
    <View key={p.id} aria-hidden={how !== "now"} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, flexDirection: "row", gap: 3, opacity: how === "wait" ? 0 : 1, zIndex: how === "now" ? 2 : how === "under" ? 1 : 0, pointerEvents: how === "now" ? "auto" : "none" }}>
      {p.cells.map((x, k) => (
        <View key={k} {...({ dataSet: how === "now" && s.was && move !== "none" ? { show: x.move } : {} } as object)} style={[{ flex: 1, minWidth: 0, overflow: "hidden" }, { animationDelay: `${x.wait}ms` } as object]}>
          {render(x.i, p.cells.length, () => void done.current.set(p.id, (done.current.get(p.id) ?? 0) + 1))}
        </View>
      ))}
    </View>
  );
  // 往回滑的時候，剛剛那一頁就是「下一頁」：只畫一次。
  const pages = [...(s.was && s.was.id !== now.id && s.was.id !== then.id ? [layer(s.was, "under")] : []), layer(now, "now"), layer(then, s.was?.id === then.id ? "under" : "wait")];
  return (
    <View {...swipe} role="group" aria-label={label} style={{ width: "100%", aspectRatio: ratio, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
      {pages}
    </View>
  );
}
