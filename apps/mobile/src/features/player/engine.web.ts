import { maybeShowPipHelp, pipBlocked } from "./pip-help-store";
import { inAppBrowser } from "@/lib/in-app-browser";
import { flashText } from "@/ui/flash-notice";
import { perfDone, perfMark } from "./perf";
import { api, resolveUrl } from "@/api/client";
import { embeddedCover } from "./audio-cover";
import { EMPTY, nextRate, segmentOf, type Snapshot, type Track, resumeOf } from "./engine.types";

/**
 * Web 全站單一播放器：媒體元素只建立一次、永遠不會被搬動或銷毀，
 * 所以離開課程頁後聲音與畫面都持續、回到課程頁時間軸與聲音同步。
 * 畫面位置由 player-layer.web.tsx 決定（課程頁內嵌／右下角浮動小視窗）。
 *
 * 背景播放：手機瀏覽器（Android Chrome、iOS Safari）在使用者按 Home／切到別的 App／鎖螢幕時，
 * 會暫停有畫面的 <video>，但不會暫停 <audio>。所以離開瀏覽器的當下，把同一支影片的「聲音」
 * 無縫交給一個隱藏的 <audio> 元素接著播（從同一個秒數開始）；回到瀏覽器再把影像接回去。
 */
let snap: Snapshot = EMPTY;
let switchAt = 0;
const listeners = new Set<() => void>();
const emit = (patch: Partial<Snapshot>) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};

// 預熱（杜杜龍 2026-12-04：安卓按播放反應慢）：App 開起來閒置幾秒後，先下載好 hls.js 播放程式、先跟 Mux 影片伺服器建好連線，
// 按播放時就不用再等這兩段（手機網路慢時最明顯）。
if (typeof document !== "undefined") {
  const warm = () => {
    for (const rel of ["preconnect", "dns-prefetch"]) {
      const l = document.createElement("link");
      l.rel = rel;
      l.href = "https://stream.mux.com";
      if (rel === "preconnect") l.crossOrigin = "anonymous";
      document.head.appendChild(l);
    }
    void import("hls.js").catch(() => undefined);
  };
  setTimeout(warm, 1500);
}

let video: HTMLVideoElement | null = null;
let audio: HTMLAudioElement | null = null;
type HlsLike = { destroy(): void; startLoad?(pos?: number): void; recoverMediaError?(): void };
let hlsVideo: HlsLike | null = null;
let hlsAudio: HlsLike | null = null;
let slotEl: HTMLElement | null = null;
let ytFrame: HTMLIFrameElement | null = null;
let endedFlag = false;
let lastSession = 0;
/** 使用者想要「播放中」：只有使用者自己按暫停（或播完）才會變 false；瀏覽器因為切到背景而自動暫停不算。 */
let intent = false;
/** 目前由隱藏的 <audio> 在背景接手播放。 */
let bg = false;
let coverUrl: string | null = null;
let fsTarget: HTMLElement | null = null;

// 倍數播放：使用者選的倍數（記在瀏覽器，換課、重開網頁仍沿用）。
const RATE_KEY = "hglobal:learn:rate";
let userRate = (() => {
  try {
    const v = Number(localStorage.getItem(RATE_KEY));
    return [1, 1.2, 1.5, 1.8, 2].includes(v) ? v : 1;
  } catch {
    return 1;
  }
})();
/** YouTube 內嵌播放器只支援固定檔位（1.25、1.75…），1.2、1.8 用最接近的檔位。 */
/** 長按快轉暫時用的倍數（不存檔；放開就還原成使用者選的倍數）。 */
let heldRate: number | null = null;
const rateNow = () => heldRate ?? userRate;
const ytRate = (r: number) => ({ 1.2: 1.25, 1.8: 1.75 } as Record<number, number>)[r] ?? r;
function applyRate() {
  for (const el of [video, audio]) {
    if (!el) continue;
    el.defaultPlaybackRate = rateNow();
    el.playbackRate = rateNow();
  }
  if (snap.track?.mode === "youtube") ytCommand("setPlaybackRate", [ytRate(rateNow())]);
}

let pipActive = false;
let pipLeftAt = 0;

const active = (): HTMLMediaElement | null => (bg ? audio : video);

/** 通知欄／鎖定畫面的播放狀態一律明確設定（不靠瀏覽器自己猜；杜杜龍 2026-12-04：縮小瀏覽器後通知欄看不到控制器）。 */
function setSessionState(st: "playing" | "paused") {
  try {
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = st;
  } catch {
    /* 沒有 Media Session 就算了 */
  }
}

