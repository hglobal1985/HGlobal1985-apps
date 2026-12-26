/**
 * 清單的順序：先準備好的先播、壞掉的跳過。
 *
 * YouTube 第一次找一支影片，快的 0.4 秒、慢的 3～5 秒，事先看不出來（2026-12-27 在真的 iPad 上量了兩百多次）。
 * 所以同時準備好幾支，誰先好就先排誰；慢的往後排，輪到它的時候也好了。只換他還沒看到的，他不會發現。
 */
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import type { Deck } from "./deck.ts";
import type { Feeds } from "./feeds.ts";
import type { Note } from "./note.ts";
import type { Pool } from "./player/pool.ts";
import type { Track } from "./track.ts";

/** 剛打開的第一支等這麼久還不動，後面已經有好的，就先播後面那一支。 */
const OPEN_MS = 2000;

export type Order = {
  /** 有一支準備好了、換頁走到定位了：看看要不要對調。 */
  check(): void;
  /** 這一支壞了：說一聲，換下一支。連續壞三支就不再換。 */
  broken(r: Reel): void;
  /** 有一支真的動了：重新算。 */
  fine(): void;
};
export function order(o: {
  fd: Feeds;
  dk: Deck;
  pl: Pool;
  tr: Track;
  nt: Note;
  step(d: 1, ms: number): void;
  touching(): boolean;
  reel(i: number): Reel | null;
  /** 手指在畫面上、正在換頁、在等他點一下：先不要動。 */
  busy(): boolean;
  /** 還沒有任何一支動起來，而且第一支不是他指定要看的（分享連結、按上一頁回來）。 */
  opening(): boolean;
  /** 第一支換人了：重新進場。 */
  again(): void;
}): Order {
  const { fd, dk, pl, tr, nt } = o;
  let list = fd.items;
  /** 看到過第幾頁：往回看的時候，後面那幾支是他看過的，順序不可以變。 */
  let top = 0;
  let timer = 0;
  let skips = 0;
  const trade = (i: number, j: number) => {
    fd.swap(i, j);
    pl.traded(i, j);
  };
  const check = () => {
    const at = dk.at();
    if (list !== fd.items) [list, top] = [fd.items, at];
    top = Math.max(top, at);
    if (o.busy()) return;
    if (!at && o.opening()) {
      const j = pl.sooner(0);
      if (!j) return;
      clearTimeout(timer);
      const left = OPEN_MS - tr.waited();
      if (left > 0) return void (timer = window.setTimeout(check, left + 10));
      trade(0, j);
      tr.trade(o.reel(0));
      dk.reset(0);
      return o.again();
    }
    if (top > at) return;
    for (const i of [at + 1, at + 2]) {
      const j = pl.sooner(i);
      if (!j) continue;
      trade(i, j);
      dk.redo(i);
      dk.fill();
      return pl.place();
    }
  };
  return {
    check,
    fine: () => void (skips = 0),
    broken(r) {
      const i = dk.at();
      if (!navigator.onLine) return;
      if (skips >= 3 || !fd.items[i + 1]) return nt.stay("ask", "影片暫時無法試看，按「看完整版」看課程");
      skips++;
      nt.flash("這支暫時看不到，換下一支", 1600);
      setTimeout(() => o.reel(dk.at())?.id === r.id && !o.touching() && o.step(1, 200), 900);
    },
  };
}
