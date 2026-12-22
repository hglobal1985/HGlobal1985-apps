import { dumpApiCache, hydrateApiCache } from "@/api/client";
import { engine } from "@/features/player/engine.web";
import type { Track } from "@/features/player/engine.types";

/**
 * 縮小 App 再回來，停在原本的地方（杜杜龍 2026-12-20 安卓實測：裝到桌面的 App 縮小去做別的事，回來整頁重新讀取、從頭開始，
 * 影片也不見了）。
 *
 * 原因：手機記憶體不夠時，系統會把背景的網頁「回收」，回來時瀏覽器只能重新開一次同一個網址（這不是我們的程式在重新整理）。
 * 做法：每次縮小（畫面被蓋住）時把「現在的樣子」存進這個分頁的暫存（sessionStorage，關掉 App 就清掉；不碰登入憑證）：
 * 1. 最近用過的資料（最多約 2.5MB）→ 重新開啟時先放回快取，畫面直接用上次的內容顯示，不出現讀取動畫；背景照常抓最新的。
 * 2. 每個可捲動區塊捲到哪裡 → 內容畫出來後捲回原位（最多等 6 秒）。
 * 3. 正在看的影片、聲音檔、播到第幾秒、是不是小視窗 → 放回播放器，停在原本的秒數，按播放就接著看（不自動播放）。
 *
 * 長期記憶（杜杜龍 2026-12-20 錄影回報＋指示「不管縮小過多久，回來都要是縮小時那一頁的相同位置跟狀態」）：
 * 安卓常常不是「回收」而是整個重新開啟 App——從主畫面圖示開啟一律進首頁，分頁暫存也跟著不見，所以上面那套對不上。
 * 現在另外存一份長期的（localStorage `hg-resume-app`：網址、捲動位置、播放器；很小，沒有期限）＋資料快取存 IndexedDB。
 * 裝到主畫面的 App 從首頁全新開啟時：有長期記憶就直接換到縮小時那一頁（首頁留在上一頁，按返回會回首頁），再放回位置與播放器。
 * 只有主畫面 App 這樣做；一般瀏覽器分頁、別人分享的連結照網址開。
 *
 * 分頁暫存那一份只在「同一個網址、12 小時內」而且是被回收後重新開啟（或重新整理）時才放回；下拉重新整理會先清掉，拿到的一定是全新的。
 */
const KEY = "hg-resume";
const LONG_KEY = "hg-resume-app";
const IDB = "hg-resume-cache";
const MAX_AGE = 12 * 3600_000;
const CACHE_BUDGET = 2_500_000;

/**
 * 這份資料是哪一版程式存的（打包後的主程式檔名，每一版都不同）。**換了新版（上線、進出預覽版）就不放回舊資料**：
 * 舊資料可能少了新畫面要用的欄位，一放回去整頁當掉，按重新載入又放回同一份，永遠打不開（杜杜龍 2026-12-22 回報「聲音檔」頁）。
 */
const BUILD = typeof document === "undefined" ? "" : (/entry-[\w]+/.exec(Array.from(document.scripts, (x) => x.src).join(" "))?.[0] ?? "");

type Scroll = { p: string; top: number; left: number };
type Snap = { build?: string; at: number; href: string; cache: [string, string][]; scroll: Scroll[]; winY: number; player: { track: Track; position: number; collapsed: boolean } | null };

/** 元素在畫面結構裡的位置（從 body 往下每一層是第幾個子元素），同一頁重新畫出來時位置一樣。 */
function pathOf(el: Element): string {
  const parts: number[] = [];
  let cur: Element | null = el;
  while (cur && cur !== document.body && cur.parentElement) {
    parts.push(Array.prototype.indexOf.call(cur.parentElement.children, cur));
    cur = cur.parentElement;
  }
  return parts.reverse().join(".");
}
function byPath(p: string): Element | null {
  let cur: Element | null = document.body;
  for (const i of p ? p.split(".") : []) {
    cur = cur?.children[Number(i)] ?? null;
    if (!cur) return null;
  }
  return cur;
}