function wire(el: HTMLMediaElement) {
  el.addEventListener("enterpictureinpicture", () => (pipActive = true));
  el.addEventListener("leavepictureinpicture", () => {
    pipActive = false;
    pipLeftAt = Date.now();
    // 離開浮動視窗時頁面仍在背景、影片已被暫停＝按了 ✕ 關閉：停止播放。
    if (document.hidden && el.paused && !bg) {
      intent = false;
      if (bgTimer) clearTimeout(bgTimer);
      bgTimer = null;
    }
  });
  const mine = () => el === active();
  el.addEventListener("play", () => {
    if (!mine()) return;
    intent = true;
    setSessionState("playing");
    emit({ playing: true });
    if (el.playbackRate !== rateNow()) el.playbackRate = rateNow(); // 部分瀏覽器換來源後會把倍數重設
  });
  el.addEventListener("pause", () => {
    if (!mine()) return;
    // 畫面在前景時的暫停＝使用者暫停；在背景時的暫停＝瀏覽器自動暫停（之後要接回去）。
    if (!document.hidden && !bg) intent = false;
    // 在系統浮動視窗裡按 ✕ 關閉＝使用者要停止，不要改由通知欄的音訊接手。
    const closedPip = pipActive || Date.now() - pipLeftAt < 1000;
    if (closedPip && !bg) intent = false;
    // 縮小瀏覽器時瀏覽器先暫停影片、<audio> 馬上接手：這種暫停不要讓通知欄顯示「已暫停」。
    setSessionState(document.hidden && !bg && intent ? "playing" : "paused");
    emit({ playing: false, loading: false });
    // 縮小視窗時瀏覽器自己把影片暫停了（手機常見）：改由 <audio> 接手繼續播。
    if (document.hidden && !bg && intent) toBackground();
  });
  el.addEventListener("loadedmetadata", () => {
    const t = snap.track;
    if (!t || !mine()) return;
    const { start } = segmentOf(t);
    perfMark("元資料");
    // hls.js 已用 startPosition 從起點開始抓，這裡再強制跳一次會讓它丟掉剛抓的片段重抓（安卓 2026-12-04 診斷：首段 1～2 秒就到，卻拖 4～12 秒才開始播）；只有原生 HLS／一般檔案才需要跳。
    if (start && el.currentTime < start - 1 && !hlsVideo && !hlsAudio) el.currentTime = start;
    emit({ duration: Number.isFinite(el.duration) ? el.duration : snap.duration }); // 讀取中瓢蟲要一直轉到真的開始播放（playing 事件）
  });
  el.addEventListener("waiting", () => mine() && emit({ loading: true }));
  for (const ev of ["stalled", "suspend", "seeking", "seeked"]) el.addEventListener(ev, () => mine() && snap.loading && perfMark(ev === "stalled" ? "停滯" : ev === "suspend" ? "休眠" : ev === "seeking" ? "跳轉開始" : "跳轉完成"));
  el.addEventListener("playing", () => {
    if (!mine()) return;
    emit({ loading: false });
    perfDone();
    stopStartDog(el);
  });
  el.addEventListener("timeupdate", () => {
    const t = snap.track;
    if (!t || !mine()) return;
    const { end } = segmentOf(t);
    if (end != null && el.currentTime >= end && !endedFlag) {
      endedFlag = true;
      intent = false;
      el.pause();
      emit({ position: end, segmentEnded: true });
    } else {
      if (end != null && el.currentTime < end - 1) endedFlag = false;
      emit({ position: el.currentTime, ...(endedFlag ? {} : { segmentEnded: false }) });
    }
    updateSessionPosition(el);
  });
  el.addEventListener("ended", () => {
    if (!mine()) return;
    endedFlag = true;
    intent = false;
    emit({ segmentEnded: true });
  });
  el.addEventListener("error", () => {
    if (mine() && snap.track?.mode !== "youtube" && el.getAttribute("src")) emit({ error: "影片載入失敗，請重新整理頁面或稍後再試", loading: false });
  });
}

export function element(): HTMLVideoElement {
  if (video) return video;
  const v = document.createElement("video");
  v.playsInline = true;
  // preload 用 auto（杜杜龍 2026-12-04 安卓起播慢）：安卓 Chrome 對 preload=metadata 的影片，讀到影片資訊後會把解碼器先「休眠」，之後要再喚醒；
  // 我們只有在要播放時才接上來源，不會白白多下載。
  v.preload = "auto";
  v.setAttribute("controlsList", "nodownload");
  // 離開瀏覽器時讓系統自動把影片變成浮動視窗（支援的瀏覽器才有效；Mux／直接播放的影片）。
  v.setAttribute("autopictureinpicture", "");
  (v as unknown as { autoPictureInPicture?: boolean }).autoPictureInPicture = true;
  v.disablePictureInPicture = false;
  v.style.cssText = "width:100%;height:100%;background:#000;display:block";
  wire(v);
  video = v;
  return v;
}

/**
 * 先在使用者點擊時「喚醒」背景用的 <audio>（杜杜龍 2026-12-05：縮小瀏覽器後影片被暫停，接手的 <audio> 卻常常播不出來）：
 * 安卓 Chrome 不讓「從沒播放過的新元素」在背景才開始播放，但允許「已經被使用者點擊喚醒過」的元素換來源繼續播。
 * 所以第一次點擊頁面時，讓它靜音播一小段無聲音檔再停下；之後縮小瀏覽器時只是替它換成影片來源。
 */
