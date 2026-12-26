/**
 * 影片播放器：自己主機的短片（MP4）和串流（HLS：Mux、乾淨世界）。
 *
 * - 串流一律先用 hls.js，不支援的（iPhone）才交給瀏覽器：新版安卓 Chrome 說自己會播，實際上剪好的一段會卡住（2026-12-22）。
 *   hls.js 用到才下載，網址由伺服器寫在網頁裡（window.__HG.hls）。
 * - 只有瀏覽器明說「不准」（NotAllowedError）才改靜音；被下一個動作打斷的失敗不算，不然會一直沒聲音（2026-12-22）。
 * - 已經靜音還不准＝iPhone 低耗電模式，馬上請使用者點一下，不空等。
 */
import { IOS } from "../env.ts";
import type { Reel } from "../../../../../packages/shared/src/stage.ts";
import { fitClip } from "../../view/text.ts";
import { VIDEO_ATTRS } from "../../view/reel.ts";
import type { Player, Report } from "./types.ts";

type HlsLike = { loadSource(u: string): void; attachMedia(v: HTMLVideoElement): void; destroy(): void; startLoad(at?: number): void; recoverMediaError(): void; on(e: string, f: (e: string, d: { fatal?: boolean; type?: string; response?: { code?: number } }) => void): void };
type HlsMaker = { new (o: object): HlsLike; isSupported(): boolean };
let hlsJs: Promise<HlsMaker | null> | null = null;
/** 下載串流播放程式（只下載一次）。 */
export function loadHls(): Promise<HlsMaker | null> {
  return (hlsJs ??= new Promise((done) => {
    const src = window.__HG?.hls;
    if (!src) return done(null);
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => done((window as { Hls?: HlsMaker }).Hls ?? null);
    s.onerror = () => ((hlsJs = null), done(null)); // 沒下載到：下次再試
    document.head.append(s);
  }));
}
const notAllowed = (e: unknown) => (e as { name?: string } | null)?.name === "NotAllowedError";

