/**
 * YouTube 播放器：自己用 postMessage 溝通，不下載官方的控制程式（少一趟下載）。
 *
 * 一定要知道的事（舊網站實測的教訓，docs/rules/reels-home.md）：
 * - 一律先靜音播，真的動了才開聲音；iPhone 開聲音後馬上被停住＝不准，改靜音繼續播。
 * - 播放器不可以藏起來（藏了就不自動播）：沒開始前由封面蓋住，自己幾乎透明（css.ts 的 .pl.on）。
 * - 不可以先建好再搬進別的位置：搬動後有一半機會不播。所以外框固定不動，只改它排在哪一頁。
 * - iPhone 每一個播放器都要在「手指碰到的那一刻」叫過一次「開聲音」，以後才准自己開（只叫「播」不算）。沒叫過就開，它會停住而且再也不動。
 * - iPhone 沿用同一個播放器換影片（換新的就會失去「可以出聲音」的許可）；其他手機每支開新的比較穩。
 * - iPhone 叫它播，它常常答應了卻不動：停一下、馬上再播就會動（packages/shared/src/watch/yt-poke.ts）。
 * - 說「在播」不一定真的動了：預先載的要看到秒數往前走才停住，太早停的，輪到它時會叫不動。
 * - 停著等超過十幾秒，再叫它有時候也不動（真的 iPad，等 4 秒看門狗才重來）：等的時候每隔幾秒動一下（beat），輪到它 1.3 秒還不動就重新載。
 * - 預先載好的不要倒回起點：只多播了不到 0.1 秒，倒回去卻要重新載，滑到它時白等 0.5～1.7 秒（2026-12-27 在真的 iPad 上量的）。
 */
import type { Reel } from "../../../../../packages/shared/src/stage.ts";
import { pokeIn, poker } from "../../../../../packages/shared/src/watch/yt-poke.ts";
import { fitClip } from "../../view/text.ts";
import { IFRAME_ATTRS, youtubeSrc } from "../../view/reel.ts";
import { APPLE, IOS, now, recall, remember, touched } from "../env.ts";
import { hurry, hurryIn, type Player, type Report } from "./types.ts";

const PLAYING = 1;
const PAUSED = 2;
const WAITING = 3;
/** 這幾種代碼＝影片被拿掉、不准放在別的網站、網址錯：再試也沒用。 */
const DEAD = new Set([2, 5, 100, 101, 150, 153]);
/** 預先載的說「在播」以後，最多等多久看秒數有沒有往前走。 */
const MOVE_MS = 500;
/** 停著等的那一支，叫它播、多久不動就重新載。 */
const DEAF_MS = 1300;
/**
 * 影片的資料多久還沒來就重新載：看今天平常要多久（usual），兩倍還沒來就是不會來了。
 * 真的 iPad 量了兩百多支：平常 0.3～1 秒，第一次看的 1.5～3 秒，超過的等再久都不會來，重新載 0.4 秒就好。
 * 網路慢的手機平常就要好幾秒，不可以一直重來，所以不寫死。
 */
const STUCK_MS = 3300;
let usual = 0;
const patience = () => (usual ? Math.min(8000, Math.max(2600, usual * 2)) : STUCK_MS);
/** 已經先載了這麼多秒＝網路夠快（慢的是 YouTube 找影片，不是下載），可以好幾支一起載。 */
const RICH_SEC = 5;
/** 說「在播」、資料也有，秒數卻這麼久沒往前走＝卡死了，催也沒有用，要重新載。 */
const FROZEN_MS = 1500;
/** 沿用同一個播放器換影片失敗過幾次就不再沿用（記一天，之後再給它機會）。 */
const REUSE_KEY = "hg_yt_reuse";
const reuseBad = () => Number(recall(REUSE_KEY)) > Date.now();

