/**
 * 正在看的這一支現在怎樣：動了沒、是不是自己按了暫停、要不要請人點一下、是不是正在抓整批新的。
 * 每 0.3 秒看一次，沒有自己動起來就幫它（什麼時候該幫，在 player/watch.ts）；中間的圓鈕照這裡的狀況畫。
 */
import { IOS, now } from "./env.ts";
import type { Note } from "./note.ts";
import type { Player } from "./player/types.ts";
import { autoplayDenied, type Dog, look, newDog, progress } from "./player/watch.ts";

/**
 * YouTube 每次開始播，正中間會冒出它自己的暫停圖示（直徑 56），約 3.9 秒才淡掉（2026-12-25 手機、iPhone、電腦三種都量過）。
 * 沒有參數可以關掉，所以用我們自己的圓鈕蓋住（杜杜龍 2026-12-22）；上面畫的就是「點下去會發生的事」。
 */
const ICON_MS = 3900;
/** 換過去多久還沒動才出現瓢蟲：一下子就好的只看到封面，不要閃一隻出來。 */
const BUG_MS = 1000;

/** 這麼快又按一次「停、播」＝他覺得不對勁。 */
const TWICE_MS = 10_000;

/**
 * 安卓：按到別頁（聊天）的那一刻，舞台會收起來，正在準備的 YouTube 量到的大小是 0，回來以後直式的影片就只剩中間一條，
 * 或整個是黑的（杜杜龍 2026-12-28 錄到兩次）。它在 YouTube 裡面，事後改不回來：離開時還沒準備好的，回來重新載。
 */
export function whole(each: (f: (p: Player) => void) => void): { gone(): void; back(): void } {
  let fine: Map<Player, string> | null = null;
  return {
    gone() {
      const list = (fine = new Map<Player, string>());
      each((p) => p.reel && p.ready() && list.set(p, p.reel.id));
    },
    back() {
      const list = fine;
      fine = null;
      if (list && !IOS) each((p) => p.kind === "yt" && p.reel && list.get(p) !== p.reel.id && p.rebuild());
    },
  };
}
export type Guard = {
  /** 使用者自己按了暫停。 */
  paused: boolean;
  /** 瀏覽器不准自己播，正在請人點一下。 */
  asking: boolean;
  /** 手指按著，正在兩倍速。 */
  holding: boolean;
  /** 正在抓整批新的。 */
  fetching: boolean;
  dog: Dog;
  /** 換了一支。 */
  fresh(): void;
  /** 同一支接著播：從別的地方回來、暫停後繼續。 */
  again(back: boolean): void;
  /**
   * 他按了繼續播。同一支很快地連按兩次「停、播」，就把 YouTube 整個重新載、從同一秒接著播：
   * 安卓偶爾會有聲音、秒數也在走，畫面卻是黑的（杜杜龍 2026-12-28 錄到）；那是 YouTube 裡面的事，我們看不到，只能靠他按。
   */
  replay(p: Player | null): void;
  /** 影片往前走了。 */
  moved(): void;
  /** YouTube 自己的圖示要冒出來了（或沒有）。 */
  cover(on: boolean): void;
  center(slow?: boolean): void;
};
export type GuardHost = {
  /** 短影音在畫面上，而且這一頁是影片。 */
  on(): boolean;
  /** 這一頁是影片（不管在不在畫面上）。 */
  reel(): boolean;
  player(): Player | null;
  /** 留言面板開著。 */
  talking(): boolean;
  /** 想要聲音，可是還沒被准許。 */
  hushed(): boolean;
  /** 要請人點一下了；through＝要讓那一下穿過去、直接按到 YouTube 自己。 */
  ask(through: boolean): void;
};
export function guard(nt: Note, h: GuardHost): Guard {
  let since = now();
  let coverTo = 0;
  let last = { id: "", at: 0 };
  const g: Guard = {
    paused: false,
    asking: false,
    holding: false,
    fetching: false,
    dog: newDog(since),
    fresh() {
      since = now();
      coverTo = 0;
      g.paused = g.asking = false;
      g.dog = newDog(since);
    },
    again(back) {
      g.paused = g.asking = false;
      g.dog = newDog(now(), back);
    },
    replay(p) {
      p?.play();
      const id = p?.reel?.id ?? "";
      const twice = id === last.id && now() - last.at < TWICE_MS;
      last = { id: twice ? "" : id, at: now() };
      if (twice && id && p?.kind === "yt" && !IOS) p.rebuild();
    },
    moved: () => progress(g.dog, now()),
    cover: (on) => void (coverTo = on ? now() + ICON_MS : 0),
    center(slow = false) {
      const t = now();
      if (g.fetching) return nt.middle("bug");
      if (!h.reel()) return nt.middle("");
      if (g.asking || g.paused) return nt.middle("play");
      if (slow && t - since > BUG_MS) return nt.middle("bug");
      nt.middle(t < coverTo && !h.talking() ? (h.hushed() ? "mute" : "pause") : "", true);
    },
  };
  setInterval(() => {
    const p = h.player();
    if (!p || !h.on() || g.paused || g.asking || g.holding || g.fetching) return;
    const b = look(g.dog, now(), navigator.onLine, document.hidden);
    if (b.do === "nudge") {
      const mine = g.dog;
      p.nudge(mine.nudged);
      if (p.kind === "yt") void autoplayDenied().then((no) => no && mine === g.dog && (mine.denied = true));
    }
    if (b.do === "rebuild") p.rebuild();
    if (b.do === "ask") {
      g.asking = true;
      h.ask(p.kind === "yt");
    }
    g.center(b.slow);
  }, 300);
  return g;
}
