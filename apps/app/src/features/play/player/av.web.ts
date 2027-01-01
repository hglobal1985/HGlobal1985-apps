/**
 * 自己主機的影片和聲音、Mux 和乾淨世界的串流。
 * - Mux 的串流裡有一條「只有聲音」：主播放器只播那一條（時間、暫停、鎖定畫面都看它），畫面另外用一個靜音的影片。
 *   切到別的 App 時手機只會停掉畫面，聲音照樣繼續（docs/old-rules/media-transcribe.md）。
 * - 影片和聲音這兩個元件整個網站只建一次：按過一次以後就有「可以出聲音」的許可，換下一支不會被擋。
 */
import type { PlaySource } from "@shared/watch/course.ts";
import { HLS_OPTIONS, type HlsLike, loadHls, soundIn } from "./hls.web.ts";
import type { Engine, Report, Start } from "./types.ts";

const notAllowed = (e: unknown) => (e as { name?: string } | null)?.name === "NotAllowedError";
/** 畫面和聲音差超過這麼多才校正；太勤會一頓一頓。 */
const DRIFT = 0.35;
/** 往後至少要先有幾秒，不夠就再下載。 */
const NEAR_SEC = 10;
/** 蘋果的瀏覽器自己會播串流；新版安卓 Chrome 也說會，實際上剪好的一段會卡住，所以不算。 */
const NATIVE = /iPad|iPhone|iPod/.test(navigator.userAgent) || /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

