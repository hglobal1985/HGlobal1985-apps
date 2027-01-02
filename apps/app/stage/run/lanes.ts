/**
 * 左右滑換分類，也像上下滑一樣先準備好（2027-01-02 在真的 iPad 上量：原本換過去要等 0.9～1.7 秒才動）。
 * 播放核心（player/）完全不知道有分類：這裡把「換到隔壁那一類」說成「往下一頁」，它就照平常的做法準備、沿用、收掉。
 *
 * - 剛左右滑過來、還沒上下滑以前：「再下一頁」借給下一個分類的第一支，「上一頁」借給剛離開的那一支（滑回去馬上接著播）。
 * - 連續左右滑兩次＝他在一類一類逛：先準備再下一類的，這一類的下一支排第二（平常反過來）。
 * - 手指在拉、放開正在走到定位的時候，什麼都不重新排：上面那一排已經亮新的那一類了，這時候重排會把剛準備好的那一支收掉。
 * - 手指正往旁邊拉：「再下一頁」先借給正要去的那一類，不等放開。
 * - 一上下滑就全部還回去，和以前一模一樣。
 * - 以前看過的那一類也借：載好以後先跳到他看到的那一秒等著（預先載的一律從頭載）。手指已經在拉了才要載的不借，直接從那一秒載比較快。
 */
import type { Reel } from "../../../../packages/shared/src/stage.ts";
import type { Pool } from "./player/pool.ts";
import { hurry } from "./player/types.ts";

/** 隔壁那一類會先看到的那一支；seen＝他看過的，sec＝看到第幾秒。 */
export type Next = { reel: Reel; seen: boolean; sec: number } | null;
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
/** 差這麼多秒以內就當作同一個地方，不用再跳。 */
const NEAR_SEC = 1.5;
const PLACE_MS = 60;

export function lanes(
  make: (slot: (i: number) => number, reelAt: (i: number) => Reel | null) => Pool,
  o: { at(): number; slot(i: number): number; reel(i: number): Reel | null; /** 往 d 那一邊的分類。 */ beside(d: -1 | 1): Next },
): Lanes {
  /** 播放器看到的頁碼＝真的頁碼＋off。 */
  let off = 0;
  /** 左右滑過來停在第幾頁、往哪一邊、剛離開的是哪一支。上下滑過就沒有了。 */
  type Came = { way: -1 | 1; left: Reel | null; /** 連續第二次以上。 */ again: boolean };
  let here: ({ i: number } & Came) | null = null;
  let going: Came | null = null;
  /** 手指正要拉去的那一支；aimed＝為了它另外借了一格。 */
  let goal = "";
  let aimed: Reel | null = null;
  /** 現在這一頁沒有影片（還沒抓到）。 */
  let empty = false;
  const broken = new Set<string>();
  const held = (r: Reel, ready = false) => {
    let yes = false;
    pl.each((p) => (yes ||= p.reel?.id === r.id && (!ready || p.ready())));
    return yes;
  };
  const can = (n: Next): Reel | null => (n && !broken.has(n.reel.id) ? n.reel : null);
  /** 借出去的那一支已經跳到他看到的那一秒了（記編號）。 */
  let placed = "";
  /** 看過的那一類：載好以後跳到他看到的那一秒，動一下確定那裡也載到了。 */
  const place = () => {
    const n = here?.i === o.at() && !goal ? o.beside(here.way) : null;
    if (!n?.seen || n.sec < NEAR_SEC || placed === n.reel.id) return;
    pl.each((p) => {
      if (p.reel?.id !== n.reel.id || p === pl.now() || !p.ready()) return;
      placed = n.reel.id;
      if (Math.abs(p.sec() - n.sec) > NEAR_SEC) p.seek(n.sec), p.beat();
    });
  };
  /** 一類一類逛的時候，「下一頁」和「再下一頁」準備的順序對調；位置不變。對調兩次就是原來的。 */
  const turnedOver = (i: number): number => {
    const d = i - o.at();
    return here?.i === o.at() && here.again && (d === 1 || d === FORE) ? o.at() + 1 + FORE - d : i;
  };
  /** 第 i 頁借給誰；沒有借出去就是 null。 */
  const lent = (i: number): Reel | null => {
    const d = i - o.at();
    if (d === FORE && aimed) return aimed;
    if (here?.i !== o.at()) return null;
    if (d === FORE) return can(o.beside(here.way));
    return d === BACK && here.left && held(here.left) ? here.left : null;
  };
  const pl: Pool = make(
    (i) => o.slot(turnedOver(i - off)),
    (k) => {
      const i = turnedOver(k - off);
      // 逛的時候那一格只給再下一類：還沒抓到就先空著，抓到才不用換掉載到一半的。
      return lent(i) ?? (i === o.at() + FORE && turnedOver(i) !== i ? null : o.reel(i));
    },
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
      placed = "";
      const p = pl.show(r, i + off, play, sec);
      // 先載好的還沒跳到他看到的那一秒，就輪到它了。
      if (p && sec && p.ready() && Math.abs(p.sec() - sec) > NEAR_SEC) p.seek(sec);
      return p;
    },
    ahead(more) {
      if (goal) return;
      pl.ahead(more);
      setTimeout(place, PLACE_MS); // 它剛說「載好了」的那一刻還會自己退回起點，等它停好
    },
    // 借出去的那一格不是這一類的影片：不可以拿來和這一類的對調。
    sooner(i) {
      const j = lent(i) || turnedOver(i) !== i ? 0 : pl.sooner(i + off) - off;
      return j > i && !lent(j) ? j : 0;
    },
    traded: (i, j) => pl.traded(i + off, j + off),
    roll: (d) => pl.roll(turnedOver(o.at() + d) - o.at()),
    leave: (way, left) => void (going = { way, left, again: here?.i === o.at() }),
    hop(to, same) {
      here = going && { i: to, ...going };
      // 還沒抓到、先空著的那一頁不算一步。
      off += o.at() - to + (same || empty ? 0 : 1);
    },
    aim(n) {
      const r = n?.seen && !held(n.reel) ? null : can(n);
      if ((r?.id ?? "") === goal) return;
      rest();
      if (!r) return pl.roll(0);
      const d = [BACK, FORE].find((x) => lent(o.at() + x)?.id === r.id);
      if (!d) {
        // 現在才開始載：從開頭播比較快（和滑太快來不及的時候一樣）。
        if (!held(r)) hurry(r);
        aimed = r;
      }
      if (!held(r, true)) pl.ahead(true);
      goal = r.id;
      pl.roll(turnedOver(o.at() + (d ?? FORE)) - o.at());
    },
    bad: (id) => void broken.add(id),
  };
}
