/**
 * YouTube：自己用 postMessage 溝通，不下載官方的控制程式。
 * - 外框只建一次、不搬動（搬了就會重新載入）；換影片用 loadVideoById。
 * - 影片上的點擊一律不給它；它自己的標題、標誌裁在外面看不到（tube.ts），正中間那顆由我們的按鈕蓋住。
 * - 影片真的動了才露出來：手機剛放上去、剛換片時，會先把外框畫在最上面半秒（docs/new/notes/watch.md「閃一下黑」）。
 * - 它播廣告時不會說，外面只知道「叫它播了、一直沒動」：過 8 秒就說一聲（slow），讓他打開原本的畫面按略過（raw）。
 * - 要在使用者按下去的那一刻送出播放（中間不可以有等待），iPhone 才會有聲音。不准的話先靜音播，再請他點一下。
 * - iPhone 叫它播，它常常答應了卻不動：停一下、馬上再播就會動（poke）。
 */
import { appleWeb, pokeIn, poker } from "@shared/watch/yt-poke.ts";
import { BARE, type Rect, SLOW_MS, trueRatio, TUBE } from "./tube.ts";
import type { Engine, Report, Start } from "./types.ts";

const [ENDED, PLAYING, PAUSED, WAITING] = [0, 1, 2, 3];
/** 按了幾毫秒還沒動，就當作不准有聲音。 */
const STUCK_MS = 2500;
const GONE = { why: "gone", text: "這支影片已經刪除或設為私人" } as const;
const EMBED = { why: "embed", text: "影片的主人不允許在這裡播放" } as const;

type Info = { currentTime?: number; duration?: number; playerState?: number; videoLoadedFraction?: number; videoData?: { video_id?: string; isLive?: boolean; errorCode?: string }; progressState?: { seekableEnd?: number; isAtLiveHead?: boolean }; videoContentRect?: Rect };
/** 看不見、又不會被瀏覽器當成藏起來（那樣它不准自己播）。 */
const DIM = "0.01";

