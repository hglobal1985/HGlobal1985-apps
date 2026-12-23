import { createElement, useEffect, useLayoutEffect, useRef, useState } from "react";
import { STAGE_VIDEO_FIT } from "@/ui/stage-frame";
import { autoplayDenied } from "./reel-autoplay";
import type { ReelVideoProps } from "./reel-video-props";

/**
 * 首頁短影音的播放器（網頁版，杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：
 * 只播 start～end 這一段（預設 50 秒，杜杜龍 2026-12-22 從 60 改 50），播完自動從頭再播、無限重播，不會自己換下一支（要手動往上滑）。
 * 影片維持原始比例、置中（STAGE_VIDEO_FIT，和課程播放器同一個值）。靜音由外面控制（點畫面中間＝切換靜音，不是暫停）。
 * - YouTube：內嵌播放器＋官方的 postMessage 指令（播完→跳回起點；切換聲音不重新載入）。
 * - Mux：hls.js（Safari 用原生 HLS）播放授權網址，時間到就跳回起點。
 * 不回報學習進度（試看片段不算「學習中」）。
 * 秒開（杜杜龍 2026-12-22：以前滑到下一支要等約 3 秒）：畫面上這支的下一、下兩支先「預熱」——
 *   YouTube 先建好播放器、靜音自動播一下就暫停在起點（影片已經緩衝）；Mux 先載入播放清單、緩衝到起點不播。
 *   滑到它（active）時只要按播放，幾乎立刻開始。還沒真的開始播之前播放器是透明的，看得到下面的封面＋瓢蟲動畫，不會黑畫面。
 * 聲音（杜杜龍 2026-12-22）：iPhone 不准「內嵌的 YouTube」有聲自動播放，就算使用者已經點過我們的畫面也一樣。
 *   以前滑到下一支是「先開聲音再播」，iPhone 直接不播、也不回報，畫面就永遠停在瓢蟲。所以 iPhone 一律先靜音播、動了才開聲音。
 *   開了聲音被停住：先帶著聲音再播一次（2026-12-23：以前停一次就當成不准，之後整串都變靜音），又被停住才這一支改靜音；
 *   連續 BLOCK_MAX 支都不准，之後就不再試（免得每支都頓一下），只有使用者點過、已經取得同意的播放器照樣開聲音（見 bless）。
 * 卡住自動救（杜杜龍 2026-12-23 iPhone 錄影：瓢蟲一直轉。以前要等 9 秒才重試、重試兩次才說話，最久 27 秒）——外層 ReelVideo 的看門狗：
 *   有回應但停著：1.5 秒、3 秒各再叫它播一次 → 4 秒重建播放器 → 又 4 秒還不動就顯示「點一下播放」。
 *   正在下載（網路慢）不算卡住，給它 BUFFER_MS；iPhone 低耗電模式不准自動播放（reel-autoplay.ts）馬上顯示「點一下播放」，不空等。
 */
const IOS = typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
/** 有回應但沒動：隔多久再叫它播一次（最多兩次）、多久重建。 */
const NUDGE_MS = 1500;
const START_MS = 4000;
/** 播放器本身還在下載／影片正在緩衝，給多久。 */
const LOAD_MS = 8000;
const BUFFER_MS = 7000;
/** 播到一半很久沒有前進（慢的手機上 YouTube 一兩秒才回報一次，不可以太短）。 */
const PLAY_MS = 9000;
/** 從別的頁面回來：播放器完全沒回應多久就重建；還沒動多久疊瓢蟲。 */
const DEAD_MS = 2000;
const SLOW_MS = 1200;
/** 播到一半停下來等資料多久疊瓢蟲。 */
const WAIT_MS = 800;
const REBUILD_MAX = 1;
/** 重建之後再等的時間短一點，不讓人等太久才看到「點一下播放」。 */
const AGAIN_MS = 1000;
/** 連續幾支開聲音都被系統停住，就不再自己試。 */
const BLOCK_MAX = 2;
let blocks = 0;
/** 先把 Mux 播放程式抓下來（瀏覽器會記住，真的要播時不用再等）。 */
export function warmMux(): void {
  void import("hls.js").catch(() => undefined);
}