export function av(box: HTMLElement, out: Report): Engine {
  const v = document.createElement("video");
  const a = document.createElement("audio");
  v.playsInline = true;
  v.setAttribute("webkit-playsinline", "");
  v.disablePictureInPicture = false;
  v.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none";
  for (const m of [v, a]) m.preload = "auto";
  box.append(v, a);

  let o: Start | null = null;
  /** 主播放器：分開播時是聲音，不然就是影片。 */
  let main: HTMLMediaElement = v;
  let split = false;
  let want = false;
  let moved = false;
  /** 影片原始秒數＝播放器的秒數＋shift。 */
  let shift = 0;
  let job = 0;
  /** 主播放器裡已經換成第幾次的了。還沒換好以前，上一支的動靜（播到幾秒、又開始播了）都不算這一支的。 */
  let set = 0;
  let retry = 0;
  let tubes: HlsLike[] = [];
  let blessed = false;

  const close = () => {
    tubes.forEach((h) => h.destroy());
    tubes = [];
  };
  const open = async (el: HTMLMediaElement, src: string, stream: boolean, at: number, me: number) => {
    const put = () => {
      if (el === main) set = me;
      el.src = src;
    };
    if (!stream || (NATIVE && el.canPlayType("application/vnd.apple.mpegurl"))) return put();
    const Hls = await loadHls();
    if (me !== job) return;
    if (!Hls?.isSupported()) return put();
    const h = new Hls({ ...HLS_OPTIONS, startPosition: at });
    h.on("hlsError", (_e, d) => {
      if (!d.fatal || me !== job) return;
      const code = d.response?.code ?? 0;
      if (++retry > 3 || (code >= 400 && code < 500)) return el === main && out.bad({ why: "net", text: "影片讀不到" });
      if (d.type === "mediaError") h.recoverMediaError();
      else h.startLoad();
    });
    if (el === main) set = me;
    h.loadSource(src);
    h.attachMedia(el);
    tubes.push(h);
  };
  /** 先看有沒有「只有聲音」的那一條；問不到就整份給影片播。 */
  const soundOf = async (s: PlaySource): Promise<string | null> => {
    if (s.type !== "hls" || !/(^|\.)mux\.com$/.test(new URL(s.url).hostname)) return null;
    return fetch(s.url).then(async (r) => (r.ok ? soundIn(await r.text(), s.url) : null), () => null);
  };
  const begin = async () => {
    const me = ++job;
    close();
    moved = false;
    const s = o!.source;
    if (s.type === "yt") return;
    shift = s.type === "hls" ? s.zero : 0;
    const at = Math.max(0, o!.from - shift);
    const sound = await soundOf(s);
    if (me !== job) return;
    a.preload = "auto";
    split = !!sound && !s.sound;
    main = sound || s.sound ? a : v;
    v.muted = split;
    a.muted = false; // 先接好的聲音檔（prime）是靜音的
    v.style.visibility = main === a && !split ? "hidden" : "";
    if (main === a && !split) v.removeAttribute("src");
    if (main === v) a.removeAttribute("src");
    void open(main, sound ?? s.url, s.type === "hls", at, me);
    if (split) void open(v, s.url, true, at, me);
  };
  /** 畫面跟著聲音走；看不到畫面的時候不用管它。 */
  const together = () => {
    if (!split || document.hidden) return;
    if (v.paused !== a.paused) void (a.paused ? v.pause() : v.play().catch(() => undefined));
    if (v.playbackRate !== a.playbackRate) v.playbackRate = a.playbackRate;
    if (v.readyState > 1 && !v.seeking && Math.abs(v.currentTime - a.currentTime) >= DRIFT) v.currentTime = a.currentTime + (a.paused ? 0 : 0.05);
  };
  const go = () => {
    if (!o) return;
    main.playbackRate = o.rate;
    main.play().then(
      () => split && void v.play().catch(() => undefined),
      (e: unknown) => {
        if (!want || !notAllowed(e)) return;
        if (main.muted) return out.held(false);
        main.muted = true;
        main.play().then(() => out.held(true), () => out.held(false));
      },
    );
  };
  /** 檔頭讀到了：跳到該開始的那一秒，報告有多長。 */
  const begun = (el: HTMLMediaElement) => {
    // iPhone 自己播剪好的一段，時間可能從原本的秒數開始：照可以播的範圍算差多少。
    const first = el.seekable.length ? el.seekable.start(0) : 0;
    if (shift > 1 && first > 1) shift -= first;
    const to = Math.max(0, o!.from - shift);
    if (Math.abs(el.currentTime - to) > 0.3) el.currentTime = to;
    el.playbackRate = o!.rate;
    if (Number.isFinite(el.duration)) out.long(el.duration + shift);
    else out.live();
  };
  /** 已經接好的聲音檔（prime）：不用重新下載，跳到那一秒直接播。 */
  const again = () => {
    set = ++job;
    close();
    split = moved = false;
    shift = 0;
    main = a;
    a.muted = false;
    v.style.visibility = "hidden";
    v.removeAttribute("src");
    if (a.readyState > 0) begun(a);
    if (want) go();
  };
  /** 第一次按的那一刻，兩個元件都先叫它播一下：之後換影片、縮小改播聲音才不會被手機擋。不是手指按的（自動接下一筆）不算，下次再試。 */
  const wake = () => {
    if (blessed || navigator.userActivation?.isActive === false) return;
    blessed = true;
    for (const m of [v, a]) {
      if (!m.paused) continue;
      void m.play().catch(() => undefined);
      m.pause(); // 不停下來的話，下次只是「先準備好」也會自己播起來
    }
  };
  const finish = () => {
    want = false;
    main.pause();
    v.pause();
    out.phase("ended");
  };

  for (const el of [v, a] as HTMLMediaElement[]) {
    const on = (name: string, fn: () => void) => el.addEventListener(name, () => el === main && o && set === job && fn());
    on("loadedmetadata", () => {
      begun(el);
      if (want && el.paused) go(); // iPhone 沒叫它播就只讀檔頭，等不到下面的 canplay
    });
    on("canplay", () => {
      retry = 0;
      if (want && el.paused) go();
      else if (!want && !moved) out.phase("ready");
    });
    on("playing", () => {
      if (el.paused) return; // 只是叫它播一下就停（wake）
      moved = true;
      out.phase("playing");
      if (split) void v.play().catch(() => undefined);
    });
    on("waiting", () => want && out.phase("waiting"));
    on("pause", () => {
      if (!moved || el.ended || !want || !el.paused) return;
      want = false; // 手機自己停的（來電、別的 App 播放）
      out.phase("paused");
    });
    on("ended", () => moved && finish());
    on("timeupdate", () => {
      const at = el.currentTime + shift;
      if (moved && want && o!.end !== null && at >= o!.end - 0.05) return finish();
      if (moved) out.time(at);
    });
    on("progress", () => el.buffered.length && out.buffered(el.buffered.end(el.buffered.length - 1) + shift));
    on("error", () => el.error && el.getAttribute("src") && out.bad(el.error.code === 4 ? { why: "gone", text: "這個檔案播不出來" } : { why: "net", text: "影片讀不到" }));
  }
  v.addEventListener("resize", () => v.videoWidth && out.shape(v.videoWidth / v.videoHeight));
  v.addEventListener("loadedmetadata", () => v.videoWidth && out.shape(v.videoWidth / v.videoHeight));
  // 聲音每走一小段（一秒大約四次）、停下、換速度，畫面都對一次。
  for (const e of ["timeupdate", "play", "pause", "ratechange"]) a.addEventListener(e, together);
  document.addEventListener("visibilitychange", () => !document.hidden && together());

  return {
    load(next, play) {
      o = next;
      want = play;
      const s = next.source;
      if (s.type === "file" && s.sound && !a.error && a.getAttribute("src") === s.url) return again();
      // 只拿許可，不叫它播：網址還在問的時候，裡面裝的還是上一支。
      if (play) wake();
      void begin();
    },
    play() {
      if (!o) return;
      want = true;
      wake();
      if (set !== job) return; // 還在換，換好就會自己開始
      main.muted = false;
      const at = main.currentTime + shift;
      if (main.ended || (moved && o.end !== null && at >= o.end - 0.3)) main.currentTime = Math.max(0, o.start - shift);
      go();
    },
    pause() {
      want = false;
      main.pause();
      if (split) v.pause();
      if (moved) out.phase("paused");
    },
    seek(sec) {
      main.currentTime = Math.max(0, sec - shift);
      if (split) v.currentTime = main.currentTime;
      out.time(sec);
    },
    rate(x) {
      if (o) o = { ...o, rate: x };
      main.playbackRate = x;
      if (split) v.playbackRate = x;
    },
    mute(on) {
      main.muted = on;
    },
    wake,
    prime(url) {
      if (a.getAttribute("src") === url) return;
      o = null;
      a.preload = "metadata";
      a.muted = true;
      a.src = url;
      // 馬上就真的用到它了（load 放了 o）就不要停。
      a.play().then(() => o ?? a.pause(), () => undefined);
    },
    near(sec) {
      if (want || !a.paused || a.seeking || a.readyState < 1 || a.error) return;
      const b = a.buffered;
      for (let i = 0; i < b.length; i++) if (b.start(i) <= sec && b.end(i) >= Math.min(sec + NEAR_SEC, a.duration - 1)) return;
      a.preload = "auto";
      a.currentTime = sec;
    },
    stop() {
      want = false;
      o = null;
      job++;
      close();
      for (const m of [v, a]) {
        m.pause();
        m.removeAttribute("src");
        m.load();
      }
    },
  };
}
