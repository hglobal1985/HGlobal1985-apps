/**
 * 管播放器：正在看的、下一支先準備好的，加上再後面第一支 YouTube（它的播放程式很大，第一次要好幾秒，要提早叫醒）。
 * YouTube 和影片各留最多兩個外框重複使用：iPhone 上「可以出聲音」的許可是跟著同一個播放器的，換新的就沒了。
 * 播放器的外框直接放在整疊頁面底下，只改它排在第幾頁，不搬動（YouTube 一搬就會重新載入）。
 */
import type { Reel } from "../../../../../packages/shared/src/stage.ts";
import { ratioOf } from "../../view/reel.ts";
import { cls, frame } from "../dom.ts";
import { IOS } from "../env.ts";
import type { Player, Report } from "./types.ts";
import { video } from "./video.ts";
import { youtube } from "./yt.ts";

export type Pool = {
  /** 正在看的。 */
  now(): Player | null;
  /** 換成這一支，馬上播。i＝第幾頁。 */
  show(r: Reel | null, i: number, play: boolean, sec?: number): Player | null;
  /** 先把這一支準備好、停在起點。 */
  prepare(r: Reel | null, i: number): void;
  /** 再後面的這一支 YouTube 也先叫醒；已經有 YouTube 在用就不用了。 */
  warm(r: Reel, i: number): void;
  /** 他離開短影音了：背後還沒準備好的 YouTube 停掉，不跟下一頁搶；回來再準備。等下一頁的畫面出來再停，當下就停會佔掉換頁的那一格。 */
  rest(gone: () => boolean): void;
  /** 放在背後太久才回來：系統可能已經把播放器收掉，叫它也不會回應。不留了，用到再開新的。all＝正在看的那一個也是。 */
  forget(all: boolean): void;
  /** 影片比例知道了、頁面重新編號了：外框重新擺。 */
  place(): void;
  each(f: (p: Player) => void): void;
};
const kindOf = (r: Reel): Player["kind"] => (r.source.type === "yt" ? "yt" : "video");
const FAR_AWAY = -9;

export function pool(deck: HTMLElement, slot: (i: number) => number, out: Report): Pool {
  type Seat = { p: Player; i: number };
  const seats: Seat[] = [];
  let cur: Seat | null = null;
  let next: Seat | null = null;
  /** 提早叫醒的那個 YouTube。 */
  let woken: Seat | null = null;
  const used = (s: Seat) => s === cur || s === next || s === woken;

  const make = (kind: Player["kind"], box: HTMLElement): Seat => {
    const s: Seat = { p: kind === "yt" ? youtube(box, out) : video(box, out), i: 0 };
    seats.push(s);
    return s;
  };
  const put = (s: Seat) => {
    const r = s.p.reel;
    if (r) frame(s.p.box, used(s) ? slot(s.i) : FAR_AWAY, ratioOf(r));
    else s.p.box.style.setProperty("--i", String(FAR_AWAY));
    cls(s.p.box, "cu", s === cur);
  };
  /** 找一個給這一支用：已經準備好的 ＞ 閒著的同一種 ＞ 新的 ＞ 不是正在看的那一個。 */
  const seat = (r: Reel, busy: Seat | null): Seat => {
    const same = seats.filter((s) => s.p.kind === kindOf(r) && s !== busy);
    const hit = same.find((s) => s.p.reel?.id === r.id) ?? same.find((s) => !used(s)) ?? null;
    if (hit) return hit;
    if (same.length + (busy && busy.p.kind === kindOf(r) ? 1 : 0) < 2) {
      const box = document.createElement("div");
      box.className = "pl fx";
      box.dataset.k = kindOf(r);
      box.style.setProperty("--i", String(FAR_AWAY));
      deck.append(box);
      return make(kindOf(r), box);
    }
    return same.find((s) => s !== cur && s !== woken) ?? same.find((s) => s !== cur) ?? same[0]!;
  };
  /** 沒在用的停掉。iPhone 的 YouTube 只停住、不拆：拆了聲音的許可就沒了。 */
  const tidy = () => {
    for (const s of seats) {
      if (used(s) || !s.p.reel) continue;
      if (IOS && s.p.kind === "yt") s.p.pause();
      else s.p.drop();
    }
    seats.forEach(put);
  };
  // 伺服器先畫好的那一個：接手，不重新載入。
  deck.querySelectorAll<HTMLElement>(".pl").forEach((box) => make(box.dataset.k === "yt" ? "yt" : "video", box));

  return {
    now: () => cur?.p ?? null,
    show(r, i, play, sec) {
      const old = cur;
      if (!r) {
        old?.p.pause();
        cur = null;
        // 四格、訪客頁上面也先留著下一支。
        tidy();
        return null;
      }
      const s = seat(r, null);
      if (old && old !== s) old.p.pause();
      cur = s;
      if (next === s) next = null;
      if (woken === s) woken = null;
      // 剛離開的那一支留著當「旁邊那一支」，滑回來馬上接著看；等下一支要用時才讓出來。
      // 這一支還沒準備好就不留：停住的影片還是會一直下載，會跟它搶網路。
      if (old && old !== s && !next && s.p.reel?.id === r.id && s.p.ready()) next = old;
      s.i = i;
      s.p.load(r, play, sec);
      tidy();
      return s.p;
    },
    prepare(r, i) {
      if (!r || cur?.p.reel?.id === r.id) return;
      if (next?.p.reel?.id === r.id) {
        next.i = i;
        return put(next);
      }
      next = null;
      const s = seat(r, cur);
      next = s;
      if (woken === s) woken = null;
      s.i = i;
      put(s); // 先擺好位置再載入
      s.p.sound(false);
      s.p.load(r, false);
      tidy();
    },
    warm(r, i) {
      if (kindOf(r) !== "yt" || cur?.p.kind === "yt" || next?.p.kind === "yt") return;
      const had = woken?.p.reel?.id === r.id;
      if (!had) woken = null;
      woken ??= seat(r, null);
      woken.i = i;
      put(woken);
      if (had) return;
      woken.p.sound(false);
      woken.p.load(r, false);
    },
    rest(gone) {
      setTimeout(() => {
        const busy = (s: Seat | null) => !!s && s.p.kind === "yt" && !s.p.ready();
        if (!gone()) return;
        if (busy(next)) next!.p.drop(), (next = null);
        if (busy(woken)) woken!.p.drop(), (woken = null);
      }, 350);
    },
    forget(all) {
      next = woken = null;
      for (const s of seats) if (all || s !== cur) s.p.drop();
      if (all) cur = null;
      seats.forEach(put);
    },
    place: () => seats.forEach(put),
    each: (f) => seats.forEach((s) => f(s.p)),
  };
}