let skipSave = false;
function save() {
  if (skipSave) return;
  try {
    const scroll: Scroll[] = [];
    document.querySelectorAll("div").forEach((el) => {
      if (el.scrollTop > 0 || el.scrollLeft > 0) scroll.push({ p: pathOf(el), top: el.scrollTop, left: el.scrollLeft });
    });
    const s = engine.getSnapshot();
    const t = s.track;
    const snap: Snap = {
      build: BUILD,
      at: Date.now(),
      href: location.pathname + location.search,
      cache: dumpApiCache(CACHE_BUDGET),
      scroll: scroll.slice(0, 40),
      winY: window.scrollY,
      player: t ? { track: t, position: s.position, collapsed: s.collapsed } : null,
    };
    try {
      // 長期那一份只有主畫面 App 才存（瀏覽器分頁不存，免得影響之後裝到主畫面的 App）：不含資料快取（太大，改存 IndexedDB）
      if (standalone()) {
        localStorage.setItem(LONG_KEY, JSON.stringify({ ...snap, cache: [] }));
        idbPut(snap.cache);
      }
    } catch {
      /* 空間不夠：只是下次回不到原位 */
    }
    let json = JSON.stringify(snap);
    // 太大存不進去：先拿掉一半的資料再試
    try {
      sessionStorage.setItem(KEY, json);
    } catch {
      snap.cache = snap.cache.slice(Math.floor(snap.cache.length / 2));
      json = JSON.stringify(snap);
      sessionStorage.setItem(KEY, json);
    }
  } catch {
    /* 存不了就算了，下次照常重新讀取 */
  }
}

function idbOpen(cb: (db: IDBDatabase) => void) {
  try {
    const open = indexedDB.open(IDB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onsuccess = () => {
      try {
        cb(open.result);
      } catch {
        /* 沒關係 */
      }
    };
  } catch {
    /* 沒有 IndexedDB */
  }
}
function idbPut(cache: [string, string][]) {
  idbOpen((db) => db.transaction("kv", "readwrite").objectStore("kv").put({ build: BUILD, cache }, "cache"));
}
function idbHydrate() {
  idbOpen((db) => {
    const rq = db.transaction("kv", "readonly").objectStore("kv").get("cache");
    rq.onsuccess = () => {
      const r = rq.result as { build?: string; cache?: [string, string][] } | undefined;
      if (r?.build === BUILD && Array.isArray(r.cache)) hydrateApiCache(r.cache);
    };
  });
}

/** 下拉重新整理、手動按重新載入前呼叫：這次要全新的，不要放回舊的樣子。 */
export function forgetResume() {
  skipSave = true; // 重新載入時網頁會先觸發「離開」：不可以又把舊的樣子存回去
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* 沒有 sessionStorage */
  }
}

function reopened(): boolean {
  const d = document as Document & { wasDiscarded?: boolean };
  if (d.wasDiscarded) return true;
  const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload" || nav?.type === "back_forward";
}

function restoreScroll(list: Scroll[], winY: number) {
  const left = new Map(list.map((x) => [x.p, x]));
  const t0 = Date.now();
  let userMoved = false;
  const stop = () => (userMoved = true);
  window.addEventListener("touchstart", stop, { once: true, passive: true });
  window.addEventListener("wheel", stop, { once: true, passive: true });
  const tick = () => {
    if (userMoved) return;
    for (const [p, x] of left) {
      const el = byPath(p) as HTMLElement | null;
      if (!el) continue;
      if (el.scrollHeight - el.clientHeight >= x.top - 2 && el.scrollWidth - el.clientWidth >= x.left - 2) {
        el.scrollTop = x.top;
        el.scrollLeft = x.left;
        left.delete(p);
      }
    }
    if (winY && document.documentElement.scrollHeight - innerHeight >= winY) {
      window.scrollTo(0, winY);
      winY = 0;
    }
    if ((left.size || winY) && Date.now() - t0 < 6000) setTimeout(tick, 150);
  };
  setTimeout(tick, 50);
}

