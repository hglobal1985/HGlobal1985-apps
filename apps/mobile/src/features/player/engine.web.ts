import { maybeShowPipHelp, pipBlocked } from "./pip-help-store";
import { inAppBrowser } from "@/lib/in-app-browser";
import { flashText } from "@/ui/flash-notice";
import { ytAspect } from "@/ui/soft-backdrop";
import { lockMediaSave } from "@/ui/no-save-media";
import { perfDone, perfMark } from "./perf";
import { api, autoFrameSecond, resolveUrl } from "@/api/client";
import { embeddedCover } from "./audio-cover";
import { attachAdtsSource, stopAdtsSource } from "./adts-source";
import { EMPTY, nextRate, segmentOf, type Snapshot, type Track, resumeOf } from "./engine.types";

/**
 * Web 全站單一播放器：媒體元素只建立一次、永遠不會被搬動或銷毀，
 * 所以離開課程頁後聲音與畫面都持續、回到課程頁時間軸與聲音同步。
 * 畫面位置由 player-layer.web.tsx 決定（課程頁內嵌／右下角浮動小視窗）。
 *
 * 背景播放（杜杜龍 2026-12-05 整段重做）：Mux 影片＝「聲音由 <audio> 當主播放器、<video> 只負責畫面（靜音）」兩個元件從頭到尾同時存在，
 * 不再有「縮小瀏覽器才交接」的動作：手機 Chrome 縮小／鎖螢幕時，只要播放元件裡「有影像軌」就會暫停它、而且不准程式自己接回（要使用者按通知欄）；
 * 純聲音不受限制。所以 <audio> 只載入 Mux 的「純聲音串流」（見 audioRendition），元件裡完全沒有影像，縮小後跟純音檔一樣在通知欄繼續播；
 * 聲音、通知欄控制器、進度全由 <audio> 管；<video> 被暫停只是畫面停住，回到瀏覽器馬上對齊 <audio> 的秒數。
 * 其他情況（音檔、一般影片檔）仍是單一 <video> 元件。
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
/** 這一支是「<audio> 主播放、<video> 靜音只顯示畫面」模式（Mux／HLS 影片）。 */
let dual = false;
/** YouTube 影片目前改由「永久保存的聲音檔」出聲（手機縮小畫面時，杜杜龍 2026-12-16）：這時主播放器＝<audio>，YouTube 內嵌影片暫停。 */
let ytBg = false;
let coverUrl: string | null = null;
let fsTarget: HTMLElement | null = null;
let fillToggle: (() => void) | null = null; // 鋪滿畫面的全螢幕（iPhone 用；播放框登記）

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
// 「長按畫面暫時 2 倍速」已移除（杜杜龍 2026-12-17）：倍數只有使用者在控制列選的那一個。
const rateNow = () => userRate;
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

/** 主播放器：決定「播放中／位置／結束」的那一個元件。 */
const active = (): HTMLMediaElement | null => (dual || ytBg ? audio : video);

/** 通知欄／鎖定畫面的播放狀態一律明確設定（不靠瀏覽器自己猜；杜杜龍 2026-12-04：縮小瀏覽器後通知欄看不到控制器）。 */
function setSessionState(st: "playing" | "paused") {
  try {
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = st;
  } catch {
    /* 沒有 Media Session 就算了 */
  }
}

/** 播完了：停在最後一格、收起讀取中的瓢蟲、播放鈕出現（再按一次＝從頭播）。 */
function finishPlay() {
  endedFlag = true;
  intent = false;
  setSessionState("paused");
  emit({ segmentEnded: true, playing: false, loading: false });
}
/**
 * 播到最後不到 1 秒卻停在「等資料」（有些影片檔的聲音比畫面短、或長度寫得比實際長，瀏覽器不會說「播完」）：
 * 等 1.5 秒還是不動，就當作播完，不要一直轉瓢蟲（杜杜龍 2026-12-23）。
 */
function endGuard(el: HTMLMediaElement) {
  const id = snap.loadId;
  const at = el.currentTime;
  if (!Number.isFinite(el.duration) || el.duration - at > 1) return;
  setTimeout(() => {
    if (snap.loadId !== id || el !== active() || el.ended || el.paused || !snap.loading || Math.abs(el.currentTime - at) > 0.05) return;
    el.pause();
    finishPlay();
  }, 1500);
}