const SILENT_WAV = (() => {
  const n = 1600; // 0.1 秒、8000Hz、8 位元單聲道
  const b = new Uint8Array(44 + n);
  const w = (o: number, str: string) => [...str].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  const u32 = (o: number, v: number) => [0, 1, 2, 3].forEach((i) => (b[o + i] = (v >> (8 * i)) & 255));
  w(0, "RIFF");
  u32(4, 36 + n);
  w(8, "WAVEfmt ");
  u32(16, 16);
  b[20] = 1;
  b[22] = 1;
  u32(24, 8000);
  u32(28, 8000);
  b[32] = 1;
  b[34] = 8;
  w(36, "data");
  u32(40, n);
  b.fill(128, 44);
  let bin = "";
  b.forEach((x) => (bin += String.fromCharCode(x)));
  return `data:audio/wav;base64,${btoa(bin)}`;
})();
let audioPrimed = false;
function primeAudio() {
  if (audioPrimed || typeof document === "undefined") return;
  audioPrimed = true;
  const a = audioElement();
  if (bg || a.getAttribute("src")) return;
  a.muted = true;
  a.src = SILENT_WAV;
  const done = () => {
    if (!bg) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    a.muted = false;
  };
  a.play().then(done, () => {
    audioPrimed = false; // 沒成功就等下一次點擊再試
    done();
  });
}
if (typeof document !== "undefined") document.addEventListener("pointerup", primeAudio, { capture: true });

function audioElement(): HTMLAudioElement {
  if (audio) return audio;
  const a = document.createElement("audio");
  a.preload = "auto";
  a.style.display = "none";
  document.body.appendChild(a);
  wire(a);
  audio = a;
  return a;
}

const urlOf = (t: Track) => (t.playback.kind === "youtube" ? "" : t.playback.kind === "hls" ? t.playback.url : resolveUrl(t.playback.url));

/** 每個媒體元素目前還在等的 canplay 監聽：換來源時一定要先移除，否則上一堂的起點秒數會套到新的一堂。 */
const pendingReady = new Map<HTMLMediaElement, () => void>();
function clearPendingReady(el: HTMLMediaElement | null) {
  if (!el) return;
  const f = pendingReady.get(el);
  if (f) el.removeEventListener("canplay", f);
  pendingReady.delete(el);
}

/**
 * 自動播放（杜杜龍 2026-12-04：安卓按第一次播放，讀取動畫消失卻沒開始播，要按第二次）：
 * 瀏覽器常在影片還沒備妥時拒絕或中斷 play()，原本只試一次、失敗就默默放棄。現在最多重試 4 次（間隔漸長），
 * 使用者自己按了暫停、或已換成別支影片就不再重試；全部失敗才顯示提示。
 */
let userPausedLoad = -1;
function tryPlay(el: HTMLMediaElement, myLoad: number, n = 0) {
  if (snap.loadId !== myLoad || userPausedLoad === myLoad || !el.paused) return;
  perfMark(n ? `重試${n}` : "呼叫播放");
  el.play().catch((e: unknown) => {
    if (snap.loadId !== myLoad || userPausedLoad === myLoad) return;
    perfMark(`被拒${(e as { name?: string })?.name ?? ""}`);
    if (n >= 4) {
      emit({ loading: false });
      if ((e as { name?: string })?.name === "NotAllowedError") flashText("請再按一下播放鈕開始播放");
      return;
    }
    setTimeout(() => tryPlay(el, myLoad, n + 1), 300 * (n + 1));
  });
}

/**
 * 起播看門狗（杜杜龍 2026-12-04：安卓實測第一段影片 1～2 秒就下載好，卻常拖 4～14 秒才開始播；電腦與 iPad 不會）。
 * 從接上來源起，每 0.7 秒檢查一次，直到真的開始播放（最多 25 秒）：
 * - 還是暫停狀態（play() 被拒或被中斷）→ 再呼叫一次播放；
 * - 播放位置落在「已下載的片段之前」的小空隙（安卓不會自己跳過）→ 直接跳到片段開頭；
 * - 片段已經下載好卻卡著不動 → 在原地重新定位一次，讓解碼器重新開始。
 * 使用者按了暫停、或換成別支影片就停止。
 */
const startDogs = new Map<HTMLMediaElement, ReturnType<typeof setInterval>>();
function stopStartDog(el: HTMLMediaElement) {
  const id = startDogs.get(el);
  if (id) clearInterval(id);
  startDogs.delete(el);
}
function startDog(el: HTMLMediaElement, myLoad: number) {
  stopStartDog(el);
  const began = Date.now();
  let lastT = -1;
  let still = 0;
  const id = setInterval(() => {
    const done = snap.loadId !== myLoad || userPausedLoad === myLoad || Date.now() - began > 25000 || (!el.paused && el.readyState >= 3 && el.currentTime > lastT && lastT >= 0);
    if (done) return stopStartDog(el);
    if (el.paused) {
      if (el.readyState >= 1) {
        perfMark("看門狗播放");
        void el.play().catch(() => undefined);
      }
      return;
    }
    const b = el.buffered;
    const t = el.currentTime;
    let inside = false;
    let nextStart = -1;
    for (let i = 0; i < b.length; i++) {
      if (b.start(i) <= t + 0.05 && b.end(i) > t + 0.3) inside = true;
      else if (b.start(i) > t && nextStart < 0) nextStart = b.start(i);
    }
    if (!inside && nextStart > 0 && nextStart - t < 3) {
      perfMark("看門狗跳空隙");
      el.currentTime = nextStart + 0.05;
      still = 0;
    } else if (inside) {
      still = t === lastT ? still + 1 : 0;
      if (still >= 2) {
        perfMark("看門狗重新定位");
        el.currentTime = t + 0.01;
        still = 0;
      }
    }
    lastT = t;
  }, 700);
  startDogs.set(el, id);
}

