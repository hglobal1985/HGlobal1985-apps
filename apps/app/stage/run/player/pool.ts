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
import { AHEAD, FAR, ORDER, rank, roomOf, RUSH } from "./near.ts";
import { hurry, type Player, type Report } from "./types.ts";
import { video } from "./video.ts";
import { youtube } from "./yt.ts";

export type Pool = {
  /** 正在看的。 */
  now(): Player | null;
  /** 換成這一支，馬上播。i＝第幾頁；r＝null 是沒有影片的頁。 */
  show(r: Reel | null, i: number, play: boolean, sec?: number): Player | null;
  /** 把旁邊還沒載的載一支，停著等；它好了會再叫一次。more＝不只下一支。 */
  ahead(more: boolean): void;
  /** 第 i 頁的 YouTube 還沒好，後面已經有好的：是第幾頁（0＝沒有）。 */
  sooner(i: number): number;
  /** 清單的第 i、j 項對調了。 */
  traded(i: number, j: number): void;
  /** 第一支的播放器有回應了。 */
  first(): void;
  /** iPhone：四個播放器都有回應了，這時候點一下，每一個都拿得到聲音許可。 */
  primed(): boolean;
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
/** 一支多久以內載好、或載好時已經多載了好幾秒，算「網路夠快」：可以好幾支一起載，滑很快也來得及。 */
const QUICK_MS = 2500;
/** 同一個方向連續滑，每支看不到這麼久＝快滑。 */
const RUSH_MS = 2000;
/** 打開網頁多久以內第一個播放器就有回應，算網路不慢。 */
const SOON_MS = 2500;
type Net = { deviceMemory?: number; connection?: { saveData?: boolean } };
/** 他可能看到一半才打開省流量，每次都問。 */
const saving = () => (navigator as Net).connection?.saveData;
const room = () => roomOf({ ios: IOS, modern: "ManagedMediaSource" in window, gb: (navigator as Net).deviceMemory, save: saving() });

/** loud＝他要聲音，而且點過了。 */
export function pool(deck: HTMLElement, slot: (i: number) => number, reelAt: (i: number) => Reel | null, out: Report, loud: () => boolean): Pool {
  /** t＝上一次動是什麼時候；load＝什麼時候開始載的，載好了就是 0。 */
  type Seat = { p: Player; i: number; t: number; load: number };
  const seats: Seat[] = [];
  let cur: Seat | null = null;
  /** 現在在第幾頁（那一頁不一定有影片）。 */
  let at = 0;
  /** 他剛剛往哪邊滑：1＝往下一支，-1＝往回。 */
  let dir = 1;
  /** 上一次換頁、或換過去以後等到它動是什麼時候；同一個方向連續快滑幾支了。 */
  let turned = -1e9;
  let run = 0;
  /** 快滑時多準備一支（播放器夠多、網路夠快才行）。 */
  const rush = () => quick && run > 1 && (now() - turned < RUSH_MS || !cur?.p.ready()) && room() > 3;
  /** 留在旁邊的：先準備好的、剛離開的。 */
  let kept = new Set<Seat>();
  let rolling: Seat | null = null;
  /** 網路夠快：最近載好的那一支很快就好了。 */
  let quick = false;
  /** 第一支的播放器很快就回應了：網路不慢，它在等影片資料的時候就先開別的。 */
  let soon = false;
  /** 還在載的有幾支；順便看剛載好的花了多久。 */
  const busy = () =>
    seats.filter((s) => {
      if (!s.load || !s.p.reel || (s !== cur && !kept.has(s))) return false;
      if (!s.p.ready()) return true;
      quick = now() - s.load < QUICK_MS || s.p.rich();
      s.load = 0;
      if (s === cur) turned = now(); // 等影片的時間不算他停下來看
      return false;
    }).length;

  const make = (kind: Player["kind"], box: HTMLElement): Seat => {
    const s: Seat = { p: kind === "yt" ? youtube(box, out) : video(box, out), i: 0, t: now(), load: 0 };
    seats.push(s);
    return s;
  };
  const add = (kind: Player["kind"]): Seat => {
    const box = document.createElement("div");
    box.className = "pl fx";
    box.dataset.k = kind;
    box.style.setProperty("--i", String(FAR_AWAY));
    deck.append(box);
    return make(kind, box);
  };
  const put = (s: Seat) => {
    const r = s.p.reel;
    if (r) frame(s.p.box, s === cur || kept.has(s) ? slot(s.i) : FAR_AWAY, ratioOf(r));
    else s.p.box.style.setProperty("--i", String(FAR_AWAY));
    cls(s.p.box, "cu", s === cur);
  };
  /** 拿到聲音許可的夠用（這一支＋下一支）：沒拿到的就不拿來播，不然滑過去會突然變靜音。 */
  const strict = (k: Player["kind"]) => IOS && loud() && seats.filter((s) => s.p.kind === k && s.p.may()).length > 1;
  const fit = (s: Seat) => s.p.may() || !strict(s.p.kind);
  const far = (s: Seat) => rank(s.i - at, dir, s.p.kind === "yt", rush());
  /** 它放的還是那一頁的影片，而且離現在不遠。 */
  const near = (s: Seat) => s !== cur && !!s.p.reel && reelAt(s.i)?.id === s.p.reel.id && far(s) < FAR && fit(s);
  const holding = (r: Reel) => seats.find((s) => s.p.reel?.id === r.id && (s === cur || fit(s))) ?? null;
  /** 找一個給第 i 頁用：閒著的 ＞ 新的 ＞ 比它不重要的（離得最遠的先讓）。都沒有就是 null。 */
  const seat = (r: Reel, i: number, must: boolean): Seat | null => {
    const same = seats.filter((s) => s.p.kind === kindOf(r) && fit(s));
    const idle = same.find((s) => s !== cur && !kept.has(s));
    if (idle) return idle;
    if (same.length < room() && !strict(kindOf(r))) return add(kindOf(r));
    const last = same.filter((s) => s !== cur).sort((a, b) => far(b) - far(a))[0] ?? null;
    if (must) return last ?? same[0]!;
    return last && far(last) > rank(i - at, dir, kindOf(r) === "yt", rush()) ? last : null;
  };
  /** 沒在用的停掉，外框擺好。 */
  const tidy = () => {
    for (const s of seats) {
      if (s === cur || kept.has(s) || !s.p.reel) continue;
      if (IOS && s.p.kind === "yt") s.p.park(); // 不拆：許可是跟著播放器的
      else s.p.drop();
    }
    seats.forEach(put);
  };
  const open = () => seats.filter((s) => s.p.kind === "yt");
  /** iPhone 上他還沒點過，YouTube 播放器也還沒開滿。 */
  const early = () => IOS && cur?.p.kind === "yt" && !strict("yt") && open().length < room();
  /** 接下來要準備的，照順序。 */
  const wanted = (more: boolean): [number, Reel][] => {
    const list: [number, Reel][] = [];
    for (const d of more ? (rush() ? RUSH : ORDER) : [1]) {
      const r = reelAt(at + d * dir);
      if (r) list.push([at + d * dir, r]);
    }
    // iPhone：許可只有「點一下」才拿得到，所以在他點以前先把播放器都開好。
    if (more && early()) for (let i = at + AHEAD + 1; i < at + 7 && list.length < room(); i++) {
      const r = reelAt(i);
      if (r && kindOf(r) === "yt") list.push([i, r]);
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
    // 停下來看了：把剛離開的那一支補回來。
    if (run > 1 && !rush()) return (run = 0), out.ready(cur.p);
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
      if (i !== at) {
        const way = i < at ? -1 : 1;
        run = way === dir && now() - turned < RUSH_MS ? run + 1 : 0;
        dir = way;
        turned = now();
      }
      at = i;
      const s = r && (holding(r) ?? seat(r, i, true)!);
      const ready = !s || (s.p.reel?.id === r?.id && s.p.ready());
      if (old && old !== s) old.p.park(), (old.t = now());
      if (rolling === s) rolling = null;
      else stopRoll();
      cur = s;
      // 剛離開的那一支也留著，滑回來馬上接著看。這一支還沒準備好就不留：停住的影片還是會一直下載，會跟它搶網路。
      kept = new Set(seats.filter((x) => near(x) && (ready || x !== old)));
      if (s) {
        s.i = i;
        if (s.p.reel?.id !== r!.id) {
          s.load = now();
          if (old && !sec) hurry(r!);
        }
        s.p.load(r!, play, sec);
      }
      tidy();
      return s?.p ?? null;
    },
    ahead(more) {
      let left = (busy(), rush() ? 4 : early() ? 2 + open().filter((s) => s.p.awake()).length : quick ? 2 : 1) - busy();
      if (cur && !cur.p.ready() && !quick && !(early() && soon)) return;
      kept = new Set(seats.filter(near));
      for (const [i, r] of wanted(more && !saving())) {
        if (cur?.p.reel?.id === r.id) continue;
        const has = holding(r);
        const s = has ?? (left > 0 ? seat(r, i, false) : null);
        if (!s) break;
        kept.add(s);
        s.i = i;
        if (has) {
          if (!has.p.ready()) has.p.load(r, false);
          continue;
        }
        put(s); // 先擺好位置再載入
        s.t = s.load = now();
        s.p.sound(false);
        s.p.load(r, false);
        left--;
      }
      // 他點得太早，播放器還沒開滿：補一個放著，下次他點的時候一起拿許可。
      if (more && left > 0 && strict("yt") && open().length < room()) {
        const i = at + AHEAD + 1;
        const r = reelAt(i);
        if (r && kindOf(r) === "yt") {
          const s = add("yt");
          s.i = i;
          s.p.sound(false);
          s.p.load(r, false);
        }
      }
      tidy();
    },
    sooner(i) {
      const r = reelAt(i);
      const mine = r && holding(r)?.p;
      if (!r || kindOf(r) !== "yt" || mine?.ready() || mine?.coming()) return 0;
      for (let j = i + 1; j <= at + RUSH.length; j++) {
        const x = reelAt(j);
        if (x && holding(x)?.p.proven()) return j;
      }
      return 0;
    },
    traded(i, j) {
      for (const s of seats) s.i = s.i === i ? j : s.i === j ? i : s.i;
    },
    first() {
      soon = performance.now() < SOON_MS;
      // 四個播放器都要在他點以前有回應，才都拿得到聲音許可；一次最多兩個一起開，不讓手機忙不過來。
      if (soon) for (const ms of [300, 800, 1300, 1800]) setTimeout(() => cur && early() && out.ready(cur.p), ms);
    },
    primed: () => !IOS || cur?.p.kind !== "yt" || open().filter((s) => s.p.awake()).length >= room(),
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
        for (const s of kept) {
          if (s.p.kind !== "yt" || s.p.ready()) continue;
          if (IOS) s.p.pause(); // 丟掉的話聲音許可也沒了
          else s.p.drop();
          kept.delete(s);
        }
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
