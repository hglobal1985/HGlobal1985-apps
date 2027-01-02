/**
 * 左右滑換分類，也像上下滑一樣先準備好（2026-01-02 在真的 iPad 上量：原本換過去要等 0.9～1.7 秒才動）。
 * 播放核心（player/）完全不知道有分類：這裡把「換到隔壁那一類」說成「往下一頁」，它就照平常的做法準備、沿用、收掉。
 *
 * - 剛左右滑過來、還沒上下滑以前：「再下一頁」借給下一個分類的第一支，「上一頁」借給剛離開的那一支（滑回去馬上接著播）。
 * - 手指正往旁邊拉：「再下一頁」先借給正要去的那一類，不等放開。
 * - 一上下滑就全部還回去，和以前一模一樣。
 * - 以前看過、播放器已經收掉的那一類不借：預先載的會從頭播，就接不上他看到的那一秒。
 */
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import type { Pool } from "./player/pool.ts";
import { hurry } from "./player/types.ts";

/** 隔壁那一類會先看到的那一支；seen＝他看過的。 */
export type Next = { reel: Reel; seen: boolean } | null;
export type Lanes = Pool & {
  /** 要換分類了：往哪一邊（1、-1），剛剛在看的是哪一支。接著的 hop 就是它。 */
  leave(way: -1 | 1, left: Reel | null): void;
  /** 整批換掉：現在這一頁接下來叫第 to 頁。same＝正在播的還是同一支。 */
  hop(to: number, same: boolean): void;
  /** 手指正往那一類拉（沒有＝放回來了）。 */
  aim(n: Next): void;
  /** 這一支壞了：不要再借。 */
  bad(id: string): void;
};
/** 借出去的是哪兩格：再下一頁、上一頁。 */
const FORE = 2;
const BACK = -1;

export function lanes(
  make: (slot: (i: number) => number, reelAt: (i: number) => Reel | null) => Pool,
  o: { at(): number; slot(i: number): number; reel(i: number): Reel | null; /** 往 d 那一邊的分類。 */ beside(d: -1 | 1): Next },
): Lanes {
  /** 播放器看到的頁碼＝真的頁碼＋off。 */
  let off = 0;
  /** 左右滑過來停在第幾頁、往哪一邊、剛離開的是哪一支。上下滑過就沒有了。 */
  let here: { i: number; way: -1 | 1; left: Reel | null } | null = null;
  let going: { way: -1 | 1; left: Reel | null } | null = null;
  /** 手指正要拉去的那一支；aimed＝為了它另外借了一格。 */
  let goal = "";
  let aimed: Reel | null = null;
  /** 現在這一頁沒有影片（還沒抓到）。 */
  let empty = false;
  const broken = new Set<string>();
  const held = (r: Reel) => {
    let yes = false;
    pl.each((p) => (yes ||= p.reel?.id === r.id));
    return yes;
  };
  const can = (n: Next): Reel | null => (n && !broken.has(n.reel.id) && (!n.seen || held(n.reel)) ? n.reel : null);
  /** 第 i 頁借給誰；沒有借出去就是 null。 */
  const lent = (i: number): Reel | null => {
    const d = i - o.at();
    if (d === FORE && aimed) return aimed;
    if (here?.i !== o.at()) return null;
    if (d === FORE) return can(o.beside(here.way));
    return d === BACK && here.left && held(here.left) ? here.left : null;
  };
  const pl: Pool = make(
    (i) => o.slot(i - off),
    (i) => lent(i - off) ?? o.reel(i - off),
  );
  const rest = () => {
    goal = "";
    aimed = null;
  };
  return {
    ...pl,
    show(r, i, play, sec) {
      if (here && here.i !== i) here = null;
      if (r) going = null;
      rest();
      empty = !r;
      return pl.show(r, i + off, play, sec);
    },
    // 借出去的那一格不是這一類的影片：不可以拿來和這一類的對調。
    sooner(i) {
      const j = lent(i) ? 0 : pl.sooner(i + off) - off;
      return j > i && !lent(j) ? j : 0;
    },
    traded: (i, j) => pl.traded(i + off, j + off),
    leave: (way, left) => void (going = { way, left }),
    hop(to, same) {
      here = going && { i: to, ...going };
      // 還沒抓到、先空著的那一頁不算一步。
      off += o.at() - to + (same || empty ? 0 : 1);
    },
    aim(n) {
      const r = can(n);
      if ((r?.id ?? "") === goal) return;
      rest();
      if (!r) return pl.roll(0);
      const d = [BACK, FORE].find((x) => lent(o.at() + x)?.id === r.id);
      if (!d) {
        // 現在才開始載：從開頭播比較快（和滑太快來不及的時候一樣）。
        if (!held(r)) hurry(r);
        aimed = r;
      }
      goal = r.id;
      pl.ahead(true);
      pl.roll(d ?? FORE);
    },
    bad: (id) => void broken.add(id),
  };
}