/** 把來源接到某個媒體元素（HLS 用 hls.js），並從 startAt 秒開始。回傳 hls 實例。 */
function attach(el: HTMLMediaElement, t: Track, startAt: number, autoplay: boolean, keep: (h: HlsLike | null) => void) {
  const url = urlOf(t);
  const myLoad = snap.loadId; // 這一次載入的編號；之後的非同步回呼用它確認「還是這一次」
  el.defaultPlaybackRate = rateNow(); // 換來源時瀏覽器會回到預設倍數，所以預設值也一起設
  el.playbackRate = rateNow();
  clearPendingReady(el);
  const onReady = () => {
    perfMark("可播");
    pendingReady.delete(el);
    if (snap.loadId !== myLoad) return;
    if (startAt && el.currentTime < startAt - 1) el.currentTime = startAt;
    if (autoplay) tryPlay(el, myLoad);
  };
  pendingReady.set(el, onReady);
  el.addEventListener("canplay", onReady, { once: true });
  if (autoplay) startDog(el, myLoad);
  if (/\.m3u8(\?|$)/.test(url)) {
    import("hls.js").then(({ default: Hls }) => {
      if (snap.loadId !== myLoad) return;
      if (!Hls.isSupported()) {
        if (el.canPlayType("application/vnd.apple.mpegurl")) el.src = url;
        else emit({ error: "這個瀏覽器無法播放影片，請改用最新版 Chrome、Safari 或 Edge", loading: false });
        return;
      }
      // 手機（尤其安卓）一開始就抓高畫質會等很久、播幾秒又卡住（杜杜龍 2026-12-04）：從最低畫質起播（最快出畫面），
      // 再依網速往上調；畫質上限依播放視窗大小（小視窗不抓 1080p），緩衝也不要抓太多，省手機的流量與記憶體。
      // maxBufferHole／nudge：片段之間的小空隙（安卓常見）當作連續、卡住時更早更積極地往前推。
      const h = new Hls({ startPosition: startAt || -1, startLevel: 0, capLevelToPlayerSize: true, abrEwmaDefaultEstimate: 2_000_000, maxBufferLength: 20, backBufferLength: 20, maxBufferHole: 0.5, highBufferWatchdogPeriod: 1, nudgeMaxRetry: 6 });
      const mine = () => snap.loadId === myLoad; // 診斷只記這一次載入的事件（上一支影片殘留的事件不算）
      // 嚴重錯誤先自己救（杜杜龍 2026-12-05：縮小瀏覽器後 Mux 背景播放幾秒就停）：背景時網路請求常逾時，原本一次就放棄；
      // 現在網路錯誤重新抓、解碼錯誤重新接上，最多 6 次，真正抓到片段（FRAG_BUFFERED）就歸零；救不回來才顯示錯誤。
      let recoveries = 0;
      h.on(Hls.Events.FRAG_BUFFERED, () => void (recoveries = 0));
      h.on(Hls.Events.ERROR, (_e, data) => {
        if (mine() && !data.fatal) perfMark(`狀況:${data.details}`);
        if (data.fatal && mine() && recoveries < 6 && data.response?.code !== 403 && (data.type === Hls.ErrorTypes.NETWORK_ERROR || data.type === Hls.ErrorTypes.MEDIA_ERROR)) {
          recoveries++;
          perfMark(`自動恢復${recoveries}:${data.details}`);
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) h.recoverMediaError();
          else setTimeout(() => mine() && h.startLoad(), 400 * recoveries);
          return;
        }
        if (data.fatal) emit({ error: data.response?.code === 403 ? "影片授權失敗，請重新整理頁面" : "影片載入失敗，請重新整理頁面或稍後再試", loading: false });
      });
      h.on(Hls.Events.MANIFEST_PARSED, () => autoplay && tryPlay(el, myLoad)); // 清單一解析好就開始播，不等 canplay
      h.on(Hls.Events.MANIFEST_LOADED, () => mine() && perfMark("清單"));
      h.on(Hls.Events.LEVEL_LOADED, () => mine() && perfMark("畫質表"));
      h.on(Hls.Events.FRAG_LOADED, () => mine() && perfMark("首段"));
      h.on(Hls.Events.FRAG_BUFFERED, () => mine() && perfMark("放入緩衝"));
      h.loadSource(url);
      h.attachMedia(el);
      keep(h);
    });
  } else el.src = url;
}

function detach(el: HTMLMediaElement | null, which: "video" | "audio") {
  clearPendingReady(el);
  if (el) stopStartDog(el);
  if (which === "video") {
    hlsVideo?.destroy();
    hlsVideo = null;
  } else {
    hlsAudio?.destroy();
    hlsAudio = null;
  }
  if (el) {
    el.pause();
    el.removeAttribute("src");
    el.load();
  }
}

function teardownMedia() {
  stopBgDog();
  bg = false;
  detach(video, "video");
  detach(audio, "audio");
  if (coverUrl) URL.revokeObjectURL(coverUrl);
  coverUrl = null;
}

