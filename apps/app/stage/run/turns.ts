/** 換分類（左右滑、按上面那一排）：記得往哪一邊、是不是一類一類逛，讓隔壁那一類先準備好（lanes.ts）。 */
import type { Reel, ReelTab } from "../../../../packages/shared/src/stage.ts";
import type { Feeds } from "./feeds.ts";
import type { Lanes } from "./lanes.ts";
import { type Sides, sides } from "./sides.ts";

export type Turns = Sides & {
  /** 換到那一類。 */
  turn(t: ReelTab): void;
  /** 上下滑過了：不再是剛換過來。 */
  scrolled(): void;
  /** 在看了：左右兩類的第一批先抓好。ok＝到時候還在看同一支。 */
  soon(ok: () => boolean): void;
};
export function turns(root: HTMLElement, o: { fd: Feeds; pl: Lanes; can(): boolean; reel(): Reel | null; tell(t: ReelTab): void; prepare(): void }): Turns {
  const { fd, pl, prepare } = o;
  /** 上一次往哪一邊；turned＝剛換過來，還沒上下滑。 */
  let way: -1 | 1 = 1;
  let turned = false;
  const turn = (t: ReelTab) => {
    o.tell(t);
    pl.now()?.pause();
    // 左右滑過來的，上面那一排已經先亮新的那一類了（lit）。
    way = fd.beside(-1) === fd.now() || fd.beside(1) === t ? 1 : fd.beside(1) === fd.now() || fd.beside(-1) === t ? -1 : 1;
    const again = turned;
    turned = true;
    pl.leave(way, o.reel());
    void fd.tab(t);
    if (again) sd.warm(way, prepare); // 一類一類逛：再下一類的清單現在就抓
  };
  const sd = sides(root, {
    ...fd,
    can: o.can,
    aim: (t) => (pl.aim(fd.peek(t)), t || setTimeout(prepare, 400)),
    leave: (t, ms) => (pl.now()?.pause(), fd.lit(t, ms)),
    go: turn,
  });
  return {
    ...sd,
    turn,
    scrolled: () => void (turned = false),
    soon: (ok) => void setTimeout(() => ok() && sd.warm(way, prepare), turned ? 300 : 1500),
  };
}
