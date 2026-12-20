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
 * 只在「同一個網址、12 小時內」而且是被回收後重新開啟（或重新整理）時才放回；下拉重新整理會先清掉，拿到的一定是全新的。
 */
const KEY = "hg-resume";
const MAX_AGE = 12 * 3600_000;
const CACHE_BUDGET = 2_500_000;

type Scroll = { p: string; top: number; left: number };
type Snap = { at: number; href: string; cache: [string, string][]; scroll: Scroll[]; winY: number; player: { track: Track; position: number; collapsed: boolean } | null };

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

function save() {
  try {
    const scroll: Scroll[] = [];
    document.querySelectorAll("div").forEach((el) => {
      if (el.scrollTop > 0 || el.scrollLeft > 0) scroll.push({ p: pathOf(el), top: el.scrollTop, left: el.scrollLeft });
    });
    const s = engine.getSnapshot();
    const t = s.track;
    const snap: Snap = {
      at: Date.now(),
      href: location.pathname + location.search,
      cache: dumpApiCache(CACHE_BUDGET),
      scroll: scroll.slice(0, 40),
      winY: window.scrollY,
      player: t ? { track: t, position: s.position, collapsed: s.collapsed } : null,
    };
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

/** 下拉重新整理、手動按重新載入前呼叫：這次要全新的，不要放回舊的樣子。 */
export function forgetResume() {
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

function boot() {
  if (typeof window === "undefined" || typeof sessionStorage === "undefined") return;
  let snap: Snap | null = null;
  try {
    const raw = sessionStorage.getItem(KEY);
    snap = raw ? (JSON.parse(raw) as Snap) : null;
  } catch {
    snap = null;
  }
  if (snap && Date.now() - snap.at < MAX_AGE && snap.href === location.pathname + location.search && reopened()) {
    hydrateApiCache(snap.cache ?? []);
    restoreScroll(snap.scroll ?? [], snap.winY ?? 0);
    const pl = snap.player;
    // 播放器的畫面元件掛好之後再放回（等第一個畫面畫出來）
    if (pl?.track) setTimeout(() => engine.restore(pl.track, pl.position, pl.collapsed), 300);
  }
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && save());
  window.addEventListener("pagehide", save);
}
boot();