function wire(el: HTMLMediaElement) {
  el.addEventListener("enterpictureinpicture", () => (pipActive = true));
  el.addEventListener("leavepictureinpicture", () => {
    pipActive = false;
  });
  const mine = () => el === active();
  el.addEventListener("play", () => {
    if (!mine()) return;
    intent = true;
    setSessionState("playing");
    emit({ playing: true });
    if (el.playbackRate !== rateNow()) el.playbackRate = rateNow(); // 部分瀏覽器換來源後會把倍數重設
    syncSlave(true);
  });
  el.addEventListener("pause", () => {
    if (!mine()) return;
    // 主播放器的任何暫停＝真的暫停（使用者、通知欄、來電…）；<video> 因為背景被瀏覽器暫停不算（它不是主播放器）。
    intent = false;
    setSessionState("paused");
    emit({ playing: false, loading: false });
    syncSlave();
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
  el.addEventListener("waiting", () => {
    if (!mine() || el.ended) return;
    emit({ loading: true });
    endGuard(el);
  });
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
  el.addEventListener("ended", () => mine() && finishPlay());
  el.addEventListener("error", () => {
    if (ytBg && el === audio) {
      // 背景聲音檔讀不到（例如網址過期）：放棄改播，回到畫面時 YouTube 從原本的秒數繼續
      ytBg = false;
      intent = false;
      emit({ playing: false, loading: false });
      return;
    }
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
  lockMediaSave(v); // 不給右鍵另存（杜杜龍 2026-12-16）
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
 * 畫面（<video>，靜音）跟著主播放器（<audio>）：對齊秒數、同步播放／暫停。
 * 頁面在背景時瀏覽器會暫停 <video>，這時不去動它（硬叫它播反而會被擋）；回到前景或在浮動小視窗裡再立刻對齊。
 * 差距超過 0.35 秒才校正（小誤差不處理，避免畫面一直跳）。
 */
let selfSlave = false; // 這個暫停／播放是我們自己下的指令，不是使用者在浮動視窗裡按的
function syncSlave(hard = false) {
  const v = video;
  const a = audio;
  if (!dual || !v || !a || !snap.track) return;
  if (document.hidden && document.pictureInPictureElement !== v) return;
  selfSlave = true;
  try {
    if (a.paused) {
      if (!v.paused) v.pause();
    } else if (v.paused && v.readyState >= 2) void v.play().catch(() => undefined);
    if (v.readyState >= 1 && (hard || Math.abs(v.currentTime - a.currentTime) > 0.35)) v.currentTime = a.currentTime + (a.paused ? 0 : 0.05);
  } finally {
    setTimeout(() => (selfSlave = false), 0);
  }
}
if (typeof window !== "undefined") setInterval(() => syncSlave(), 500);

function audioElement(): HTMLAudioElement {
  if (audio) return audio;
  const a = document.createElement("audio");
  a.preload = "auto";
  a.style.display = "none";
  document.body.appendChild(a);
  wire(a);
  a.addEventListener("seeked", () => syncSlave(true));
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

/**
 * Mux 的主清單把「聲音」和「畫面」分成兩條串流（#EXT-X-MEDIA:TYPE=AUDIO，各有高／中／低音質）。
 * 背景播放的關鍵（杜杜龍 2026-12-05）：聲音主播放器只載入「聲音那一條」，<audio> 裡就完全沒有影像軌，
 * 手機 Chrome 縮小時不會暫停它（載入整份主清單時 hls.js 會把影像也塞進 <audio>，縮小就被暫停、要手動按通知欄）。
 * 選「中」音質（約 130 kbps，講課聽起來清楚、一小時約 60 MB）；找不到（舊格式、聲音畫面混在一起）就回傳 null，退回整份主清單。
 */
async function audioRendition(master: string): Promise<string | null> {
  try {
    const res = await fetch(master);
    if (!res.ok) return null;
    const lines = (await res.text()).split(/\r?\n/).filter((l) => l.startsWith("#EXT-X-MEDIA:") && l.includes("TYPE=AUDIO") && l.includes('URI="'));
    const pick = lines.find((l) => /GROUP-ID="[^"]*-med-/.test(l)) ?? lines.find((l) => l.includes("DEFAULT=YES")) ?? lines[0];
    const uri = pick?.match(/URI="([^"]+)"/)?.[1];
    return uri ? new URL(uri, master).href : null;
  } catch {
    return null;
  }
}

/** 把來源接到某個媒體元素（HLS 用 hls.js），並從 startAt 秒開始。回傳 hls 實例。 */
function attach(el: HTMLMediaElement, t: Track, startAt: number, autoplay: boolean, keep: (h: HlsLike | null) => void, audioOnly = false) {
  if (restoreLoad === snap.loadId) autoplay = false; // 重新開啟時放回的影片：停在原本的秒數，等使用者按播放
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
      const h = new Hls({ startPosition: startAt || -1, startLevel: 0, capLevelToPlayerSize: !audioOnly, abrEwmaDefaultEstimate: 2_000_000, maxBufferLength: 20, backBufferLength: 20, maxBufferHole: 0.5, highBufferWatchdogPeriod: 1, nudgeMaxRetry: 6 });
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
      h.on(Hls.Events.MANIFEST_PARSED, () => {
        // 聲音專用的主播放器：只抓「純聲音」那一檔（有的話），沒有就固定最低畫質，不抓高畫質影像（省流量；畫面由另一個 <video> 負責）
        if (audioOnly) {
          const i = h.levels.findIndex((l) => !l.videoCodec && !!l.audioCodec);
          h.currentLevel = i >= 0 ? i : 0;
        }
        if (autoplay) tryPlay(el, myLoad); // 清單一解析好就開始播，不等 canplay
      });
      h.on(Hls.Events.MANIFEST_LOADED, () => mine() && perfMark("清單"));
      h.on(Hls.Events.LEVEL_LOADED, () => mine() && perfMark("畫質表"));
      h.on(Hls.Events.FRAG_LOADED, () => mine() && perfMark("首段"));
      h.on(Hls.Events.FRAG_BUFFERED, () => mine() && perfMark("放入緩衝"));
      h.loadSource(url);
      h.attachMedia(el);
      keep(h);
    });
  } else if (audioOnly && t.playback.kind === "video") {
    // 主畫面 App 的一般影片檔：聲音元件只放「純聲音」（安卓只准純聲音在背景播，杜杜龍 2026-12-21 縮小就暫停）；取不出聲音才直接放整個檔。
    void attachAdtsSource(el, url, () => snap.loadId === myLoad).then((ok) => {
      perfMark(ok ? "純聲音(自取)" : "整檔聲音");
      if (!ok && snap.loadId === myLoad) el.src = url;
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
  stopAdtsSource(el);
  if (el) {
    el.pause();
    el.removeAttribute("src");
    el.load();
  }
}

function teardownMedia() {
  detach(video, "video");
  detach(audio, "audio");
  if (coverUrl) URL.revokeObjectURL(coverUrl);
  coverUrl = null;
}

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
/**
 * YouTube 影片縮小畫面時改播聲音檔（杜杜龍 2026-12-16）：YouTube 內嵌影片在手機縮小瀏覽器後會被 YouTube 自己暫停，
 * 所以這支影片有「永久保存的聲音檔」（playback.bgAudio）時，縮小的那一刻把 YouTube 暫停，改由 <audio> 從同一秒接著播
 * （通知欄可以暫停、播放、拖時間）；回到畫面時再把 YouTube 跳到聲音播到的秒數接著播。
 * 只在手機、平板（觸控裝置）做：電腦縮小分頁時 YouTube 自己會繼續播。直播、沒有聲音檔的影片維持原本的做法（ytKeepPlaying）。
 */
const bgAudioOf = (t: Track | null) => (t && t.mode === "youtube" && t.playback.kind === "youtube" && t.playback.bgAudio ? resolveUrl(t.playback.bgAudio) : null);
const touchDevice = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0);
/** 載入 YouTube 影片時先把聲音檔接上（只讀檔頭，不下載整個檔），縮小時才能馬上接著播。 */
function prepareBgAudio(t: Track) {
  const url = bgAudioOf(t);
  if (!url || !touchDevice()) return;
  const a = audioElement();
  a.preload = "metadata";
  a.muted = false;
  a.src = url;
}
/** iPhone 規定聲音元件要在「使用者親手按」的當下播過一次，之後程式才能自己叫它播：使用者按播放時，靜音播一下馬上停。 */
// 記「哪一個聲音檔」解鎖過（換影片＝換聲音檔，瀏覽器會把它當成新的播放器，要再準備一次）。
let bgUnlocked = "";
function unlockBgAudio() {
  const a = audio;
  const src = a?.getAttribute("src") ?? "";
  if (!a || ytBg || !src || bgUnlocked === src || !bgAudioOf(snap.track)) return;
  a.muted = true;
  void a
    .play()
    .then(() => {
      if (ytBg) return; // 這時已經真的改用聲音檔了，不要把它停掉
      a.pause();
      bgUnlocked = src;
    })
    .catch(() => undefined)
    .finally(() => {
      a.muted = false;
    });
}
/** 「重新開啟時放回原本的影片」那一次載入的編號（不自動播放）。 */
let restoreLoad = -1;
/** YouTube 最近一次自己回報「暫停」的時間：安卓縮小瀏覽器時，YouTube 常常比「畫面被縮小」的通知更早把自己暫停（杜杜龍 2026-12-17 回報縮小後沒有聲音）。 */
let ytPausedAt = 0;
function ytToBackground(): boolean {
  const t = snap.track;
  const a = audio;
  // 剛剛（3 秒內）才被 YouTube 自己暫停、而且不是使用者按的暫停，也算「正在播」
  const wasPlaying = snap.playing || (Date.now() - ytPausedAt < 3000 && userPausedLoad !== snap.loadId);
  if (ytBg || !t || !a || !bgAudioOf(t) || !a.getAttribute("src") || !wasPlaying || !intent || ytLiveLoad === snap.loadId) return false;
  ytBg = true;
  ytCommand("pauseVideo");
  a.muted = false;
  try {
    a.currentTime = snap.position;
  } catch {
    /* 還沒讀到檔頭：播放後會再對一次 */
  }
  a.playbackRate = rateNow();
  setupSession(t);
  setSessionState("playing");
  const pos = snap.position;
  void a
    .play()
    .then(() => {
      if (ytBg && Math.abs(a.currentTime - pos) > 3) a.currentTime = pos;
    })
    .catch(() => {
      // 瀏覽器不准（多半是 iPhone 還沒親手按過播放）：退回原本的做法
      if (!ytBg) return;
      ytBg = false;
      emit({ playing: false, loading: false });
    });
  return true;
}
function ytToForeground() {
  const a = audio;
  if (!ytBg || !a) return;
  const pos = a.currentTime;
  const was = !a.paused;
  ytBg = false; // 先切回去：接下來 <audio> 的暫停事件就不算主播放器的暫停
  a.pause();
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
  ytWasPlayingOnHide = false;
  emit({ position: pos, playing: false, loading: was });
  ytCommand("seekTo", [pos, true]);
  if (was) {
    intent = true;
    ytCommand("playVideo");
    ytStopLoadingLater();
  } else ytCommand("pauseVideo");
}
/** 這個網頁是不是「裝到主畫面的 App」開的（不是一般瀏覽器分頁）。 */
const standaloneApp = (): boolean => {
  try {
    return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};
/** 縮小瀏覽器時，影片播放中就嘗試進入手機的浮動小視窗（杜杜龍 2026-11-25）；被拒絕（多半是手機沒開授權）就記下來，回來時教使用者開。 */
function tryAutoPip() {
  const t = snap.track;
  // 裝到主畫面的 App（安卓）不自動開浮動視窗（杜杜龍 2026-12-21 錄影：附件影片播放中縮小 App 再打開，整片白）：
  // 安卓從浮動視窗回到主畫面 App 時，系統常常交不出畫面（白畫面，要等自動重新載入才恢復）。瀏覽器分頁照舊自動開。
  if (standaloneApp()) return;
  if (dual) return; // Mux 影片（聲音由 <audio> 播）縮小時不開浮動視窗：自動開浮動視窗會讓靜音的畫面元件被暫停、牽動主播放器（杜杜龍 2026-12-05：縮小後要手動按播放）
  if (!t || t.mode !== "video" || !video || !intent || video.paused || !document.pictureInPictureEnabled) return;
  if (document.pictureInPictureElement === video) return;
  video.requestPictureInPicture().catch(() => pipBlocked());
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      tryAutoPip();
      if (!ytToBackground()) ytKeepPlaying();
    } else {
      ytToForeground();
      // 回到瀏覽器：影片還在系統浮動視窗（子母畫面）裡就收回頁面，否則畫面會一片黑、只剩「在子母畫面中播放」（杜杜龍 2026-12-04 回報）。
      if (video && document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => undefined);
      syncSlave(true); // 畫面（<video>）在背景被暫停，回來馬上對齊聲音的秒數
      void maybeShowPipHelp();
      if (ytWasPlayingOnHide && snap.track?.mode === "youtube" && !snap.playing) flashText("YouTube 影片縮小瀏覽器會被 YouTube 暫停，請按播放繼續");
      ytWasPlayingOnHide = false;
    }
  });
  // iOS Safari 切換 App 時比較常觸發 pagehide／pageshow
  window.addEventListener("pageshow", () => {
    if (document.hidden) return;
    ytToForeground();
    if (video && document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => undefined);
    syncSlave(true);
  });
}

// ---- 通知欄／鎖定畫面（Media Session）----
/**
 * 這一堂 Mux 影片的固定縮圖（和「縮圖」分頁同一張：管理者指定的秒數，沒指定＝開始時間＋20 秒（contract 的 autoFrameSecond）；杜杜龍 2026-12-10）。
 * 伺服器已經存好固定縮圖（t.frame）就直接用；還沒存好才向伺服器要那一秒的截圖。
 * 通知欄封面與影片黑邊的模糊背景共用；同一堂只問一次伺服器。
 */
const thumbCache = new Map<string, Promise<string | null>>();
export function lessonThumb(t: Track): Promise<string | null> {
  if (t.mode !== "video" || t.playback.kind !== "hls") return Promise.resolve(null);
  if (t.frame) return Promise.resolve(t.frame);
  const time = t.thumbSecond ?? (t as { aiSecond?: number }).aiSecond ?? autoFrameSecond(t.playback.start, t.playback.end);
  const k = `${t.key}|${time}`;
  let p = thumbCache.get(k);
  if (!p) {
    // 雲端頻道的檔案不是課程教材（乾淨世界影片也是串流），沒有這個網址可問，直接用它的封面圖。
    p = (t.courseId === "locker" ? Promise.resolve({ url: null }) : api<{ url: string | null }>("GET", `/courses/${t.courseId}/lessons/${t.lessonId}/thumb?time=${time}`))
      .then((r) => r.url)
      .catch(() => {
        thumbCache.delete(k); // 失敗不記住，下次再問
        return null;
      });
    thumbCache.set(k, p);
  }
  return p;
}
function artworkList(src: string | null): MediaImage[] {
  const abs = (u: string) => (/^(https?:|blob:|data:)/.test(u) ? u : `${location.origin}${u.startsWith("/") ? "" : "/"}${u}`);
  return [{ src: src ? abs(src) : `${location.origin}/icon-512.png?v=2` }];
}
/** 把這一堂的縮圖放上通知欄封面；管理者換了縮圖秒數時（request 偵測到）會再呼叫一次。 */
function applySessionThumb(t: Track) {
  if (!("mediaSession" in navigator)) return;
  void lessonThumb(t).then((url) => {
    if (!url || snap.track?.key !== t.key || snap.track.thumbSecond !== t.thumbSecond || snap.track.frame !== t.frame) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.subtitle, album: "寰宇行動大學", artwork: [{ src: url, sizes: "480x270", type: "image/jpeg" }] });
  });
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
  // Mux（dual）不註冊：瀏覽器看到這個動作會在縮小時自動把「靜音的畫面元件」開成浮動視窗，反而中斷聲音。
  if (t.mode === "video" && !(t.playback.kind === "hls")) set("enterpictureinpicture" as MediaSessionAction, () => engine.togglePip());
  else set("enterpictureinpicture" as MediaSessionAction, null);
  // Mux 影片：通知欄封面＝這一堂影片的縮圖（杜杜龍 2026-12-05：用 App 裡這支影片指定或預設的封面，不用課程 EDM）；
  // 這一堂有自己上傳的封面就用它（上面已設定）。拿到後固定不換。
  if (t.mode === "video" && t.playback.kind === "hls" && !t.ownArt) applySessionThumb(t);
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
    if (ytBg) return; // 目前由聲音檔出聲（縮小畫面中）：YouTube 這時回報的暫停、秒數都不採用
    let d: { event?: string; info?: { playerState?: number; currentTime?: number; duration?: number; videoData?: { isLive?: boolean; video_id?: string }; progressState?: { seekableEnd?: number; isAtLiveHead?: boolean } } | number };
    try {
      d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
    } catch {
      return;
    }
    const state = d.event === "onStateChange" ? (d.info as number) : d.event === "infoDelivery" && typeof d.info === "object" ? d.info?.playerState : undefined;
    if (state === 1) {
      // YouTube 自己開始播（自動播放、點影片本身）也算「想播放」，並先把背景聲音檔準備好（杜杜龍 2026-12-20：
      // 第一次縮小聲音就停了、要先按一次播放鈕，第二次縮小才會在背景接著播——原因是只有按我們的播放鈕才會設定這兩件事）。
      intent = true;
      if (!document.hidden) unlockBgAudio();
      emit({ playing: true, segmentEnded: false, loading: false });
      if (rateNow() !== 1) ytCommand("setPlaybackRate", [ytRate(rateNow())]);
    }
    else if (state === 3) emit({ loading: true }); // 緩衝中：播放鈕顯示小瓢蟲
    else if (state === 2) {
      ytPausedAt = Date.now();
      emit({ playing: false, loading: false });
      // 畫面已經縮小才收到 YouTube 的暫停：這時再改由聲音檔接著播
      if (document.hidden && ytToBackground()) return;
    }
    else if (state === 5 || state === -1) ytStopLoadingLater();
    else if (state === 0) emit({ playing: false, segmentEnded: true });
    if (d.event === "infoDelivery" && typeof d.info === "object") {
      ytLiveEdge(d.info);
      if (typeof d.info.currentTime === "number") emit({ position: d.info.currentTime });
      // 結束時間可以精準到「格」（杜杜龍 2026-12-13）：網址的 end 只能是整數秒，所以播到小數的結束點就自己停。
      const segEnd = snap.track ? segmentOf(snap.track).end : null;
      if (segEnd != null && typeof d.info.currentTime === "number" && d.info.currentTime >= segEnd - 0.02 && snap.playing && !snap.segmentEnded) {
        ytCommand("pauseVideo");
        emit({ playing: false, position: segEnd, segmentEnded: true });
      }
      if (typeof d.info.duration === "number" && d.info.duration > 0 && d.info.duration !== snap.duration) emit({ duration: d.info.duration });
    }
    if (state === 1 && !captionsOff) {
      captionsOff = true;
      ytCaptionsOff();
    }
  });
}

