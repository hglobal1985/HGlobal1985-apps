/**
 * YouTube 播放器：自己用 postMessage 溝通，不下載官方的控制程式（少一趟下載）。
 *
 * 一定要知道的事（舊網站實測的教訓，docs/rules/reels-home.md）：
 * - 一律先靜音播，真的動了才開聲音；iPhone 開聲音後馬上被停住＝不准，改靜音繼續播。
 * - 播放器不可以藏起來（藏了就不自動播）：沒開始前由封面蓋住，自己幾乎透明（css.ts 的 .pl.on）。
 * - 不可以先建好再搬進別的位置：搬動後有一半機會不播。所以外框固定不動，只改它排在哪一頁。
 * - iPhone 沿用同一個播放器換影片（換新的就會失去「可以出聲音」的許可）；其他手機每支開新的比較穩。
 * - iPhone 叫它播，它常常答應了卻不動：停一下、馬上再播就會動（packages/shared/src/watch/yt-poke.ts）。
 * - 預先載好的不要倒回起點：只多播了不到 0.1 秒，倒回去卻要重新載，滑到它時白等 0.5～1.7 秒（2026-12-27 在真的 iPad 上量的）。
 */
import type { Reel } from "../../../../../packages/shared/src/stage.ts";
import { pokeIn, poker } from "../../../../../packages/shared/src/watch/yt-poke.ts";
import { fitClip } from "../../view/text.ts";
import { IFRAME_ATTRS, youtubeSrc } from "../../view/reel.ts";
import { APPLE, IOS, now, recall, remember, touched } from "../env.ts";
import type { Player, Report } from "./types.ts";

const PLAYING = 1;
const PAUSED = 2;
const WAITING = 3;
/** 這幾種代碼＝影片被拿掉、不准放在別的網站、網址錯：再試也沒用。 */
const DEAD = new Set([2, 5, 100, 101, 150, 153]);
/** 沿用同一個播放器換影片失敗過幾次就不再沿用（記一天，之後再給它機會）。 */
const REUSE_KEY = "hg_yt_reuse";
const reuseBad = () => Number(recall(REUSE_KEY)) > Date.now();
/** 連續幾支開聲音都被停住，就不再自己試，等使用者碰一下。 */
let blocked = 0;

type Info = { currentTime?: number; playerState?: number; duration?: number; videoData?: { video_id?: string; errorCode?: string } };