// ---- 背景播放：離開瀏覽器時，聲音交給 <audio>；回來時影像接回去 ----
let bgTimer: ReturnType<typeof setTimeout> | null = null;
/** 縮小／切到背景：先不動它（桌機瀏覽器本來就會繼續播）；稍後若影片被瀏覽器暫停了，才改由 <audio> 接手。 */
type IosVideo = { webkitSupportsPresentationMode?: (m: string) => boolean; webkitSetPresentationMode?: (m: string) => void; webkitPresentationMode?: string };
function iosPipOk() {
  const v = video as unknown as IosVideo | null;
  return !!v && typeof v.webkitSetPresentationMode === "function" && !!v.webkitSupportsPresentationMode?.("picture-in-picture");
}
function iosPresentation() {
  return (video as unknown as IosVideo | null)?.webkitPresentationMode;
}
/**
 * YouTube 內嵌影片縮小瀏覽器（杜杜龍 2026-11-25：要繼續在通知欄播放）：記下縮小前正在播放；縮小後若 YouTube 自己把影片暫停了，
 * 在 0.6、1.5、3 秒各補送一次「播放」指令，並維持通知欄的播放狀態。YouTube 對手機瀏覽器的背景播放有自己的限制，補送不一定會成功。
 */
let ytWasPlayingOnHide = false;
function ytKeepPlaying() {
  const t = snap.track;
  ytWasPlayingOnHide = !!t && t.mode === "youtube" && snap.playing;
  if (!t || t.mode !== "youtube" || !snap.playing || !intent) return;
  const id = snap.loadId;
  for (const ms of [600, 1500, 3000]) {
    setTimeout(() => {
      if (!document.hidden || snap.loadId !== id || !intent || snap.track?.mode !== "youtube") return;
      if (!snap.playing) ytCommand("playVideo");
      try {
        navigator.mediaSession.playbackState = "playing";
      } catch {
        /* 沒有 Media Session 就算了 */
      }
    }, ms);
  }
}
/** 縮小瀏覽器時，影片播放中就嘗試進入手機的浮動小視窗（杜杜龍 2026-11-25）；被拒絕（多半是手機沒開授權）就記下來，回來時教使用者開。 */
function tryAutoPip() {
  const t = snap.track;
  if (!t || t.mode !== "video" || !video || bg || !intent || video.paused || !document.pictureInPictureEnabled) return;
  if (document.pictureInPictureElement === video) return;
  video.requestPictureInPicture().catch(() => pipBlocked());
}
function onHidden() {
  if (bgTimer) clearTimeout(bgTimer);
  bgTimer = setTimeout(() => {
    bgTimer = null;
    if (document.hidden && intent && video?.paused) toBackground();
  }, 400);
}
/**
 * 背景播放看門狗（杜杜龍 2026-12-05：縮小瀏覽器後 Mux 影片靜音 2 秒、恢復播 5～6 秒又停掉，通知欄也沒有控制器）：
 * <audio> 接手後每秒檢查：被瀏覽器暫停就再播；位置連續 3 秒沒前進就叫 hls.js 從目前位置重新抓片段。使用者暫停（intent 為 false）、回到前景就停止。
 */
let bgDog: ReturnType<typeof setInterval> | null = null;
function stopBgDog() {
  if (bgDog) clearInterval(bgDog);
  bgDog = null;
}
function startBgDog(a: HTMLAudioElement) {
  stopBgDog();
  let last = -1;
  let still = 0;
  bgDog = setInterval(() => {
    if (!bg || !intent || !document.hidden) return stopBgDog();
    if (a.paused) {
      perfMark("背景看門狗播放");
      void a.play().catch(() => undefined);
      return;
    }
    still = a.currentTime === last ? still + 1 : 0;
    last = a.currentTime;
    if (still >= 3) {
      perfMark("背景看門狗重新抓");
      still = 0;
      hlsAudio?.startLoad?.(a.currentTime);
      a.currentTime = a.currentTime + 0.01;
    }
  }, 1000);
}
function toBackground() {
  const t = snap.track;
  if (bg || !t || t.mode !== "video" || !intent || !video) return;
  if (document.pictureInPictureElement === video || iosPresentation() === "picture-in-picture") return; // 已經是浮動小視窗，影片自己會繼續播
  const pos = video.currentTime;
  const a = audioElement();
  a.muted = false;
  bg = true; // 先切換旗標，之後 video 的暫停事件才不會被當成使用者暫停
  video.pause();
  detach(a, "audio");
  attach(a, t, pos, true, (h) => (hlsAudio = h));
  startBgDog(a);
}
function toForeground() {
  stopBgDog();
  if (!bg || !video || !audio) return;
  const pos = audio.currentTime;
  detach(audio, "audio");
  bg = false;
  const want = intent;
  if (Number.isFinite(pos) && pos > 0) video.currentTime = pos;
  emit({ position: pos });
  if (want) void video.play().catch(() => undefined);
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      tryAutoPip();
      ytKeepPlaying();
      onHidden();
    } else {
      // 回到瀏覽器：影片還在系統浮動視窗（子母畫面）裡就收回頁面，否則畫面會一片黑、只剩「在子母畫面中播放」（杜杜龍 2026-12-04 回報）。
      if (video && document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => undefined);
      toForeground();
      void maybeShowPipHelp();
      if (ytWasPlayingOnHide && snap.track?.mode === "youtube" && !snap.playing) flashText("YouTube 影片縮小瀏覽器會被 YouTube 暫停，請按播放繼續");
      ytWasPlayingOnHide = false;
    }
  });
  // iOS Safari 切換 App 時比較常觸發 pagehide／pageshow
  window.addEventListener("pagehide", onHidden);
  window.addEventListener("pageshow", () => {
    if (document.hidden) return;
    if (video && document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => undefined);
    toForeground();
  });
}