/**
 * YouTube 直播（杜杜龍 2026-12-12「放直播的連結，無法從直播當下播放，會變成從頭播放」）：
 * 我們換影片時一律帶起始秒數（續播記憶或這一堂的起點，常常是 0），直播被帶 0 秒就從直播的最開頭播。
 * 偵測到 YouTube 回報 videoData.isLive，就在這一次載入跳到直播最新的位置（progressState.seekableEnd）一次；
 * 之後使用者自己拉時間軸回看不再干涉（每次載入只跳一次）。已經在最新位置（isAtLiveHead）就不跳。
 */
let ytLiveLoad = -1; // 這一次載入（loadId）偵測到是直播
let ytLiveDone = -1; // 這一次載入已經跳到直播最新位置
function ytLiveEdge(info: { videoData?: { isLive?: boolean; video_id?: string }; progressState?: { seekableEnd?: number; isAtLiveHead?: boolean }; currentTime?: number }) {
  if (info.videoData) ytLiveLoad = info.videoData.isLive ? snap.loadId : ytLiveLoad === snap.loadId ? -1 : ytLiveLoad;
  // 時間軸改顯示「直播中」（杜杜龍 2026-12-22：直播的時間長度會一直變，顯示出來會誤導）；直播結束變一般影片就恢復。
  if (info.videoData && snap.live !== (ytLiveLoad === snap.loadId)) emit({ live: ytLiveLoad === snap.loadId });
  if (ytLiveLoad !== snap.loadId || ytLiveDone === snap.loadId) return;
  const ps = info.progressState;
  const edge = ps?.seekableEnd ?? 0;
  if (!ps || !(edge > 0)) return; // 還沒拿到直播的可播放範圍，等下一則
  ytLiveDone = snap.loadId;
  if (ps.isAtLiveHead || (typeof info.currentTime === "number" && edge - info.currentTime < 30)) return;
  ytCommand("seekTo", [edge, true]);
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
  /**
   * 鋪滿畫面的全螢幕（杜杜龍 2026-12-20：iPhone 按全螢幕鈕後逐字稿字幕、時間軸都不見）：iPhone Safari 不准網頁把「影片＋字幕＋控制列」整塊全螢幕，
   * 以前改用 iPhone 系統播放器（webkitEnterFullscreen），我們疊在上面的字幕與控制列就全部消失。現在由播放框（player-layer）登記「鋪滿整個畫面」，
   * 瀏覽器不支援整塊全螢幕時改走它，字幕、時間軸、倒退快轉都保留。
   */
  setFillToggle(fn: (() => void) | null) {
    fillToggle = fn;
  },
  canFullscreen: () => {
    if (typeof document === "undefined" || !snap.track) return false;
    if (document.fullscreenEnabled && fsTarget) return true;
    if (fillToggle && snap.track.mode !== "audio") return true;
    // iPhone Safari 只允許 <video> 全螢幕（YouTube 的 iframe 不行）。
    return snap.track.mode === "video" && !!video && typeof (video as unknown as { webkitEnterFullscreen?: unknown }).webkitEnterFullscreen === "function";
  },
  /** 浮動小視窗（子母畫面）：控制列的按鈕已移除（杜杜龍 2026-12-18）；這兩個只給「縮小瀏覽器時系統自動浮出」與迷你播放器判斷用。 */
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
      // 但原始檔是直式的影片（高比寬大），全螢幕也維持直式（杜杜龍 2026-12-20）。
      // YouTube 量不到影片尺寸：改用縮圖判斷畫面比例（ui/soft-backdrop 的 ytAspect；同日杜杜龍回報直式拍攝的 YouTube 全螢幕變橫式）。
      const pb = snap.track?.playback;
      const ytId = snap.track?.mode === "youtube" && pb?.kind === "youtube" ? pb.videoId : null;
      const tallNow = snap.track?.mode === "video" && !!video && video.videoHeight > video.videoWidth;
      return void fsTarget
        .requestFullscreen()
        .then(async () => {
          const tall = tallNow || (ytId ? (await ytAspect(ytId)) < 1 : false);
          await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.(tall ? "portrait" : "landscape")?.catch(() => undefined);
        })
        .catch(() => undefined);
    }
    if (fillToggle) return void fillToggle(); // iPhone：鋪滿整個畫面（保留字幕與控制列），不交給系統播放器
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
      // 管理者在播放中換了縮圖秒數：通知欄封面馬上換成新的那一格（杜杜龍 2026-12-06）
      if (snap.track.thumbSecond !== t.thumbSecond || snap.track.frame !== t.frame) {
        emit({ track: { ...snap.track, thumbSecond: t.thumbSecond, frame: t.frame } });
        if (t.mode === "video" && t.playback.kind === "hls" && !t.ownArt) applySessionThumb(t);
      }
      if (snap.track.artwork !== t.artwork || snap.track.ownArt !== t.ownArt) emit({ track: { ...snap.track, artwork: t.artwork, ownArt: t.ownArt }, artworkUrl: t.artwork });
      // 播放中才換了分享者大頭照或教材封面：小圓圖馬上跟著換（杜杜龍 2026-12-11）
      if ((snap.track.faces ?? []).join() !== (t.faces ?? []).join() || (snap.track.cover ?? null) !== (t.cover ?? null)) emit({ track: { ...snap.track, faces: t.faces, cover: t.cover } });
      // 背景聲音檔晚一步才拿到（逐字稿剛做好、頁面先用舊資料畫出來；杜杜龍 2026-12-20 回報雲頻道 YouTube 縮小沒有接著播）：補進播放軌並先接上。
      const nb = t.playback.kind === "youtube" ? t.playback.bgAudio : undefined;
      const ob = snap.track.playback.kind === "youtube" ? snap.track.playback.bgAudio : undefined;
      if (nb && nb !== ob && snap.track.playback.kind === "youtube" && !ytBg) {
        emit({ track: { ...snap.track, playback: { ...snap.track.playback, bgAudio: nb } } });
        prepareBgAudio(snap.track);
        if (snap.playing && !document.hidden) unlockBgAudio(); // 聲音檔晚到：正在播就馬上準備好，第一次縮小就能接著播
      }
      return true;
    }
    ++_requestSeq; // 切換影片不再詢問（杜杜龍 2026-11-25），直接換
    engine.load(t);
    return true;
  },
  /**
   * 縮小 App 後被系統回收、重新開啟時放回原本的影片（杜杜龍 2026-12-20）：停在原本的秒數、不自動播放，按播放就接著看。
   * 小視窗／小圓圖的狀態也照原本的。
   */
  restore(t: Track, position: number, collapsed: boolean) {
    if (snap.track) return;
    restoreLoad = snap.loadId + 1;
    const pb = { ...t.playback, resumeAt: position } as Track["playback"];
    engine.load({ ...t, playback: pb });
    emit({ position, loading: false, ...(collapsed ? { collapsed: true } : {}) });
  },
  /** 這一次載入是「重新開啟時放回原本的影片」：不自動播放（YouTube 嵌入網址也不帶自動播放）。 */
  restoring: () => restoreLoad === snap.loadId,
  load(t: Track) {
    teardownMedia();
    dual = false;
    ytBg = false;
    if (audio) audio.preload = "auto";
    endedFlag = false;
    intent = false; // 等真的開始播放（play 事件）才算「想播放」
    emit({ rate: userRate, track: t, playing: false, position: segmentOf(t).start, duration: 0, loading: true, error: null, segmentEnded: false, collapsed: consumeKeepMini(), artworkUrl: t.artwork, loadId: snap.loadId + 1, live: false });
    if (t.mode !== "youtube") {
      // 雙軌（聲音由 <audio> 播、畫面跟著）：Mux 一律；裝到主畫面的 App 連一般影片檔（上傳的附件影片）也用，
      // 縮小 App 時瀏覽器會暫停 <video>，但 <audio> 可以在背景繼續播（杜杜龍 2026-12-21：主畫面 App 不再自動開浮動視窗後，縮小就暫停）。
      dual = t.mode === "video" && (t.playback.kind === "hls" || standaloneApp());
      const v = element();
      v.muted = dual; // 兩個元件同時存在時，聲音只由 <audio> 出
      // Mux：畫面元件不要被瀏覽器自動變成浮動視窗；其他影片維持原本行為
      (v as unknown as { autoPictureInPicture?: boolean }).autoPictureInPicture = !dual;
      if (dual) v.removeAttribute("autopictureinpicture");
      else v.setAttribute("autopictureinpicture", "");
      if (dual) {
        const myLoad = snap.loadId;
        const master = urlOf(t);
        // 主播放器：聲音（只載入純聲音串流；找不到才用整份主清單）
        void (t.playback.kind === "hls" ? audioRendition(master) : Promise.resolve(null)).then((url) => {
          if (snap.loadId !== myLoad) return;
          perfMark(url ? "純聲音串流" : "無純聲音串流");
          attach(audioElement(), url && t.playback.kind === "hls" ? { ...t, playback: { ...t.playback, url } } : t, resumeOf(t), true, (h) => (hlsAudio = h), true);
        });
        attach(v, t, resumeOf(t), false, (h) => (hlsVideo = h)); // 畫面：不自己播，由 syncSlave 跟著主播放器
      } else attach(v, t, resumeOf(t), true, (h) => (hlsVideo = h));
      applyRate();
      setupSession(t);
    } else {
      ytStopLoadingLater();
      if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
      prepareBgAudio(t);
    }
  },
  play() {
    intent = true;
    userPausedLoad = -1; // 使用者又按了播放：之前的「使用者暫停」記號作廢（否則起播重試會被它擋住）
    if (ytBg) return void audio?.play().catch(() => undefined);
    if (snap.track?.mode === "youtube") {
      unlockBgAudio();
      ytCommand("playVideo");
      if (!snap.playing) {
        emit({ loading: true });
        ytStopLoadingLater();
      }
      // App 內建瀏覽器（例如 LINE）不准程式代按播放，而影片上的點擊一律封鎖：1.5 秒後還沒開始，提示改用系統瀏覽器開啟。
      const id = snap.loadId;
      setTimeout(() => {
        if (snap.track?.mode === "youtube" && snap.loadId === id && !snap.playing && intent) inAppBrowser() && flashText("這個瀏覽器無法播放，請改用手機的瀏覽器開啟");
      }, 1500);
    } else void active()?.play().catch(() => undefined);
  },
  pause() {
    intent = false;
    userPausedLoad = snap.loadId;
    if (snap.track?.mode === "youtube" && !ytBg) ytCommand("pauseVideo");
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
    if (t.mode === "youtube" && !ytBg) ytCommand("seekTo", [to, true]);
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
    ytBg = false;
    teardownMedia();
    endedFlag = false;
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
    emit({ ...EMPTY, slotKey: snap.slotKey, rate: userRate, loadId: snap.loadId + 1 }); // 編號只增不減：舊的非同步回呼一律作廢
  },
  /** 切換到下一個倍數（1 → 1.2 → 1.5 → 1.8 → 2 → 1）。 */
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
