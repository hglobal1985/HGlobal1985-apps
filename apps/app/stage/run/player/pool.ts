/**
 * 管播放器：正在看的、他正往那邊滑的兩支先準備好的、另一邊的一支。每一種最多留幾個外框看手機（near.ts），重複使用。
 *
 * - 為什麼要準備兩支：連續快滑的時候，下一支常常還沒載好（2026-12-27 在真的 iPad 上量：準備好的 0.2～0.4 秒，沒準備好的 1～2 秒）。
 * - 往回滑也一樣：看他剛剛往哪邊滑，就先準備那一邊的兩支（同一天量的：只留剛離開的那一支，連續往回滑每支要等 0.6～1.6 秒）。
 * - 一次只載一支：正在看的動了才載下一支，下一支好了才載再下一支，不互相搶網路。
 * - 附近都不是 YouTube 時，再往後找第一支先叫醒：它的播放程式很大，第一次要好幾秒。
 * - iPhone 的 YouTube 只停住、不拆：「可以出聲音」的許可是跟著同一個播放器的，拆了就沒了。
 * - 外框直接放在整疊頁面底下，只改它排在第幾頁，不搬動（YouTube 一搬就會重新載入）。
 */
import type { Reel } from "../../../../../packages/shared/src/stage.ts";
import { ratioOf } from "../../view/reel.ts";
import { cls, frame } from "../dom.ts";
import { IOS, now } from "../env.ts";
import { AHEAD, FAR, ORDER, rank, roomOf } from "./near.ts";
import type { Player, Report } from "./types.ts";
import { video } from "./video.ts";
import { youtube } from "./yt.ts";