// ---- 通知欄／鎖定畫面（Media Session）----
function artworkList(src: string | null): MediaImage[] {
  const abs = (u: string) => (/^(https?:|blob:|data:)/.test(u) ? u : `${location.origin}${u.startsWith("/") ? "" : "/"}${u}`);
  return [{ src: src ? abs(src) : `${location.origin}/icon-512.png` }];
}
function setupSession(t: Track) {
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  ms.metadata = new MediaMetadata({ title: t.title, artist: t.subtitle, album: "寰宇行動大學", artwork: artworkList(t.artwork) });
  const set = (a: MediaSessionAction, f: MediaSessionActionHandler | null) => {
    try {
      ms.setActionHandler(a, f);
    } catch {
      /* 這個瀏覽器不支援該動作 */
    }
  };
  set("play", () => engine.play());
  set("pause", () => engine.pause());
  set("seekbackward", (d) => engine.skip(-(d.seekOffset ?? 10)));
  set("seekforward", (d) => engine.skip(d.seekOffset ?? 10));
  // 通知欄時間軸的時間是「這一段內的第幾秒」（setPositionState 給的是 currentTime - start），要加回這一段的起點才是影片的秒數（杜杜龍 2026-12-04 回報拖了就跳回起點）。
  set("seekto", (d) => {
    if (d.seekTime == null) return;
    engine.seek(segmentOf(t).start + d.seekTime);
    lastSession = 0; // 馬上回報新位置，通知欄時間軸不要停在舊位置
  });
  set("stop", () => engine.close());
  // 縮小視窗時自動變成浮在最上層的小視窗（桌機 Chrome／Edge／Safari 支援；影片模式才有）。
  if (t.mode === "video") set("enterpictureinpicture" as MediaSessionAction, () => engine.togglePip());
  // 純音檔：優先使用音檔內嵌的專輯封面（沒有就維持課程 EDM）。
  if (t.mode === "audio" && !t.ownArt) {
    void embeddedCover(urlOf(t)).then((blobUrl) => {
      if (!blobUrl) return;
      if (snap.track?.key !== t.key) return void URL.revokeObjectURL(blobUrl);
      coverUrl = blobUrl;
      emit({ artworkUrl: blobUrl });
      ms.metadata = new MediaMetadata({ title: t.title, artist: t.subtitle, album: "寰宇行動大學", artwork: [{ src: blobUrl }] });
    });
  }
}
// 通知欄封面固定用這一堂的封面（沒有就用預設圖示），播放中不更換（杜杜龍 2026-12-05：原本每 10 秒換成當下畫面，通知欄一直跳）。
function updateSessionPosition(el: HTMLMediaElement) {
  const now = Date.now();
  if (now - lastSession < 1000 || !("mediaSession" in navigator) || !snap.track) return;
  lastSession = now;
  const { start, end } = segmentOf(snap.track);
  const total = (end ?? (Number.isFinite(el.duration) ? el.duration : 0)) - start;
  if (total > 0) {
    try {
      navigator.mediaSession.setPositionState({ duration: total, position: Math.min(total, Math.max(0, el.currentTime - start)), playbackRate: el.playbackRate });
    } catch {
      /* 忽略 */
    }
  }
}

// ---- YouTube（iframe + postMessage）----
let captionsOff = false;
function ytCommand(func: string, args: unknown[] = []) {
  ytFrame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}
/** 預設關閉字幕（網址已帶 cc_load_policy=0；再補一道指令，避免被使用者帳號的字幕偏好蓋過）。 */
function ytCaptionsOff() {
  ytCommand("unloadModule", ["captions"]);
  ytCommand("unloadModule", ["cc"]);
}
if (typeof window !== "undefined") {
  window.addEventListener("message", (e) => {
    if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin) || snap.track?.mode !== "youtube") return;
    // 只接受「目前這個 iframe」送來的訊息：換章節時舊 iframe 殘留的位置、長度、狀態不能寫進新的一堂。
    if (!ytFrame || e.source !== ytFrame.contentWindow) return;
    let d: { event?: string; info?: { playerState?: number; currentTime?: number; duration?: number } | number };
    try {
      d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    const state = d.event === "onStateChange" ? (d.info as number) : d.event === "infoDelivery" && typeof d.info === "object" ? d.info?.playerState : undefined;
    if (state === 1) {
      emit({ playing: true, segmentEnded: false, loading: false });
      if (rateNow() !== 1) ytCommand("setPlaybackRate", [ytRate(rateNow())]);
    }
    else if (state === 3) emit({ loading: true }); // 緩衝中：播放鈕顯示小瓢蟲
    else if (state === 2) emit({ playing: false, loading: false });
    else if (state === 5 || state === -1) ytStopLoadingLater();
    else if (state === 0) emit({ playing: false, segmentEnded: true });
    if (d.event === "infoDelivery" && typeof d.info === "object") {
      if (typeof d.info.currentTime === "number") emit({ position: d.info.currentTime });
      if (typeof d.info.duration === "number" && d.info.duration > 0 && d.info.duration !== snap.duration) emit({ duration: d.info.duration });
    }
    if (state === 1 && !captionsOff) {
      captionsOff = true;
      ytCaptionsOff();
    }
  });
}