function readSnap(store: Storage, key: string): Snap | null {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as Snap) : null;
  } catch {
    return null;
  }
}
const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function apply(snap: Snap) {
  restoreScroll(snap.scroll ?? [], snap.winY ?? 0);
  const pl = snap.player;
  // 播放器的畫面元件掛好之後再放回（等第一個畫面畫出來）
  if (pl?.track) setTimeout(() => engine.restore(pl.track, pl.position, pl.collapsed), 300);
}

function boot() {
  if (typeof window === "undefined" || typeof sessionStorage === "undefined") return;
  const here = location.pathname + location.search;
  const snap = readSnap(sessionStorage, KEY);
  if (snap && Date.now() - snap.at < MAX_AGE && snap.href === here && reopened()) {
    if (snap.build === BUILD) hydrateApiCache(snap.cache ?? []);
    apply(snap);
  } else if (standalone()) {
    // 主畫面 App 全新開啟（不是重新整理、不是上一頁）：用長期記憶回到縮小時那一頁
    const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const long = readSnap(localStorage, LONG_KEY);
    const fresh = !nav || nav.type === "navigate";
    // 從首頁換到縮小時那一頁，是網頁最開頭的小程式做的（apps/launch/scripts/embed-static.mjs 的 hg-resume-go：
    // 要早於路由讀網址，在這裡才換會被路由改回首頁）。這裡只負責換好之後放回資料、位置與播放器。
    if (long && fresh && long.href === here) {
      idbHydrate();
      apply(long);
    }
  }
  listen();
}
function listen() {
  document.addEventListener("visibilitychange", () => (document.visibilityState === "hidden" ? save() : watchResume()));
  window.addEventListener("pagehide", save);
}

/**
 * 縮小後第一次回來整片白、點了沒反應（杜杜龍 2026-12-20 安卓主畫面 App 實測：要再縮小、再打開一次才正常）。
 * 白畫面時網頁的程式其實還在跑，只是畫面不再更新（手機系統沒有把新畫面交給瀏覽器）：
 * 1. 回來的那一刻先輕輕「碰一下」整頁（透明度 0.999 → 1），逼瀏覽器重畫一次；
 * 2. 2 秒內畫面都沒有更新（requestAnimationFrame 沒有被叫到）＝卡住了：再碰一次；再 1.5 秒還是卡住就自動重新載入，
 *    重新載入前先存好「現在的樣子」，所以會回到同一頁、同一個位置、同一支影片的秒數（同一分鐘最多自動重載一次，不會一直重載）。
 * 3. 回來後畫面超過 1.5 秒才更新、或卡住，都送一則錯誤回報（只記時間與頁面，不記會員身分），方便追查。
 */
const STALL_KEY = "hg-resume-stall";
function nudgePaint() {
  const r = document.documentElement;
  r.style.opacity = "0.999";
  setTimeout(() => (r.style.opacity = ""), 60);
}
function reportResume(kind: string, ms: number) {
  try {
    const body = JSON.stringify({ kind, message: `回到畫面後 ${ms} 毫秒才有畫面`, page: location.pathname, platform: "web", ua: navigator.userAgent.slice(0, 200), extra: standalone() ? "主畫面 App" : "瀏覽器" });
    navigator.sendBeacon?.("/api/v2/client-errors", new Blob([body], { type: "application/json" }));
  } catch {
    /* 回報不了就算了 */
  }
}
function watchResume() {
  const shown = Date.now();
  let framed = false;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      framed = true;
      const ms = Date.now() - shown;
      if (ms > 1500) reportResume("resume_slow", ms);
    }),
  );
  nudgePaint();
  setTimeout(() => {
    if (framed || document.hidden) return;
    nudgePaint();
    setTimeout(() => {
      if (framed || document.hidden) return;
      reportResume("resume_stall", Date.now() - shown);
      let last = 0;
      try {
        last = Number(sessionStorage.getItem(STALL_KEY) ?? 0);
        sessionStorage.setItem(STALL_KEY, String(Date.now()));
      } catch {
        /* 沒有 sessionStorage */
      }
      if (Date.now() - last < 60_000) return;
      save();
      location.reload();
    }, 1500);
  }, 2000);
}
boot();