type Info = { currentTime?: number; playerState?: number; duration?: number; videoLoadedFraction?: number; videoData?: { video_id?: string; errorCode?: string } };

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
  /** 正在「動一下就停」；叫它動的時候在第幾秒；什麼時候說在播的。 */
  let beating = false;
  let base = 0;
  let playAt = 0;
  let deaf = 0;
  let late = 0;
  let still = 0;
  /** 什麼時候開始載的；資料來了就是 0。載到第幾秒了；開始播的時候在第幾秒、真的往前走了沒。 */
  let loadAt = 0;
  let got = 0;
  let goAt = 0;
  let ran = false;
  let len = 0;
  let tries = 0;
  /** 這個外框還沒播過任何影片。 */
  let newborn = true;
  /** 資料什麼時候來的。 */
  let cameAt = 0;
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
  const poke = poker(APPLE, () => !f || last === PLAYING || (!want && cued && !rolling && !beating), send);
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
    mine = newborn = true;
    loadAt = now();
    got = 0;
    blessed = false; // 許可是跟著播放器的，新的要重新要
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
    blessed = false;
    cuts = 0;
    hush();
  };
  const applySound = () => {
    if (!loud || !want || (IOS && !moving)) {
      soundAt = 0;
      send("mute");
    } else if (IOS && !blessed) hush(); // 還沒拿到許可就開，它會停住：先靜音播，他下一次碰到螢幕就有聲音
    else {
      if (!soundAt) soundAt = now();
      send("unMute");
      send("setVolume", 100);
    }
  };
  const began = () => {
    moving = true;
    delete r?.quick; // 他看過這一段了，之後都播這一段
    goAt = at;
    ran = false;
    frozen();
    if (speed !== 1) send("setPlaybackRate", speed);
    applySound();
  };
  /** 他在看的這一支，秒數沒有往前走（還沒動，或說在播卻卡死了）。 */
  const stuck = () => IOS && want && !(moving && ran);
  /** 開始播以後看一眼：資料有了卻不動，就重新載，不等看門狗（它以為在播，要等 9 秒）。 */
  const frozen = () => {
    clearTimeout(still);
    if (!IOS || tries > 2) return;
    still = window.setTimeout(() => {
      if (!f || !r || !moving || !stuck()) return;
      if (document.hidden || got < at + 2) return frozen(); // 沒在看、還在等網路，不算
      p.rebuild();
    }, FROZEN_MS);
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

  /** 停著等的那一支叫不動：同一個播放器重新載一次（聲音的許可還在），從現在這一秒開始。 */
  const wakeUp = () => {
    clearTimeout(deaf);
    if (!IOS || reuseBad()) return;
    deaf = window.setTimeout(() => {
      if (!f || !r || moving || last === PLAYING || !(want || rolling || beating)) return;
      from = Math.max(0, at - start);
      swap();
    }, DEAF_MS);
  };
  /** 同一個播放器換一支（或重新載同一支）。 */
  const swap = () => {
    cued = beating = mine = false;
    anew();
    poke.in(1500); // 它連「換了一支」都沒回報
    loadAt = now();
    got = 0;
    send("mute");
    send("loadVideoById", { videoId: vid(), startSeconds: start + from });
    dig();
  };
  /** 重新載：先用同一個播放器，再不行才換新的。拿到聲音許可的多試兩次，換了就變靜音。 */
  const again = () => (++tries <= (blessed ? 3 : 1) && heard && !reuseBad() ? swap() : fresh());
  /** 資料一直沒來：重新載。後面排隊等著準備的也才不會被它擋住。 */
  const dig = (least = 300) => {
    clearTimeout(late);
    if (!IOS) return;
    late = window.setTimeout(() => {
      if (!f || !r || moving || cued || idle || last === PLAYING || (last === WAITING && at >= start - 1) || tries > (blessed ? 3 : 1)) return;
      if (document.hidden) loadAt = now();
      if (!heard || document.hidden || now() - loadAt < patience()) return dig(1000);
      again();
    }, Math.max(least, patience() * (tries ? 1.5 : 1) - (now() - loadAt)));
  };
  /** 還沒輪到它：真的動了就停住等著。 */
  const settle = () => {
    if (want || last !== PLAYING || (cued && !beating && !rolling)) return;
    if (at < base + 0.1) {
      const idle = now() - playAt;
      if (idle < MOVE_MS) return;
      // iPhone：資料有了，說在播卻不動＝卡死了。趁還沒輪到它，在後面重新載。
      if (IOS && !cued && !tries && got >= at + 2) {
        if (idle < FROZEN_MS - MOVE_MS) return void setTimeout(settle, MOVE_MS);
        tries++;
        return swap();
      }
    }
    const first = !cued;
    cued = true;
    delete r?.quick;
    beating = false;
    if (!rolling) halt();
    if (first) out.ready(p);
    if (first && at > start + from + 1) send("seekTo", start + from, true);
  };

  const state = (s: number) => {
    const was = last;
    last = s;
    const came = s === PLAYING || (s === WAITING && at >= start - 1 && at > 0);
    if (came && loadAt) {
      cameAt = now();
      newborn = false;
      if (!document.hidden) usual = usual ? usual * 0.7 + (now() - loadAt) * 0.3 : now() - loadAt;
      loadAt = 0;
    }
    // iPhone 還在抓資料的時候不要催：剛好碰到它要開始，會卡死（2026-12-27 真的 iPad，第 30 支卡了 13 秒）。太久沒來由 dig 重新載。
    if (IOS && s === -1 && loadAt) poke.in(0);
    else if (s !== was) poke.in(pokeIn(s === WAITING && at < start - 1 ? -1 : s, moving, cued)); // 還在 0 秒的「等資料」是剛換片，不是卡住
    if (s === PLAYING && was !== PLAYING && want) out.icon(p);
    if (s === WAITING || s === PLAYING) out.wait(p, s === WAITING && want);
    if (s === PLAYING) {
      if (was !== PLAYING) playAt = now();
      if (!want) {
        if (cued && !beating && !rolling) return halt(); // 叫它停了，它晚了一步
        settle();
        setTimeout(settle, MOVE_MS + 20);
        return out.ready(p); // 可以載下一支了，不用等它停好
      }
      if (!moving) {
        began();
        out.go(p);
      }
      if (soundAt && now() - soundAt > 3000) cuts = 0;
    }
    // 畫面上這支自己停了＝瀏覽器不准有聲音：改靜音接著播，不停在露出 YouTube 圖示的畫面。
    if (s === PAUSED && want) {
      const own = poke.mine(); // 是我們催它的那一下，不是瀏覽器不准
      const refused = soundAt && (own || now() - soundAt < 3000);
      if (!own) {
        if (refused && (IOS || !touched()) && (++cuts >= 2 || !touched() || (IOS && !blessed))) giveUp();
        send("playVideo");
      }
      // 還是不動（它不會再回報一次，或只說「在等資料」）：不要停在那裡等看門狗，馬上改靜音接著播。
      if (refused && loud) setTimeout(() => last !== PLAYING && want && loud && (giveUp(), send("playVideo")), 600);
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
    if (loadAt && Number(i.currentTime) > end + 2) return; // 剛改播開頭那一段，這是原本那一段晚到的回報
    if (i.duration) len = i.duration;
    if (!sized && i.duration) {
      sized = true;
      const [s, en] = fitClip(start, end, i.duration);
      if (s !== start) {
        [start, end] = [s, en];
        restart();
      }
    }
    if (typeof i.currentTime === "number") at = i.currentTime;
    ran ||= moving && at >= goAt + 0.05;
    if (i.videoLoadedFraction) got = i.videoLoadedFraction * len;
    if (!want) settle();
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
        dig();
        return poke.in(700);
      }
      out.bare(p);
      [start, end] = [next.start, next.end];
      from = sec;
      at = start + sec;
      cued = moving = sized = rolling = idle = beating = false;
      base = at;
      clearTimeout(deaf);
      clearTimeout(late);
      clearTimeout(still);
      soundAt = cuts = tries = len = 0;
      if (first) {
        mine = true;
        loadAt = now();
        greet();
        return dig();
      }
      if (f && IOS && heard && !reuseBad()) return swap();
      fresh();
      dig();
    },
    play() {
      want = true;
      if (IOS && r && loadAt && now() - loadAt < hurryIn(newborn) && hurry(r)) {
        [start, end, from, at, base] = [r.start, r.end, 0, r.start, r.start];
        sized = rolling = idle = beating = false;
        return heard ? swap() : (fresh(), dig());
      }
      const lazy = idle;
      rolling = idle = beating = false;
      if (cued && !moving) wakeUp();
      if (lazy) dig();
      if (last === PLAYING && !moving) {
        // 手指在滑的時候就已經在後面動了：馬上接手。晚一步再說「動了」，等換頁的事都做完。
        began();
        return void setTimeout(() => want && moving && (out.icon(p), out.go(p)));
      }
      applySound();
      send("playVideo");
      // 載到一半的照它原本排好的時間催，不要因為輪到它就重新來過：催就是「停一下再播」，會把快要動的打斷。
      if (last === PLAYING || (!cued && !moving && !lazy)) return;
      poke.fresh();
      poke.in(cued ? 600 : 350);
    },
    pause() {
      poke.in(0);
      clearTimeout(still);
      // 停住再播＝從停的地方接著，不是回到起點。還沒載好就被叫停的不算準備好。
      cued ||= moving || last === PLAYING;
      idle = !cued;
      want = moving = rolling = beating = false;
      halt();
    },
    park() {
      if (!IOS || cued || moving || idle) return p.pause();
      if (want) send("mute");
      want = rolling = beating = false;
    },
    beat() {
      if (want || rolling || beating || !cued) return;
      beating = true;
      base = at;
      send("mute");
      send("playVideo");
      poke.fresh();
      poke.in(pokeIn(PAUSED, false, true));
      wakeUp();
    },
    roll(on) {
      if (want || rolling === on) return;
      rolling = on;
      if (!cued) return; // 還在載：載好了自己會動
      beating = false;
      base = at;
      if (!on) return poke.in(0), halt();
      wakeUp();
      send("mute");
      send("playVideo");
      poke.fresh();
      poke.in(pokeIn(PAUSED, false, true));
    },
    seek(sec) {
      lastSeek = now();
      at = goAt = start + sec;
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
    may: () => !IOS || blessed,
    awake: () => heard,
    bless() {
      if (!heard) return; // 它還沒回應，聽不到：下一次點再要
      blessed = true; // 影片還沒來也算（真的 iPad，兩次都有聲音）
      send("unMute");
      send("mute");
      if (!want) return;
      applySound();
      send("playVideo");
    },
    stuck,
    nudge(n) {
      if (IOS && last === -1 && loadAt) return; // 還在抓資料
      if (IOS || n > 1) send("mute");
      send("playVideo");
    },
    rebuild() {
      // 還在找影片（太久沒來由 dig 重新載）、影片剛到還沒動：再等一下，現在重來就白等了。
      if (IOS && heard && (loadAt ? now() - loadAt < patience() : now() - cameAt < DEAF_MS)) return;
      // 沿用同一個播放器卻換不過來：這台手機今天先別再沿用。
      if (IOS && !mine) remember(REUSE_KEY, String(Date.now() + 86400_000));
      from = Math.max(0, at - start);
      if (from >= end - start - 1) from = 0;
      moving = cued = rolling = beating = false;
      base = start + from;
      soundAt = 0;
      out.bare(p);
      if (IOS && blessed) return again();
      fresh();
    },
    rich: () => got >= at + RICH_SEC,
    proven: () => cued || moving,
    coming: () => !moving && !loadAt && now() - cameAt < 600,
    ready: () => !!r && (cued || moving || (mine && last === PLAYING)),
    sec: () => Math.max(0, at - start),
    drop() {
      out.bare(p);
      clearInterval(hello);
      clearTimeout(deaf);
      clearTimeout(late);
      clearTimeout(still);
      poke.in(0);
      f?.remove();
      f = null;
      p.reel = r = null;
      want = heard = moving = cued = rolling = beating = false;
    },
  };
  return p;
}