export function youtube(box: HTMLElement, out: Report): Engine {
  let f: HTMLIFrameElement | null = null;
  let o: Start | null = null;
  let want = false;
  let heard = false;
  /** 它正在播的是我要的那一支（換影片時，上一支的回報會晚到）。 */
  let mine = false;
  let moved = false;
  let live = false;
  let muted = false;
  /** 聲音由我們的聲音檔出（pair.ts）。 */
  let quiet = false;
  /** 已經重建過一次／直播已經跳到現在過一次。 */
  let retried = false;
  let jumped = false;
  let at = 0;
  let state = -1;
  let hello = 0;
  let stuck = 0;
  /** 等它動；已經說過「一直沒動」；正露著原本的畫面；說過的比例。 */
  let lag = 0;
  let slow = false;
  let bare = false;
  let shape = 0;

  const id = () => (o?.source.type === "yt" ? o.source.id : "");
  const send = (func: string, ...args: unknown[]) => f?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args, id: 1, channel: "widget" }), "*");
  const poke = poker(appleWeb(navigator.userAgent, navigator.maxTouchPoints), () => !f || !want || bare || state === PLAYING, send);
  /** YouTube 的框載好以後才聽得到：還沒回答就每 0.1 秒再打一次招呼。 */
  const greet = () => {
    clearTimeout(hello);
    heard = false;
    const again = () => {
      if (heard) return;
      f?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
      hello = window.setTimeout(again, 100);
    };
    hello = window.setTimeout(again, 100);
  };
  const show = (on: boolean) => f && (f.style.opacity = on || bare ? "1" : DIM);
  const strip = (on: boolean) => {
    bare = on;
    if (f) Object.assign(f.style, on ? BARE : TUBE);
    show(moved);
  };
  /** 要它播：從現在起 8 秒沒動就說一聲；沒有網路的不用說。每動一下都重新算；不用等了就收回。 */
  const wait = () => {
    clearTimeout(lag);
    lag = window.setTimeout(() => navigator.onLine && out.slow((slow = true)), SLOW_MS);
  };
  const calm = () => {
    clearTimeout(lag);
    if (bare) strip(false);
    if (slow) out.slow((slow = false));
  };
  const build = () => {
    f?.remove();
    f = document.createElement("iframe");
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.title = "影片";
    f.tabIndex = -1;
    strip(false);
    const q = { enablejsapi: "1", origin: location.origin, playsinline: "1", controls: "0", rel: "0", fs: "0", disablekb: "1", iv_load_policy: "3", cc_load_policy: "0", start: String(Math.floor(o!.from)), ...(muted || quiet ? { mute: "1" } : {}) };
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id())}?${new URLSearchParams(q)}`;
    mine = true;
    box.append(f);
    greet();
  };
  const go = () => {
    wait();
    if (!heard) return;
    send(muted || quiet ? "mute" : "unMute");
    if (!muted && !quiet) send("setVolume", 100);
    send("playVideo");
    poke.fresh();
    if (state !== PLAYING) poke.in(500);
    clearTimeout(stuck);
    stuck = window.setTimeout(() => {
      if (!want || state === PLAYING || state === WAITING) return;
      if (muted || quiet) return calm(), out.held(false);
      muted = true;
      send("mute");
      send("playVideo");
      out.held(true);
    }, STUCK_MS);
  };
  const finish = () => {
    want = false;
    calm();
    show(false);
    send("pauseVideo");
    out.phase("ended");
  };
  const turn = (s: number) => {
    if (s === state) return; // 只看變化：按下播放以後，還會收到幾次「暫停中」的舊回報
    state = s;
    if (want) poke.in(pokeIn(s, moved));
    if (s === PLAYING) {
      if (bare) want = true; // 他在原本的畫面上自己按了播放
      if (!want) return send("pauseVideo");
      if (!moved) {
        moved = true;
        if (o!.rate !== 1) send("setPlaybackRate", o!.rate);
        for (const m of ["captions", "cc"]) send("unloadModule", m); // 它自己的字幕關掉，用我們的
      }
      show(true);
      out.phase("playing");
    } else if (s === WAITING && want) out.phase("waiting");
    else if (s === PAUSED && moved && want && !poke.mine()) {
      want = false; // 不是我們叫它停的（播完、按暫停時已經說過了，不可以再說一次「暫停」把「播完」蓋掉）
      calm();
      out.phase("paused");
    } else if (s === ENDED && moved) finish();
  };
  const hear = (e: MessageEvent) => {
    if (!f || !o || e.source !== f.contentWindow || typeof e.data !== "string") return;
    let m: { event?: string; info?: unknown };
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    const i = (m.info && typeof m.info === "object" ? m.info : {}) as Info;
    if (!heard) {
      heard = true;
      if (want) go();
      else out.phase("ready");
    }
    if (i.videoData?.video_id) mine = i.videoData.video_id === id();
    if (m.event === "onError") return broken(Number(m.info));
    if (!mine) return;
    if (i.videoData?.errorCode) return calm(), out.bad(GONE);
    if (i.videoData?.isLive && !live) {
      live = true;
      out.live();
    }
    if (i.duration) out.long(i.duration);
    if (i.duration && i.videoLoadedFraction) out.buffered(i.duration * i.videoLoadedFraction);
    if (live && moved && i.progressState?.isAtLiveHead === false && !jumped) {
      jumped = true; // 直播打開時停在很前面：跳到現在
      send("seekTo", i.progressState.seekableEnd ?? 1e9, true);
    }
    const s = m.event === "onStateChange" ? Number(m.info) : i.playerState;
    const real = trueRatio(i.videoContentRect, (s ?? state) === PLAYING);
    if (real && (!shape || Math.abs(real / shape - 1) > 0.005)) out.shape((shape = real)); // 要在露出來以前說，擺好了才看得到
    if (s !== undefined) turn(s);
    if (typeof i.currentTime !== "number" || !moved) return;
    if (i.currentTime !== at && want) {
      calm(); // 真的在走
      wait();
    }
    at = i.currentTime;
    if (o.end !== null && want && at >= o.end - 0.05) return finish();
    out.time(at);
  };
  const broken = (code: number) => {
    calm();
    // 5＝這台瀏覽器一時播不起來：當場重來一次就好。
    if (code === 5 && !retried) {
      retried = true;
      return build();
    }
    if (code === 101 || code === 150 || code === 153) out.bad(EMBED);
    else out.bad(GONE);
  };
  addEventListener("message", hear);

  return {
    load(next, play) {
      const same = o && f && id() === (next.source.type === "yt" ? next.source.id : "");
      o = next;
      want = play;
      moved = live = retried = jumped = false;
      shape = 0;
      calm();
      show(false);
      state = -1;
      at = next.from;
      if (play) wait();
      if (!f || !heard) return build();
      mine = !!same;
      if (!play) return void send("cueVideoById", { videoId: id(), startSeconds: next.from });
      send("loadVideoById", { videoId: id(), startSeconds: next.from });
      go();
    },
    play() {
      if (!o) return;
      want = true;
      muted = false;
      if (state === ENDED || (o.end !== null && at >= o.end - 0.3)) send("seekTo", (at = o.start), true);
      go();
    },
    pause() {
      want = false;
      clearTimeout(stuck);
      calm();
      send("pauseVideo");
      if (moved) out.phase("paused");
    },
    seek(sec) {
      at = sec;
      send("seekTo", sec, true);
      if (!want) return;
      wait();
      send("playVideo");
    },
    rate(x) {
      if (o) o = { ...o, rate: x };
      send("setPlaybackRate", x);
    },
    mute(on) {
      muted = on;
      send(on || quiet ? "mute" : "unMute");
    },
    quiet(on) {
      if (quiet === on) return;
      quiet = on;
      send(on || muted ? "mute" : "unMute");
    },
    stop() {
      want = false;
      o = null;
      clearTimeout(stuck);
      calm();
      send("stopVideo");
    },
    raw: strip,
    drop() {
      removeEventListener("message", hear);
      for (const t of [stuck, hello, lag]) clearTimeout(t);
      poke.fresh();
      f?.remove();
      f = null;
    },
  };
}