export function youtube(box: HTMLElement, out: Report): Player {
  let f = box.querySelector("iframe");
  let r: Reel | null = null;
  let start = 0;
  let end = 1;
  /** 要它播／現在這支要有聲音。 */
  let want = false;
  let loud = false;
  /** 有回應／已經換到這一支／動了／預先載好了。 */
  let heard = false;
  let mine = false;
  let moving = false;
  let cued = false;
  /** 還沒輪到它，先在後面靜音動起來。 */
  let rolling = false;
  /** 還沒載好就被叫停了：再輪到它時要重新叫它載。 */
  let idle = false;
  let at = 0;
  let from = 0;
  let sized = false;
  let speed = 1;
  let soundAt = 0;
  let blessed = false;
  let lastSeek = 0;
  let cuts = 0;
  let hello = 0;
  let last = -9;

  /** 它還沒回應以前，叫什麼都沒用（它自己會出錯）：有回應的那一刻會照現在的情形一次說清楚。 */
  const send = (func: string, ...args: unknown[]) => heard && f?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args, id: 1, channel: "widget" }), "*");
  const vid = () => (r?.source.type === "yt" ? r.source.id : "");
  /** 還不動就幫它按「停、播」。停在起點等著的（已經準備好的下一支）不用動。 */
  const poke = poker(APPLE, () => !f || last === PLAYING || (!want && cued && !rolling), send);
  /** 換了一支、重新開始。 */
  const anew = () => {
    last = -9;
    poke.fresh();
  };
  /** 一直打招呼到它回應：伺服器先寫好的播放器，可能在小程式開始跑之前就載好了，等不到「載入完成」。 */
  const greet = () => {
    clearInterval(hello);
    heard = false;
    hello = window.setInterval(() => {
      if (heard || !f) return clearInterval(hello);
      f.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
    }, 100);
  };
  const fresh = () => {
    anew();
    f?.remove();
    box.innerHTML = `<iframe src="${youtubeSrc(vid(), start + from, location.origin).replace(/&/g, "&amp;")}" ${IFRAME_ATTRS}></iframe>`;
    f = box.querySelector("iframe");
    mine = true;
    greet();
  };
  const hush = () => {
    loud = false;
    soundAt = 0;
    send("mute");
    out.hushed(p);
  };
  /** 瀏覽器不准有聲音：這一支改靜音。 */
  const giveUp = () => {
    if (IOS) blocked++;
    blessed = false;
    cuts = 0;
    hush();
  };
  const applySound = () => {
    if (!loud || !want || (IOS && !moving)) {
      soundAt = 0;
      send("mute");
    } else if (IOS && blocked >= 2 && !blessed) hush();
    else {
      if (!soundAt) soundAt = now();
      send("unMute");
      send("setVolume", 100);
    }
  };
  const began = () => {
    moving = true;
    if (speed !== 1) send("setPlaybackRate", speed);
    applySound();
  };
  /** 停住。它回報「停了」會慢一點，先記下來，才不會把停住的當成還在動。 */
  const halt = () => {
    send("pauseVideo");
    if (last === PLAYING) last = PAUSED;
  };
  const restart = () => {
    if (now() - lastSeek < 700) return;
    lastSeek = now();
    send("seekTo", start, true);
    if (want) send("playVideo");
  };
  const lap = () => {
    if (now() - lastSeek < 700) return;
    if (!want || !out.lap(p)) return restart();
    // 換走了：等它滑出畫面，再悄悄回到起點，下次滑回來從頭看。
    setTimeout(() => {
      if (want || rolling) return;
      at = start;
      send("seekTo", start, true);
      send("pauseVideo");
    }, 450);
  };

  const state = (s: number) => {
    const was = last;
    last = s;
    if (s !== was) poke.in(pokeIn(s, moving, cued));
    if (s === PLAYING && was !== PLAYING && want) out.icon(p);
    if (s === WAITING || s === PLAYING) out.wait(p, s === WAITING && want);
    if (s === PLAYING) {
      if (!want) {
        if (!rolling) halt();
        if (cued) return;
        // 預先載好：已經有畫面了，停在這裡等著，滑到它馬上播。
        cued = true;
        if (at > start + from + 1) send("seekTo", start + from, true);
        return out.ready(p);
      }
      if (!moving) {
        began();
        out.go(p);
      }
      if (soundAt && now() - soundAt > 3000) (cuts = 0), blessed || (blocked = 0);
    }
    // 畫面上這支自己停了＝瀏覽器不准有聲音：改靜音接著播，不停在露出 YouTube 圖示的畫面。
    if (s === PAUSED && want) {
      const own = poke.mine(); // 是我們催它的那一下，不是瀏覽器不准
      const refused = soundAt && (own || now() - soundAt < 3000);
      if (!own) {
        if (refused && (IOS || !touched()) && (++cuts >= 2 || !touched())) giveUp();
        send("playVideo");
      }
      // 還是不動（它不會再回報一次）：不要停在那裡等看門狗，馬上改靜音接著播。
      if (refused && loud) setTimeout(() => last === PAUSED && want && loud && (giveUp(), send("playVideo")), 600);
    }
    if (s === 0) lap();
  };

  addEventListener("message", (e) => {
    if (!f || e.source !== f.contentWindow || typeof e.data !== "string" || !r) return;
    let m: { event?: string; info?: unknown };
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    const i = (m.info && typeof m.info === "object" ? m.info : {}) as Info;
    if (!heard) {
      heard = true;
      send("mute");
      if (want || !cued) send("playVideo");
    }
    out.heard(p);
    if (m.event === "onError") return void (mine && DEAD.has(Number(m.info)) && out.dead(p, `YouTube ${Number(m.info)}`));
    // 沿用同一個播放器時，上一支的回報可能晚到：看它說的影片編號對不對。
    if (i.videoData?.video_id) mine = i.videoData.video_id === vid();
    if (!mine) return;
    if (i.videoData?.errorCode) return out.dead(p, `YouTube ${i.videoData.errorCode}`);
    if (!sized && i.duration) {
      sized = true;
      const [s, en] = fitClip(start, end, i.duration);
      if (s !== start) {
        [start, end] = [s, en];
        restart();
      }
    }
    if (typeof i.currentTime === "number") at = i.currentTime;
    const s = m.event === "onStateChange" ? Number(m.info) : i.playerState;
    if (s !== undefined) state(s);
    // 開始前它會先回報 0 秒再跳到起點，那不是影片在動。
    if (typeof i.currentTime === "number" && want && moving) {
      if (at >= end - 0.3) return lap();
      if (at >= start - 1) out.tick(p, Math.max(0, at - start));
    }
  });

  // 「點一下播放」那一下直接按在 YouTube 身上，我們收不到；焦點跑進它裡面就知道他按了，還不動就再幫一把。
  addEventListener("blur", () => setTimeout(() => document.activeElement === f && want && !moving && (poke.fresh(), poke.in(300))));

  const p: Player = {
    kind: "yt",
    box,
    reel: null,
    load(next, play, sec = 0) {
      const same = r?.id === next.id && f;
      const first = !r && next.source.type === "yt" && !!f?.src.includes(`/embed/${encodeURIComponent(next.source.id)}?`); // 伺服器先寫好的那一個，接手就好
      p.reel = r = next;
      want = play;
      if (same) {
        if (play) return p.play();
        // 還在準備的不要動它：它要先動一下才算準備好，那時候自己會停住。
        if (!idle) return;
        idle = false;
        send("playVideo");
        return poke.in(700);
      }
      out.bare(p);
      [start, end] = [next.start, next.end];
      from = sec;
      at = start + sec;
      cued = moving = sized = rolling = idle = false;
      soundAt = cuts = 0;
      if (first) {
        mine = true;
        return greet();
      }
      if (f && IOS && heard && !reuseBad()) {
        mine = false;
        anew();
        poke.in(1500); // 它連「換了一支」都沒回報
        send("mute");
        send("loadVideoById", { videoId: vid(), startSeconds: start + sec });
      } else fresh();
    },
    play() {
      want = true;
      rolling = idle = false;
      if (last === PLAYING && !moving) {
        // 手指在滑的時候就已經在後面動了：馬上接手。晚一步再說「動了」，等換頁的事都做完。
        began();
        return void setTimeout(() => want && moving && (out.icon(p), out.go(p)));
      }
      applySound();
      send("playVideo");
      poke.fresh();
      if (last !== PLAYING) poke.in(350);
    },
    pause() {
      poke.in(0);
      // 停住再播＝從停的地方接著，不是回到起點。還沒載好就被叫停的不算準備好。
      cued ||= moving || last === PLAYING;
      idle = !cued;
      want = moving = rolling = false;
      halt();
    },
    roll(on) {
      if (want || rolling === on) return;
      rolling = on;
      if (!cued) return; // 還在載：載好了自己會動
      if (!on) return poke.in(0), halt();
      send("mute");
      send("playVideo");
      poke.fresh();
      poke.in(pokeIn(PAUSED, false, true));
    },
    seek(sec) {
      lastSeek = now();
      at = start + sec;
      send("seekTo", at, true);
      if (want) send("playVideo");
    },
    rate(x) {
      speed = x;
      send("setPlaybackRate", x);
    },
    sound(on) {
      loud = on;
      applySound();
    },
    bless() {
      blessed = true;
      if (!want) return send("unMute"), send("mute");
      applySound();
      send("playVideo");
    },
    nudge(n) {
      if (IOS || n > 1) send("mute");
      send("playVideo");
    },
    rebuild() {
      // 沿用同一個播放器卻換不過來：這台手機今天先別再沿用。
      if (IOS && !mine) remember(REUSE_KEY, String(Date.now() + 86400_000));
      from = Math.max(0, at - start);
      if (from >= end - start - 1) from = 0;
      moving = cued = rolling = false;
      soundAt = 0;
      out.bare(p);
      fresh();
    },
    ready: () => !!r && (cued || moving),
    sec: () => Math.max(0, at - start),
    drop() {
      out.bare(p);
      clearInterval(hello);
      poke.in(0);
      f?.remove();
      f = null;
      p.reel = r = null;
      want = heard = moving = cued = rolling = false;
    },
  };
  return p;
}