export type Pool = {
  /** 正在看的。 */
  now(): Player | null;
  /** 換成這一支，馬上播。i＝第幾頁；r＝null 是沒有影片的頁。 */
  show(r: Reel | null, i: number, play: boolean, sec?: number): Player | null;
  /** 把旁邊還沒載的載一支，停著等；它好了會再叫一次。more＝不只下一支。 */
  ahead(more: boolean): void;
  /** 手指往那邊拖了（1＝下一支、-1＝上一支、0＝沒有要換）：那一支先在後面靜音動起來，滑過去就已經在播。 */
  roll(d: number): void;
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
/** 停著等的 YouTube，每一支隔多久動一下；多久看一次輪到誰。 */
const BEAT_MS = 9000;
const LOOK_MS = 2000;
type Net = { deviceMemory?: number; connection?: { saveData?: boolean } };
/** 他可能看到一半才打開省流量，每次都問。 */
const saving = () => (navigator as Net).connection?.saveData;
const room = () => roomOf({ ios: IOS, modern: "ManagedMediaSource" in window, gb: (navigator as Net).deviceMemory, save: saving() });

export function pool(deck: HTMLElement, slot: (i: number) => number, reelAt: (i: number) => Reel | null, out: Report): Pool {
  /** t＝上一次動是什麼時候。 */
  type Seat = { p: Player; i: number; t: number };
  const seats: Seat[] = [];
  let cur: Seat | null = null;
  /** 現在在第幾頁（那一頁不一定有影片）。 */
  let at = 0;
  /** 他剛剛往哪邊滑：1＝往下一支，-1＝往回。 */
  let dir = 1;
  /** 留在旁邊的：先準備好的、剛離開的。 */
  let kept = new Set<Seat>();
  let rolling: Seat | null = null;

  const make = (kind: Player["kind"], box: HTMLElement): Seat => {
    const s: Seat = { p: kind === "yt" ? youtube(box, out) : video(box, out), i: 0, t: now() };
    seats.push(s);
    return s;
  };
  const put = (s: Seat) => {
    const r = s.p.reel;
    if (r) frame(s.p.box, s === cur || kept.has(s) ? slot(s.i) : FAR_AWAY, ratioOf(r));
    else s.p.box.style.setProperty("--i", String(FAR_AWAY));
    cls(s.p.box, "cu", s === cur);
  };
  const far = (s: Seat) => rank(s.i - at, dir, s.p.kind === "yt");
  /** 它放的還是那一頁的影片，而且離現在不遠。 */
  const near = (s: Seat) => s !== cur && !!s.p.reel && reelAt(s.i)?.id === s.p.reel.id && far(s) < FAR;
  const holding = (r: Reel) => seats.find((s) => s.p.reel?.id === r.id) ?? null;
  /** 找一個給第 i 頁用：閒著的 ＞ 新的 ＞ 比它不重要的（離得最遠的先讓）。都沒有就是 null。 */
  const seat = (r: Reel, i: number, must: boolean): Seat | null => {
    const same = seats.filter((s) => s.p.kind === kindOf(r));
    const idle = same.find((s) => s !== cur && !kept.has(s));
    if (idle) return idle;
    if (same.length < room()) {
      const box = document.createElement("div");
      box.className = "pl fx";
      box.dataset.k = kindOf(r);
      box.style.setProperty("--i", String(FAR_AWAY));
      deck.append(box);
      return make(kindOf(r), box);
    }
    const last = same.filter((s) => s !== cur).sort((a, b) => far(b) - far(a))[0] ?? null;
    if (must) return last ?? same[0]!;
    return last && far(last) > rank(i - at, dir, kindOf(r) === "yt") ? last : null;
  };
  /** 沒在用的停掉，外框擺好。 */
  const tidy = () => {
    for (const s of seats) {
      if (s === cur || kept.has(s) || !s.p.reel) continue;
      if (IOS && s.p.kind === "yt") s.p.pause();
      else s.p.drop();
    }
    seats.forEach(put);
  };
  /** 接下來要準備的，照順序。 */
  const wanted = (more: boolean): [number, Reel][] => {
    const list: [number, Reel][] = [];
    for (const d of more ? [...ORDER] : [1]) {
      const r = reelAt(at + d * dir);
      if (r) list.push([at + d * dir, r]);
    }
    if (!more || cur?.p.kind === "yt" || list.some(([, r]) => kindOf(r) === "yt")) return list;
    for (let i = at + AHEAD + 1; i < at + 7; i++) {
      const r = reelAt(i);
      if (r && kindOf(r) === "yt") return [...list, [i, r]];
    }
    return list;
  };
  const stopRoll = () => {
    rolling?.p.roll(false);
    rolling = null;
  };
  // 停太久的會叫不動：正在看的順順地播時，輪流讓旁邊的動一下，一次一支。
  setInterval(() => {
    if (!cur?.p.ready() || rolling || document.hidden) return;
    const s = [...kept].filter((x) => x.p.kind === "yt" && x.p.ready() && now() - x.t > BEAT_MS).sort((a, b) => far(a) - far(b))[0];
    if (!s) return;
    s.t = now();
    s.p.beat();
  }, LOOK_MS);
  // 伺服器先畫好的那一個：接手，不重新載入。
  deck.querySelectorAll<HTMLElement>(".pl").forEach((box) => make(box.dataset.k === "yt" ? "yt" : "video", box));

  return {
    now: () => cur?.p ?? null,
    show(r, i, play, sec) {
      const old = cur;
      if (i !== at) dir = i < at ? -1 : 1;
      at = i;
      const s = r && (holding(r) ?? seat(r, i, true)!);
      const ready = !s || (s.p.reel?.id === r?.id && s.p.ready());
      if (old && old !== s) old.p.pause(), (old.t = now());
      if (rolling === s) rolling = null;
      else stopRoll();
      cur = s;
      // 剛離開的那一支也留著，滑回來馬上接著看。這一支還沒準備好就不留：停住的影片還是會一直下載，會跟它搶網路。
      kept = new Set(seats.filter((x) => near(x) && (ready || x !== old)));
      if (s) {
        s.i = i;
        s.p.load(r!, play, sec);
      }
      tidy();
      return s?.p ?? null;
    },
    ahead(more) {
      if (cur && !cur.p.ready()) return;
      kept = new Set(seats.filter(near));
      for (const [i, r] of wanted(more && !saving())) {
        if (cur?.p.reel?.id === r.id) continue;
        const has = holding(r);
        const s = has ?? seat(r, i, false);
        if (!s) break;
        kept.add(s);
        s.i = i;
        if (has) {
          if (has.p.ready()) continue;
          has.p.load(r, false);
          break;
        }
        put(s); // 先擺好位置再載入
        s.t = now();
        s.p.sound(false);
        s.p.load(r, false);
        break;
      }
      tidy();
    },
    roll(d) {
      const s = (d && seats.find((x) => kept.has(x) && x.i === at + d)) || null;
      if (s === rolling) return;
      stopRoll();
      rolling = s;
      s?.p.roll(true);
    },
    rest(gone) {
      setTimeout(() => {
        if (!gone()) return;
        for (const s of kept) if (s.p.kind === "yt" && !s.p.ready()) s.p.drop(), kept.delete(s);
      }, 350);
    },
    forget(all) {
      kept.clear();
      rolling = null;
      for (const s of seats) if (all || s !== cur) s.p.drop();
      if (all) cur = null;
      seats.forEach(put);
    },
    place: () => seats.forEach(put),
    each: (f) => seats.forEach((s) => f(s.p)),
  };
}