type Props = ReelVideoProps & {
  /** 播放器有回應（還活著）。 */
  onHeard?: () => void;
  /** 播放器程式下載好了。 */
  onLoaded?: () => void;
  /** 播放器在等資料（true）／又開始播了（false）。 */
  onWaiting?: (on: boolean) => void;
  /** 瀏覽器連靜音自動播放都不准。 */
  onDenied?: () => void;
  /** 每 +1 就再叫它播一次。 */
  nudge?: number;
};

function reportStuck(p: Props, why: string) {
  try {
    const what = p.kind === "youtube" ? `YouTube ${p.videoId}` : "Mux";
    const body = JSON.stringify({ kind: "reel_stuck", message: `短影音${why}：${what}＠${p.start}`, page: location.pathname, platform: "web", ua: navigator.userAgent.slice(0, 200), extra: `${p.muted ? "靜音" : "有聲"}｜${window.matchMedia?.("(display-mode: standalone)").matches ? "主畫面 App" : "瀏覽器"}｜${navigator.onLine ? "有網路" : "沒網路"}` });
    navigator.sendBeacon?.("/api/v2/client-errors", new Blob([body], { type: "application/json" }));
  } catch {
    /* 回報不了就算了 */
  }
}

/**
 * 播放器＋看門狗：畫面上這支沒有自己動起來就幫它（順序見最上方）。
 * 從別的頁面回來（杜杜龍 2026-12-23：回來要快）：播放器本來就播過、只是被暫停，直接接著播；
 * 完全沒回應（瀏覽器把它收走了）DEAD_MS 就重建。重建一律從剛才那一秒接著播。
 * 播到一半播放器自己說在等資料（onWaiting）超過 WAIT_MS、或剛回來超過 SLOW_MS 還沒動，就通知外面疊瓢蟲（onSlow）；重建時也通知（onRebuild，外面放回封面＋瓢蟲）。
 * 不可以只看「秒數多久沒更新」：慢的手機上 YouTube 一兩秒才回報一次，影片明明在播卻會閃出瓢蟲（2026-12-23 實測）。
 */
