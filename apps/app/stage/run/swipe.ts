/** 手指上下滑：畫面跟著手指走，放手以後換下一支、上一支，或彈回原位。 */
import type { Deck } from "./deck.ts";
import type { Feeds } from "./feeds.ts";
import type { Gesture } from "./gesture.ts";
import type { Lanes } from "./player/types.ts";
import { rubber, settleMs, stepOf } from "./snap.ts";
import type { Turns } from "./turns.ts";

export function swipe(o: {
  fd: Feeds;
  dk: Deck;
  pl: Lanes;
  /** 左右換分類；正在換的時候不收上下滑。 */
  side: Turns;
  /** 現在可不可以滑；可以的話順便把後面幾頁先畫好。 */
  ready(): boolean;
  enter(i: number, ms: number): void;
}): Pick<Gesture, "side" | "down" | "start" | "move" | "end"> {
  const { fd, dk, pl, side } = o;
  return {
    side,
    down: () => dk.moving() || side.moving(),
    start() {
      if (side.moving() || !o.ready()) return false;
      dk.grab();
      return true;
    },
    move(dy) {
      const i = dk.at();
      const wall = (dy > 0 && !fd.items[i - 1]) || (dy < 0 && !fd.items[i + 1]);
      dk.drag(wall ? rubber(dy, dk.h()) : dy);
      pl.roll(wall ? 0 : -Math.sign(dy)); // 還沒放手，那一支就先在後面動起來
    },
    end(dy, v) {
      const i = dk.at();
      const s = stepOf({ dy, v, h: dk.h() });
      if (s && fd.items[i + s]) side.scrolled(), o.enter(i + s, settleMs(dk.h() - Math.abs(dy), v));
      else pl.roll(0), dk.settle(i, settleMs(dy, 0));
    },
  };
}