export function video(box: HTMLElement, out: Report): Player {
  let v = box.querySelector("video");
  if (!v) {
    box.innerHTML = `<video ${VIDEO_ATTRS}></video>`;
    v = box.querySelector("video")!;
  }
  const el = v;
  el.muted = true;
  let r: Reel | null = null;
  /** 影片時間裡的起點和終點；剪好的串流從 0 開始。 */
  let start = 0;
  let end = 1;
  let from = 0;
  let want = false;
  let loud = false;
  let moving = false;
  let readied = false;
  /** 還沒輪到它，先在後面靜音動起來。 */
  let rolling = false;
  let hls: HlsLike | null = null;
  let job = 0;
  let retry = 0;
  let blessed = !IOS;

  /** 真的動起來了：把封面拿掉、開始算時間。 */
  const started = () => {
    if (moving || !want) return;
    moving = true;
    out.go(p);
  };
  /** 連續兩格的時間不一樣＝在動了。timeupdate 每 0.25 秒才來一次，等它的話封面會多蓋住一下子。 */
  let looking = false;
  const eye = (last = -1) => {
    if (moving || !want || !el.requestVideoFrameCallback) return void (looking = false);
    looking = true;
    el.requestVideoFrameCallback((_at, f) => {
      if (last >= 0 && f.mediaTime !== last && !el.paused) started();
      eye(f.mediaTime);
    });
  };
  const go = () => {
    if (!want) return;
    if (!looking) eye();
    el.muted = !loud;
    el.volume = 1;
    el.play().catch((e: unknown) => {
      if (!want || !notAllowed(e)) return;
      if (el.muted) return out.denied(p);
      loud = false;
      el.muted = true;
      out.hushed(p);
      el.play().catch((e2: unknown) => want && notAllowed(e2) && out.denied(p));
    });
  };
  const begin = () => {
    if (!r) return;
    const len = r.end - r.start;
    const whole = r.source.type === "mp4" || (r.source.type === "hls" && r.source.whole);
    [start, end] = whole ? [r.start, r.end] : [0, len];
    // 說是剪好的，卻拿到整支影片：改用原本的起訖。
    if (!whole && el.duration > len + 30) [start, end] = [r.start, r.end];
    if (el.videoWidth && el.videoHeight) out.shape(p, el.videoWidth / el.videoHeight);
    // iPhone 自己播剪好的一段，時間可能從原本的秒數開始：照可以播的範圍移過去。
    const s0 = el.seekable.length ? el.seekable.start(0) : 0;
    if (!whole && s0 > 1 && start < s0) [start, end] = [s0, s0 + len];
    [start, end] = fitClip(start, end, el.duration);
    // 影片本身就是這一段、又要一直重播：交給瀏覽器最順。
    el.loop = out.forever() && start === 0 && Number.isFinite(el.duration) && el.duration <= end + 0.5;
    const to = start + from;
    if (Math.abs(el.currentTime - to) > 0.3) el.currentTime = to;
    from = 0;
    go();
  };
  const close = () => {
    hls?.destroy();
    hls = null;
  };
  const open = (src: string, stream: boolean) => {
    const me = ++job;
    close();
    if (!stream) {
      if (el.getAttribute("src") !== src) el.src = src;
      return;
    }
    void loadHls().then((Hls) => {
      if (me !== job) return;
      if (!Hls?.isSupported()) {
        if (el.getAttribute("src") !== src) el.src = src;
        return;
      }
      hls = new Hls({ startLevel: 0, capLevelToPlayerSize: true, maxBufferLength: 12, backBufferLength: 10, startPosition: r?.source.type === "hls" && r.source.whole ? r.start + from : from });
      hls.on("hlsError", (_e, d) => {
        if (!d.fatal || me !== job) return;
        if (d.response?.code && d.response.code >= 400 && d.response.code < 500) return out.dead(p, `串流 ${d.response.code}`);
        if (++retry > 2) return navigator.onLine && out.dead(p, `串流 ${d.type ?? ""}`);
        if (d.type === "mediaError") hls?.recoverMediaError();
        else hls?.startLoad();
      });
      hls.loadSource(src);
      hls.attachMedia(el);
    });
  };

  /** 播完一輪：外面換下一支了就停住（等滑出畫面再回到起點），不然從頭再播。 */
  const lap = () => {
    if (out.lap(p)) return void setTimeout(() => want || (el.currentTime = start), 450);
    el.currentTime = start;
    go();
  };

  el.addEventListener("loadedmetadata", begin);
  el.addEventListener("canplay", () => {
    if (!r) return;
    out.heard(p);
    if (want) {
      if (el.paused) go();
      return out.wait(p, false);
    }
    if (!readied) out.ready(p);
    readied = true;
  });
  el.addEventListener("waiting", () => want && out.wait(p, true));
  el.addEventListener("playing", () => {
    if (!want) return rolling ? undefined : el.pause();
    out.heard(p);
    out.wait(p, false);
  });
  let last = 0;
  el.addEventListener("timeupdate", () => {
    if (!r || !want) return;
    const t = el.currentTime;
    if (t >= end - 0.12 && !el.loop) return lap();
    // 瀏覽器自己重播的：時間變小就是又播完一輪。
    if (el.loop && moving && t < last - 2) out.lap(p);
    if (t !== last && !el.paused) started();
    last = t;
    if (moving) out.tick(p, Math.max(0, t - start));
  });
  el.addEventListener("ended", () => {
    if (want) lap();
  });
  // 有聲音時被系統停住（來電、別的 App 出聲、不准有聲）：先靜音接著播。
  el.addEventListener("pause", () => {
    if (!want || el.ended || el.seeking || !moving || document.hidden) return;
    setTimeout(() => want && el.paused && !document.hidden && go(), 250);
  });
  el.addEventListener("error", () => {
    if (!r || hls || !el.getAttribute("src")) return;
    // 網路斷了不算壞：等看門狗在網路回來後重來。
    if (navigator.onLine && el.error && (el.error.code === 4 || ++retry > 1)) out.dead(p, `影片錯誤 ${el.error.code}`);
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());

  const p: Player = {
    kind: "video",
    box,
    reel: null,
    load(next, play, sec = 0) {
      const same = r?.id === next.id;
      const first = !r;
      p.reel = r = next;
      want = play;
      if (same) return play ? p.play() : p.pause();
      out.bare(p);
      from = sec;
      moving = readied = rolling = false;
      retry = last = 0;
      const s = next.source;
      if (s.type === "yt") return;
      [start, end] = s.type === "hls" && !s.whole ? [0, next.end - next.start] : [next.start, next.end];
      if (first && el.getAttribute("src") === s.url) {
        // 伺服器先寫好的就是這一支，已經在抓了。
        if (el.readyState >= 1) begin();
        if (!el.paused && el.readyState >= 3) out.heard(p);
        return go();
      }
      el.loop = false;
      open(s.url, s.type === "hls");
      go();
    },
    play() {
      want = true;
      rolling = false;
      if (el.readyState < 3) out.wait(p, true);
      go();
    },
    park: () => p.pause(),
    awake: () => true,
    pause() {
      want = moving = rolling = false;
      el.pause();
    },
    roll(on) {
      if (want || rolling === on) return;
      rolling = on;
      if (!on) return el.pause();
      el.muted = true;
      el.play().catch(() => undefined);
    },
    beat() {}, // 自己主機的影片放再久都叫得動
    seek(sec) {
      el.currentTime = Math.min(end - 0.3, start + sec);
      go();
    },
    rate(x) {
      el.playbackRate = x;
    },
    sound(on) {
      loud = on;
      if (!want) return void (el.muted = true);
      el.muted = !on;
      el.volume = 1;
      if (el.paused && el.readyState >= 2) go(); // 開聲音時瀏覽器可能把影片停住
    },
    may: () => blessed,
    stuck: () => false,
    rich: () => false,
    proven: () => p.ready(),
    coming: () => false,
    bless() {
      blessed = true;
      // iPhone：在碰到的這一刻叫過一次「載入」或「播放」，這個播放器以後就可以有聲音。
      if (want) return go();
      if (!el.currentSrc) return el.load();
      el.muted = true;
      const at = el.currentTime;
      void el.play().then(() => {
        if (want || rolling) return;
        el.pause();
        el.currentTime = at;
      }, () => undefined);
    },
    nudge: () => go(),
    rebuild() {
      if (!r || r.source.type === "yt") return;
      from = Math.max(0, el.currentTime - start);
      if (from >= end - start - 1) from = 0;
      moving = false;
      out.bare(p);
      const src = r.source.url;
      close();
      el.removeAttribute("src");
      el.load();
      open(src, r.source.type === "hls");
      go();
    },
    ready: () => !!r && el.readyState >= 3,
    sec: () => Math.max(0, el.currentTime - start),
    drop() {
      out.bare(p);
      job++;
      close();
      p.reel = r = null;
      want = moving = rolling = false;
      el.pause();
      el.removeAttribute("src");
      el.load();
    },
  };
  return p;
}
