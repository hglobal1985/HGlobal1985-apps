/**
 * 正在看的這一支現在怎樣：動了沒、是不是自己按了暫停、要不要請人點一下、是不是正在抓整批新的。
 * 每 0.3 秒看一次，沒有自己動起來就幫它（什麼時候該幫，在 player/watch.ts）；中間的圓鈕照這裡的狀況畫。
 */
import { now } from "./env.ts";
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