export function ReelVideo(p: Props) {
  const [build, setBuild] = useState(0);
  const [nudge, setNudge] = useState(0);
  const last = useRef({ abs: -1, at: 0, tries: 0, nudged: 0, moved: false, back: false, again: false, loaded: false, heard: false, slow: false, wait: 0, asked: false, off: false, denied: false, sec: 0 });
  const from = useRef(p.from ?? 0);
  const inner = useRef<(() => void) | null>(null);
  const cur = useRef(p);
  cur.current = p;
  const watching = p.active && !p.paused;
  const slow = (on: boolean) => {
    if (last.current.slow === on) return;
    last.current.slow = on;
    cur.current.onSlow?.(on);
  };
  const ask = (why: string) => {
    const l = last.current;
    if (l.asked) return;
    l.asked = true;
    slow(false);
    cur.current.onStuck?.(!l.heard || l.wait ? "again" : cur.current.kind === "youtube" ? "through" : "tap");
    reportStuck(cur.current, why);
  };
  const unask = () => {
    if (last.current.asked) cur.current.onStuck?.(false);
    last.current.asked = false;
  };
  const rebuild = () => {
    const l = last.current;
    from.current = l.sec;
    Object.assign(l, { abs: -1, at: Date.now(), nudged: 0, moved: false, back: false, loaded: false, heard: false, wait: 0 });
    slow(false);
    cur.current.onRebuild?.();
    setBuild((n) => n + 1);
  };
  useEffect(() => {
    if (!p.active) (Object.assign(last.current, { sec: 0, asked: false }), (from.current = 0)); // 滑走了：下次從頭播
  }, [p.active]);
  // 要比播放器自己的 effect 早（它一開始就會回報「在下載」，不可以被這裡清掉），所以用 layout effect。
  useLayoutEffect(() => {
    const l = last.current;
    if (watching) Object.assign(l, { abs: -1, at: Date.now(), tries: 0, nudged: 0, back: l.moved || l.again, again: true, heard: false, wait: 0, off: false, denied: false });
  }, [watching]);
  useEffect(() => {
    if (!watching) return;
    const l = last.current;
    let gone = false;
    if (IOS) void autoplayDenied().then((no) => !gone && (l.denied = no));
    const t = setInterval(() => {
      if (document.hidden) return void (l.at = Date.now()); // 切到背景：不算卡住
      if (!navigator.onLine) return void ((l.off = true), (l.at = Date.now()));
      if (l.off) {
        // 網路回來了：沒在播的直接重來，不用等。
        l.off = false;
        if (!l.moved || l.wait || l.asked) return void (unask(), (l.tries = 0), rebuild());
      }
      const idle = Date.now() - l.at;
      if (l.moved && ((l.back && idle > SLOW_MS) || (l.wait && Date.now() - l.wait > WAIT_MS))) slow(true);
      if (l.asked) return;
      const rolling = l.moved && !l.back;
      if (l.heard && !l.wait && !rolling) {
        if (l.denied && idle > 600) return ask("被低耗電模式擋下自動播放");
        if (l.nudged < 2 && idle > NUDGE_MS * (l.nudged + 1)) (l.nudged++, setNudge((n) => n + 1));
      }
      const limit = rolling ? PLAY_MS : l.heard ? (l.wait ? BUFFER_MS : START_MS) : l.back && l.loaded ? DEAD_MS : l.loaded ? START_MS : LOAD_MS;
      if (idle < limit - (l.tries && !rolling ? AGAIN_MS : 0)) return;
      if (l.tries >= REBUILD_MAX) return ask(`重建 ${REBUILD_MAX} 次仍播不出來`);
      l.tries++;
      rebuild();
    }, 300);
    return () => {
      gone = true;
      clearInterval(t);
      slow(false);
    };
  }, [watching]); // eslint-disable-line react-hooks/exhaustive-deps
  // 使用者點了「點一下播放」：有回應的直接叫它播（一定要在點擊當下），沒回應的整個重來。
  if (p.tap)
    p.tap.current = () => {
      const l = last.current;
      const alive = l.heard && !l.wait;
      unask();
      Object.assign(l, { at: Date.now(), tries: 0, nudged: 0, denied: false });
      if (alive) inner.current?.();
      else rebuild();
    };
  const onProgress = (sec: number, len: number, abs: number) => {
    const l = last.current;
    if (l.abs < 0) {
      l.abs = abs; // 第一次回報只是「現在停在哪」，還不算前進
      if (!l.back) l.at = Date.now();
    } else if (Math.abs(abs - l.abs) > 0.05) {
      unask();
      Object.assign(l, { abs, at: Date.now(), tries: 0, nudged: 0, moved: true, back: false, wait: 0, sec });
      slow(false);
    }
    p.onProgress?.(sec, len, abs);
  };
  const onWaiting = (on: boolean) => {
    const l = last.current;
    if (on && !l.wait) (unask(), (l.at = l.moved ? l.at : Date.now())); // 開始下載了＝有在動，「點一下播放」先收起來
    l.wait = on ? l.wait || Date.now() : 0;
    if (!on && !l.back) slow(false);
  };
  const onDenied = () => {
    last.current.wait = 0;
    ask("瀏覽器擋下自動播放");
  };
  return <Player key={build} {...p} from={from.current} nudge={nudge} tap={inner} onProgress={onProgress} onWaiting={onWaiting} onDenied={onDenied} onLoaded={() => (last.current.loaded = true)} onHeard={() => (last.current.heard = last.current.loaded = true)} />;
}

function Player(p: Props) {
  return p.kind === "youtube" && p.videoId ? <YouTubeClip {...p} videoId={p.videoId} /> : p.kind === "mux" && p.src ? <MuxClip {...p} src={p.src} /> : null;
}

/**
 * iPhone：只有「使用者點擊的當下」叫播放器開聲音才算數。使用者每點一下畫面，就讓已經準備好的前後幾支也同時開一下聲音再關掉（它們停著，不會出聲），
 * 滑過去時就能直接有聲（杜杜龍 2026-12-23「開過聲音就記住」）。
 */
const clips = new Set<() => void>();
let listening = false;
function onTouch() {
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  if (ua && !ua.isActive) return;
  clips.forEach((f) => f());
}
function bless(f: () => void) {
  if (!IOS) return () => undefined;
  if (!listening) for (const e of ["touchend", "click"] as const) window.addEventListener(e, onTouch, { capture: true, passive: true });
  listening = true;
  clips.add(f);
  return () => void clips.delete(f);
}