/** YouTube 有些環境（例如 LINE）不准程式代按播放，會一直停在待機：等候 8 秒後就不再顯示讀取中，改由「請點影片中央」提示處理。 */
let ytLoadTimer: ReturnType<typeof setTimeout> | null = null;
function ytStopLoadingLater() {
  if (ytLoadTimer) clearTimeout(ytLoadTimer);
  const id = snap.loadId;
  ytLoadTimer = setTimeout(() => {
    if (snap.loadId === id && snap.loading && !snap.playing) emit({ loading: false });
  }, 8000);
}

let switchTimer: ReturnType<typeof setTimeout> | null = null;
/** request() 的序號：只有最新的請求有資格真正載入。 */
let _requestSeq = 0; // 保留：切換影片時遞增的計數（目前沒有讀它）

let keepMini = false; // 下一次換播放軌時，沿用「小圓圖」狀態
const consumeKeepMini = () => {
  const v = keepMini;
  keepMini = false;
  return v;
};
export const engine = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  getSnapshot: () => snap,
  element,
  /** 課程頁登記「播放區塊」：有登記＝內嵌模式；離開頁面（null）＝迷你播放器模式。 */
  setSlot(key: string | null, node: HTMLElement | null = null) {
    slotEl = node;
    if (snap.slotKey !== key) emit({ slotKey: key, ...(key ? { hintAt: Date.now() } : {}), ...(key && key === snap.track?.key ? { switching: false } : {}) });
  },
  setCollapsed(collapsed: boolean) {
    switchAt = Date.now();
    if (snap.collapsed !== collapsed) emit({ collapsed });
  },
  /** 剛縮小／放大完的 0.5 秒內：手指放開產生的「點擊」會落在換出來的新按鈕上，要忽略，免得誤按播放／暫停或關閉。 */
  recentlySwitched: () => Date.now() - switchAt < 500,
  clearSlot(key: string) {
    if (snap.slotKey === key) {
      slotEl = null;
      emit({ slotKey: null });
    }
  },
  slotElement: () => slotEl,
  setYoutubeFrame(f: HTMLIFrameElement | null) {
    ytFrame = f;
    if (f)
      f.addEventListener("load", () => {
        f.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
        captionsOff = false;
        ytCaptionsOff();
      });
  },
  /**
   * 換一支 YouTube 影片但沿用同一個 iframe（杜杜龍 2026-11-17）：LINE 等內建瀏覽器要使用者親手點過一次 YouTube 自己的播放鈕，
   * 之後程式才能代按播放；重建 iframe 會讓這份許可歸零，所以換章節一律用 loadVideoById 在原 iframe 內切換。
   */
  loadYoutube(videoId: string, start: number, end?: number) {
    captionsOff = false;
    ytCommand("loadVideoById", [{ videoId, startSeconds: start, ...(end ? { endSeconds: end } : {}) }]);
  },
  /** 全螢幕：影片畫面框（Layer）登記後，課程頁自家控制列的全螢幕鈕才可用。iPhone Safari 不支援（只有 <video> 可全螢幕）。 */
  setFullscreenTarget(el: HTMLElement | null) {
    fsTarget = el;
  },
  canFullscreen: () => {
    if (typeof document === "undefined" || !snap.track) return false;
    if (document.fullscreenEnabled && fsTarget) return true;
    // iPhone Safari 只允許 <video> 全螢幕（YouTube 的 iframe 不行）。
    return snap.track.mode === "video" && !!video && typeof (video as unknown as { webkitEnterFullscreen?: unknown }).webkitEnterFullscreen === "function";
  },
  /** 浮動小視窗（子母畫面）：只有影片模式、瀏覽器支援才可用。 */
  canPip: () => typeof document !== "undefined" && !!snap.track && snap.track.mode === "video" && !!video && !bg && (!!document.pictureInPictureEnabled || iosPipOk()),
  isPip: () => typeof document !== "undefined" && !!video && (document.pictureInPictureElement === video || iosPresentation() === "picture-in-picture"),
  togglePip() {
    if (!video) return;
    if (document.pictureInPictureEnabled) {
      if (document.pictureInPictureElement) return void document.exitPictureInPicture().catch(() => undefined);
      return void video.requestPictureInPicture().catch(() => undefined);
    }
    // iPhone Safari 專用寫法
    const v = video as unknown as IosVideo;
    if (iosPipOk()) v.webkitSetPresentationMode?.(iosPresentation() === "picture-in-picture" ? "inline" : "picture-in-picture");
  },
  toggleFullscreen() {
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (document.fullscreenEnabled && fsTarget) {
      // 直式按全螢幕要強制轉成橫式（杜杜龍 2026-12-05）：進入全螢幕後鎖定橫向；退出全螢幕時 fullscreenchange 會解除（見下方 unlockOnExit）。不支援鎖定的瀏覽器（例如 iPhone Safari）自動略過。
      return void fsTarget
        .requestFullscreen()
        .then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape")?.catch(() => undefined))
        .catch(() => undefined);
    }
    (video as unknown as { webkitEnterFullscreen?: () => void } | null)?.webkitEnterFullscreen?.();
  },
  /**
   * 課程頁要播放這一堂。同一堂：直接接上（不重新載入）。
   * 另一堂正在播放：詢問是否中斷；選擇「關閉」回傳 false（呼叫端應回到原本那堂）。
   */
  /** 使用者在上課頁點了同一門課的另一堂：換好之前（最多 6 秒）不跳迷你播放器，也不再詢問。 */
  /** 正在迷你播放器／小圓圖時，使用者點了別的影片：新的這支沿用目前的小視窗或小圓圖，不跳回整頁（杜杜龍 2026-11-25）。 */
  keepMiniOnce() {
    keepMini = snap.collapsed;
  },
  expectSwitch(stayMini = false) {
    if (stayMini) return; // 迷你播放器原地換片：不隱藏小視窗，換片才絲滑（杜杜龍 2026-11-25）
    if (switchTimer) clearTimeout(switchTimer);
    switchTimer = setTimeout(() => {
      switchTimer = null;
      if (snap.switching) emit({ switching: false });
    }, 6000);
    if (!snap.switching) emit({ switching: true });
  },
  async request(t: Track): Promise<boolean> {
    // 同一堂而且內容也沒變才算「已經是這一堂」；key 相同但內容不同（章節改過起訖秒數、換了影片來源）要重新載入。
    if (snap.track?.key === t.key && snap.track.fp === t.fp) {
      // 播放中才換了封面（例如剛上傳人物照）：迷你視窗與小圓圖馬上跟著換（杜杜龍 2026-12-05）
      if (snap.track.artwork !== t.artwork || snap.track.ownArt !== t.ownArt) emit({ track: { ...snap.track, artwork: t.artwork, ownArt: t.ownArt }, artworkUrl: t.artwork });
      return true;
    }
    ++_requestSeq; // 切換影片不再詢問（杜杜龍 2026-11-25），直接換
    engine.load(t);
    return true;
  },
  load(t: Track) {
    teardownMedia();
    endedFlag = false;
    intent = false; // 等真的開始播放（play 事件）才算「想播放」
    emit({ rate: userRate, track: t, playing: false, position: segmentOf(t).start, duration: 0, loading: true, error: null, segmentEnded: false, collapsed: consumeKeepMini(), artworkUrl: t.artwork, loadId: snap.loadId + 1 });
    if (t.mode !== "youtube") {
      attach(element(), t, resumeOf(t), true, (h) => (hlsVideo = h));
      applyRate();
      setupSession(t);
    } else {
      ytStopLoadingLater();
      if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
    }
  },
  play() {
    intent = true;
    userPausedLoad = -1; // 使用者又按了播放：之前的「使用者暫停」記號作廢，否則切到背景播放時接手的 <audio> 會因為這個記號而不開始播
    if (snap.track?.mode === "youtube") {
      ytCommand("playVideo");
      if (!snap.playing) {
        emit({ loading: true });
        ytStopLoadingLater();
      }
      // App 內建瀏覽器（例如 LINE）不准程式代按播放，而影片上的點擊一律封鎖：1.5 秒後還沒開始，提示改用系統瀏覽器開啟。
      const id = snap.loadId;
      setTimeout(() => {
        if (snap.track?.mode === "youtube" && snap.loadId === id && !snap.playing && intent) inAppBrowser() && flashText("這個瀏覽器無法播放，請按上方紅色按鈕改用系統瀏覽器開啟");
      }, 1500);
    } else void active()?.play().catch(() => undefined);
  },
  pause() {
    intent = false;
    userPausedLoad = snap.loadId;
    if (snap.track?.mode === "youtube") ytCommand("pauseVideo");
    else active()?.pause();
  },
  toggle() {
    if (snap.playing) engine.pause();
    else {
      if (snap.segmentEnded && snap.track) engine.seek(segmentOf(snap.track).start);
      engine.play();
    }
  },
  /** 跳到影片本身的某個時間（秒），限制在這一堂的區間內。 */
  seek(sec: number) {
    const t = snap.track;
    if (!t) return;
    const { start, end } = segmentOf(t);
    const max = end ?? (snap.duration || sec);
    const to = Math.min(max, Math.max(start, sec));
    endedFlag = false;
    emit({ position: to, segmentEnded: false });
    if (t.mode === "youtube") ytCommand("seekTo", [to, true]);
    else {
      const el = active();
      if (el) el.currentTime = to;
    }
  },
  skip(delta: number) {
    engine.seek(snap.position + delta);
  },
  close() {
    intent = false;
    teardownMedia();
    endedFlag = false;
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
    emit({ ...EMPTY, slotKey: snap.slotKey, rate: userRate, loadId: snap.loadId + 1 }); // 編號只增不減：舊的非同步回呼一律作廢
  },
  /** 切換到下一個倍數（1 → 1.2 → 1.5 → 1.8 → 2 → 1）。 */
  /** 長按快轉：r＝暫時倍數；null＝還原。YouTube 內嵌播放器最高只有 2 倍。 */
  holdRate(r: number | null) {
    heldRate = r;
    applyRate();
  },
  cycleRate() {
    userRate = nextRate(userRate);
    try {
      localStorage.setItem(RATE_KEY, String(userRate));
    } catch {
      /* 存不了就只在這次有效 */
    }
    applyRate();
    emit({ rate: userRate });
  },
};

// 退出全螢幕就解除方向鎖定（讓手機恢復自由轉向）。
if (typeof document !== "undefined") {
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
  });
}
