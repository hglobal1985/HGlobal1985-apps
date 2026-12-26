/**
 * 清單的順序：先準備好的先播、壞掉的跳過。
 *
 * YouTube 第一次找一支影片，快的 0.4 秒、慢的 3～5 秒，事先看不出來（2026-12-27 在真的 iPad 上量了兩百多次）。
 * 所以同時準備好幾支，誰先好就先排誰；慢的往後排，輪到它的時候也好了。播過的順序不變，往回滑還是同一支。
 */
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import type { Deck } from "./deck.ts";
import type { Feeds } from "./feeds.ts";
import type { Note } from "./note.ts";
import type { Pool } from "./player/pool.ts";
import type { Track } from "./track.ts";

/** 正在看的這一支等這麼久還不動，後面已經有好的，就先播後面那一支。剛打開的第一支本來就比較久。 */
const HERE_MS = 700;
const OPEN_MS = 1500;

export type Order = {
  /** 有一支準備好了、換頁走到定位了：看看要不要對調。 */
  check(): void;
  /** 這一支壞了：說一聲，換下一支。連續壞三支就不再換。 */
  broken(r: Reel): void;
  /** 正在看的這一支真的動了。 */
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
  /** 還沒有任何一支動起來。 */
  opening(): boolean;
  /** 這一支是他指定要看的（分享連結、按上一頁回來），不可以換人。 */
  asked(): boolean;
  /** 正在看的這一頁換人了：重新進場。 */
  again(): void;
}): Order {
  const { fd, dk, pl, tr, nt } = o;
  /** 播過的：順序不可以變。 */
  const played = new Set<string>();
  const free = (i: number) => !!o.reel(i) && !played.has(o.reel(i)!.id);
  let list = fd.items;
  let was = 0;
  /** 他是往回滑到這一頁的：剛剛滑過去沒看，特地回來看這一支，不換。 */
  let back = false;
  let skips = 0;
  /** 後面有好的、也還沒播過，就和第 i 項對調。 */
  const trade = (i: number) => {
    const j = free(i) ? pl.sooner(i) : 0;
    if (!j || !free(j)) return false;
    fd.swap(i, j);
    pl.traded(i, j);
    return true;
  };
  const check = () => {
    const at = dk.at();
    if (list !== fd.items) [list, was, back] = [fd.items, at, false];
    if (at !== was) [back, was] = [at < was, at];
    if (o.busy()) return;
    if (!back && !o.asked() && tr.waited() > (o.opening() ? OPEN_MS : HERE_MS) && trade(at)) {
      tr.trade(o.reel(at));
      dk.reset(at);
      return o.again();
    }
    if (o.opening()) return;
    for (const i of [at + 1, at + 2]) {
      if (!trade(i)) continue;
      dk.redo(i);
      dk.fill();
      return pl.place();
    }
  };
  setInterval(() => !document.hidden && free(dk.at()) && check(), 200);
  return {
    check,
    fine() {
      skips = 0;
      const r = o.reel(dk.at());
      if (r) played.add(r.id);
    },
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