/** 影片太短（起點超過片長）時把這一段往前挪，長度不變。 */
function fitClip(start: number, end: number, duration: number): [number, number] {
  if (!duration || !Number.isFinite(duration) || end <= duration) return [start, end];
  const len = end - start;
  const e = Math.max(1, Math.floor(duration));
  return [Math.max(0, e - len), e];
}

/** 播放器一律看得見（YouTube 被藏起來就不自動播）；還沒開始播之前由外面的封面蓋住。 */
const frameStyle = (pad = 0, touch = false) => ({
  position: "absolute",
  left: 0,
  top: -pad,
  width: "100%",
  height: pad ? `calc(100% + ${pad * 2}px)` : "100%",
  border: 0,
  pointerEvents: touch ? "auto" : "none",
  backgroundColor: "transparent",
});

function YouTubeClip({ videoId, start, end, from, muted, active, onProgress, onPlaying, onSoundBlocked, onHeard, onLoaded, onWaiting, cropPad, seek, onEnded, paused, nudge, tap, through }: Props & { videoId: string }) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const range = useRef<[number, number]>([start, end]);
  const mutedRef = useRef(muted);
  const activeRef = useRef(active);
  const pausedRef = useRef(!!paused);
  const cbs = useRef({ onProgress, onPlaying, onSoundBlocked, onHeard, onWaiting, onEnded });
  cbs.current = { onProgress, onPlaying, onSoundBlocked, onHeard, onWaiting, onEnded };
  const send = (func: string, args: unknown[] = []) =>
    ref.current?.contentWindow?.postMessage(
      JSON.stringify({
        event: "command",
        func,
        args,
        id: 1,
        channel: "widget",
      }),
      "*",
    );
  /** 播放（離開短影音時一律不播）。 */
  const play = () => !pausedRef.current && send("playVideo");
  /** 上一次真的打開聲音的時間（0＝目前靜音）：iPhone 不准時會在這之後馬上停住，用來分辨。 */
  const soundAt = useRef(0);
  /** 影片已經在動了（iPhone 要動了才能開聲音）。 */
  const moving = useRef(false);
  /** 這支開了聲音之後被系統停住幾次；使用者點過、可以開聲音了；有聲播滿 3 秒。 */
  const cut = useRef({ n: 0, at: 0 });
  const blessed = useRef(false);
  const soundOk = useRef(false);
  /** 系統不准有聲：這一支改靜音播。 */
  const hush = () => {
    mutedRef.current = true;
    soundAt.current = 0;
    cbs.current.onSoundBlocked?.();
    send("mute");
  };
  const applyMute = () => {
    if (mutedRef.current || !activeRef.current || (IOS && !moving.current)) {
      soundAt.current = 0;
      send("mute");
      return;
    }
    if (IOS && blocks >= BLOCK_MAX && !blessed.current) return hush();
    if (!soundAt.current) soundAt.current = Date.now();
    send("unMute");
    send("setVolume", [100]);
  };
  useEffect(() => {
    mutedRef.current = muted;
    cut.current.n = 0;
    applyMute();
  }, [muted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () =>
      bless(() => {
        blessed.current = true;
        if (!activeRef.current) (send("unMute"), send("mute"));
      }),
    [],
  );
  // 有回應卻停著：再叫它播一次；第二次先關聲音（有聲最容易被擋）。
  useEffect(() => {
    if (!nudge || !activeRef.current) return;
    if (IOS || nudge % 2 === 0) send("mute");
    play();
  }, [nudge]); // eslint-disable-line react-hooks/exhaustive-deps
  if (tap)
    tap.current = () => {
      blessed.current = true;
      play();
    };
  useEffect(() => {
    if (!seek) return;
    const [s, e] = range.current;
    send("seekTo", [Math.min(e - 0.5, s + Math.max(0, seek.t)), true]);
    if (activeRef.current) play();
  }, [seek?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    pausedRef.current = !!paused;
    if (paused) (send("pauseVideo"), (moving.current = false));
    else if (activeRef.current) (applyMute(), play());
  }, [paused]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    activeRef.current = active;
    moving.current = false; // 剛滑到（或剛滑走）：iPhone 先靜音播，動了才開聲音
    if (active) {
      applyMute();
      play();
    } else {
      send("pauseVideo");
      send("seekTo", [range.current[0], true]);
      send("mute");
    }
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let durFixed = false;
    let lastSeek = 0;
    const restart = () => {
      const now = Date.now();
      if (now - lastSeek < 800) return;
      lastSeek = now;
      send("seekTo", [range.current[0], true]);
      if (activeRef.current) play();
    };
    let state: number | undefined;
    let lastEnd = 0;
    const end = () => {
      const now = Date.now();
      if (now - lastEnd > 1500 && activeRef.current) cbs.current.onEnded?.();
      lastEnd = now;
      restart();
    };
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== "string") return;
      let m: { event?: string; info?: unknown };
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      cbs.current.onHeard?.();
      const info = (m.info ?? {}) as {
        currentTime?: number;
        playerState?: number;
        duration?: number;
      };
      const now = m.event === "onStateChange" ? (m.info as number) : info.playerState;
      const changed = now !== undefined && now !== state;
      if (now !== undefined) state = now;
      // 播放器準備好：不管是不是畫面上這支都先靜音播（預熱的那支一開始動就會停在起點）；自動播放參數有時不會自己開始。
      if (m.event === "onReady" || m.event === "initialDelivery") {
        applyMute();
        play();
      }
      if (!durFixed && info.duration) {
        durFixed = true;
        const [s, en] = fitClip(range.current[0], range.current[1], info.duration);
        if (s !== range.current[0]) {
          range.current = [s, en];
          restart();
        }
      }
      if (activeRef.current && now !== undefined) cbs.current.onWaiting?.(now === 3);
      if (now === 1) {
        if (!activeRef.current || pausedRef.current) {
          // 預熱：已經緩衝好、開始動了，就停在起點等著（滑到它時立刻播）。
          send("pauseVideo");
          send("seekTo", [range.current[0], true]);
          return;
        }
        moving.current = true;
        applyMute();
        if (soundAt.current && !soundOk.current && Date.now() - soundAt.current > 3000) {
          soundOk.current = true;
          if (!blessed.current) blocks = 0; // 沒點過也能有聲＝系統准的，之後照常試
        }
        cbs.current.onPlaying?.();
      }
      // 畫面上這支卻停住了（我們從不暫停畫面上那支）＝瀏覽器擋下有聲播放：改靜音繼續播，外面顯示「點一下開聲音」。
      // 不讓 YouTube 停在暫停畫面（中間會露出 YouTube 自己的暫停圖示）。
      if (now === 2 && activeRef.current && !pausedRef.current) {
        // 只有使用者還沒點過畫面（瀏覽器才會擋有聲播放）才改靜音；點過了就只是繼續播，不動聲音。
        const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
        // iPhone 例外：點過我們的畫面也不算點過 YouTube；剛開聲音 3 秒內就被停住＝可能不准。
        // 同一次停住 YouTube 會回報好幾則，要隔 0.4 秒又停住才算第二次。
        const c = cut.current;
        if (IOS && soundAt.current > 0 && Date.now() - soundAt.current < 3000 && (changed || Date.now() - c.at > 400)) Object.assign(c, { n: c.n + 1, at: Date.now() });
        if (!mutedRef.current && ((ua && !ua.hasBeenActive) || c.n >= 2)) {
          if (c.n >= 2) blocks++;
          blessed.current = false;
          hush();
        }
        play();
      }
      if (now === 0) end(); // 播完這一段：通知外面（自動滑下一支），同時從頭再播（外面沒滑走時）
      // 只有真的在播才算進度：開始前 YouTube 會先回報 0 秒、再跳到起點，不是影片在動。
      if (typeof info.currentTime === "number" && activeRef.current && (state === undefined || state === 1 || state === 0)) {
        const [s, en] = range.current;
        if (info.currentTime >= en - 0.2) end();
        cbs.current.onProgress?.(Math.min(en - s, Math.max(0, info.currentTime - s)), Math.max(1, en - s), info.currentTime);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [begin] = useState(() => start + Math.floor(from ?? 0)); // 只看第一次：改網址播放器會整個重來
  const origin = typeof location !== "undefined" ? `&origin=${encodeURIComponent(location.origin)}` : "";
  return createElement("iframe", {
    ref,
    // 一律靜音自動播放（瀏覽器才允許自動播）；畫面上這支開始播後再依使用者設定打開聲音。
    src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?enablejsapi=1&autoplay=1&mute=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0&start=${begin}&end=${end}${origin}`,
    title: "短影音",
    allow: "autoplay; encrypted-media; picture-in-picture",
    referrerPolicy: "strict-origin-when-cross-origin",
    // 開始收 YouTube 播放器的狀態訊息（官方 iframe API 的 listening）。
    onLoad: () => {
      onLoaded?.();
      ref.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
    },
    // 不接收點擊：點畫面＝切換靜音（由外面的透明層處理），不是 YouTube 的暫停。只有「點一下播放」時才讓點擊穿過來（through）。
    style: frameStyle(cropPad, through),
  });
}

function MuxClip({ src, start, end, from, clipped, muted, active, onProgress, onPlaying, onSoundBlocked, onAspect, onHeard, onWaiting, onDenied, seek, onEnded, paused, nudge, tap }: Props & { src: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const activeRef = useRef(active);
  /** 目前要不要靜音（一律讀這個，不讀閉包裡舊的值：以前載入完成時用到第一次的「靜音」，之後就一直沒聲音）。 */
  const pausedRef = useRef(!!paused);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const range = useRef<[number, number]>(clipped ? [0, end - start] : [start, end]);
  /** 影片時間＋這個數＝原始影片的秒數（剪好的一段從 0 開始）。 */
  const shift = useRef(clipped ? start : 0);
  const cbs = useRef({ onProgress, onPlaying, onSoundBlocked, onAspect, onWaiting, onEnded, onHeard, onDenied });
  cbs.current = { onProgress, onPlaying, onSoundBlocked, onAspect, onWaiting, onEnded, onHeard, onDenied };
  const play = (v: HTMLVideoElement) => {
    if (pausedRef.current) return;
    v.muted = mutedRef.current;
    v.volume = 1;
    // 只有瀏覽器明確擋下「有聲自動播放」（NotAllowedError）才改靜音播放＋顯示「點一下開聲音」。
    // 其他失敗（例如被下一個播放／暫停打斷的 AbortError）不可當成被擋——杜杜龍 2026-12-22 回報：Mux 一直被改回靜音、按了也沒聲音，就是這個原因。
    // 已經是靜音還被擋＝iPhone 低耗電模式：馬上請使用者點一下（杜杜龍 2026-12-23；以前這裡沒有處理，就一直轉瓢蟲）。
    const no = (e: unknown) => activeRef.current && (e as { name?: string })?.name === "NotAllowedError";
    void v.play().catch((e: unknown) => {
      if (!no(e)) return;
      if (v.muted) return cbs.current.onDenied?.();
      cbs.current.onSoundBlocked?.();
      v.muted = true;
      return v.play().catch((e2: unknown) => void (no(e2) && cbs.current.onDenied?.()));
    });
  };
  if (tap) tap.current = () => ref.current && play(ref.current);
  useEffect(() => {
    if (nudge && ref.current && activeRef.current) play(ref.current);
  }, [nudge]); // eslint-disable-line react-hooks/exhaustive-deps
  // 影片就在這個網頁裡，一定還活著；還沒準備好＝在下載。
  const report = (v: HTMLVideoElement) => {
    if (!activeRef.current || pausedRef.current) return;
    cbs.current.onHeard?.();
    if (v.readyState < 3) cbs.current.onWaiting?.(true);
  };
  useEffect(() => {
    const v = ref.current;
    if (!v || !activeRef.current) return;
    v.muted = muted;
    v.volume = 1;
    // 開聲音時瀏覽器可能把影片暫停：確定繼續播。
    if (v.paused && v.readyState >= 2) play(v);
  }, [muted]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const v = ref.current;
    if (!seek || !v || v.readyState < 1) return;
    const [s, e] = range.current;
    v.currentTime = Math.min(e - 0.3, s + Math.max(0, seek.t));
    if (activeRef.current) play(v);
  }, [seek?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    pausedRef.current = !!paused;
    const v = ref.current;
    if (!v) return;
    if (paused) v.pause();
    else if (activeRef.current) (report(v), play(v));
  }, [paused]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    activeRef.current = active;
    const v = ref.current;
    if (!v) return;
    if (active) (report(v), play(v));
    else {
      v.pause();
      v.muted = true;
      if (v.readyState >= 1) v.currentTime = range.current[0];
    }
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let hls: { destroy: () => void } | null = null;
    let gone = false;
    let resume = from && from < end - start - 1 ? from : 0;
    const begin = () => {
      // 剪好的一段卻拿到整支影片（Mux 沒有剪）：改用原本的起訖秒數。
      if (clipped && v.duration > end - start + 30) ((range.current = [start, end]), (shift.current = 0));
      if (v.videoWidth && v.videoHeight) cbs.current.onAspect?.(v.videoWidth / v.videoHeight);
      // 瀏覽器自己播剪好的一段時，影片時間可能從原始秒數開始（不是 0）：照可播放範圍的起點移過去。
      const s0 = v.seekable.length ? v.seekable.start(0) : 0;
      if (clipped && s0 > 1 && range.current[0] < s0) ((range.current = [s0, s0 + (range.current[1] - range.current[0])]), (shift.current -= s0));
      range.current = fitClip(range.current[0], range.current[1], v.duration);
      v.currentTime = range.current[0] + resume;
      resume = 0;
      if (activeRef.current) play(v);
    };
    const tick = () => {
      const [s, e] = range.current;
      if (v.currentTime >= e - 0.15) {
        v.currentTime = s; // 播完這一段：通知外面（自動滑下一支），同時從頭再播（外面沒滑走時）
        if (activeRef.current) cbs.current.onEnded?.();
        if (activeRef.current) play(v);
      }
      if (activeRef.current) cbs.current.onProgress?.(Math.min(e - s, Math.max(0, v.currentTime - s)), Math.max(1, e - s), v.currentTime + shift.current);
    };
    const ended = () => {
      if (activeRef.current) cbs.current.onEnded?.();
      v.currentTime = range.current[0];
      if (activeRef.current) play(v);
    };
    const playing = () => {
      if (!activeRef.current) return;
      cbs.current.onWaiting?.(false);
      cbs.current.onPlaying?.();
    };
    const waiting = () => activeRef.current && cbs.current.onWaiting?.(true);
    const canplay = () => activeRef.current && v.paused && cbs.current.onWaiting?.(false); // 下載好了卻停著＝不是網路慢
    v.addEventListener("loadedmetadata", begin);
    v.addEventListener("timeupdate", tick);
    v.addEventListener("ended", ended);
    v.addEventListener("playing", playing);
    v.addEventListener("waiting", waiting);
    v.addEventListener("canplay", canplay);
    // 一律先用 hls.js，只有不支援的瀏覽器（iPhone Safari）才交給瀏覽器自己播（和課程播放器同一個順序）。
    // 以前先問瀏覽器：新版安卓 Chrome 也說「能播」，結果自己播 Mux 剪好的一段會卡住不動（杜杜龍 2026-12-22 回報）。
    // 一般影片檔（不是串流；目前只有影片來源測試的 Google 雲端硬碟）直接交給瀏覽器播。
    if (!src.includes(".m3u8")) v.src = src;
    else void import("hls.js").then(({ default: Hls }) => {
        if (gone) return;
        if (!Hls.isSupported()) return void (v.src = src);
        const h = new Hls({
          startPosition: range.current[0] + resume,
          startLevel: 0,
          capLevelToPlayerSize: true,
          maxBufferLength: 12,
          backBufferLength: 10,
        });
        h.loadSource(src);
        h.attachMedia(v);
        hls = h;
      });
    return () => {
      gone = true;
      v.removeEventListener("loadedmetadata", begin);
      v.removeEventListener("timeupdate", tick);
      v.removeEventListener("ended", ended);
      v.removeEventListener("playing", playing);
      v.removeEventListener("waiting", waiting);
      v.removeEventListener("canplay", canplay);
      hls?.destroy();
      v.removeAttribute("src");
      v.load();
    };
  }, [src, start, end, clipped]); // eslint-disable-line react-hooks/exhaustive-deps
  return createElement("video", {
    ref,
    muted: true,
    playsInline: true,
    preload: "auto",
    controls: false,
    disablePictureInPicture: true,
    controlsList: "nodownload noremoteplayback nofullscreen",
    // 不顯示瀏覽器自己疊在影片上的投放鈕、子母畫面等介面（杜杜龍 2026-12-22：Mux 影片右上角露出灰色方塊）。
    disableRemotePlayback: true,
    "x-webkit-airplay": "deny",
    onContextMenu: (e: Event) => e.preventDefault(),
    style: { ...frameStyle(), objectFit: STAGE_VIDEO_FIT },
  });
}
