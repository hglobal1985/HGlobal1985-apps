/**
 * 網頁最開頭的小程式：在瀏覽器畫出第一個畫面之前就要決定好的事。愈小愈好，不引用別的檔案。
 *  ① 橫著拿或電腦：版面改成左邊影片、右邊文字（html.w）。
 *  ② 簡單畫面：字放大幾倍（--fs）。
 *  ③ 加到主畫面：已登入的人帶上通行證，主畫面 App 第一次打開就是登入的（杜杜龍 2026-12-19）。
 *  ④ 主畫面 App 重新打開時，回到縮小前那一頁（杜杜龍 2026-12-20）。
 */
const root = document.documentElement;
const alone = (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
const read = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};

// ④ 只有「從圖示全新打開首頁」才回去；重新整理、上一頁不算。
const last = alone && location.pathname === "/" && /^(\?t=[^&]*)?$/.test(location.search) ? read<{ href?: string }>("hg-resume-app")?.href : null;
const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
if (last && /^\/[^/\\]/.test(last) && (!nav || nav.type === "navigate") && !location.search) location.replace(last);

// ① 不可以直接拿寬比高：鍵盤打開時 iPhone 的高度會變矮，直拿會被當成橫拿。
const turn = () => {
  const phone = /iPhone|iPod/.test(navigator.userAgent);
  const kind = (screen as { orientation?: { type?: string } }).orientation?.type;
  const deg = (window as { orientation?: number }).orientation;
  const flat = phone && (kind || typeof deg === "number") ? (kind ? kind.startsWith("landscape") : Math.abs(deg!) === 90) : matchMedia("(orientation: landscape)").matches;
  root.classList.toggle("w", flat && innerWidth >= 560);
};
turn();
addEventListener("resize", turn);
addEventListener("orientationchange", turn);

// ② 舊網站的「至尊模式」沿用成「簡單畫面」。
const prefs = read<{ simple?: boolean; size?: number }>("hg:prefs:v1");
const elder = prefs ? null : read<{ on?: boolean; size?: number }>("elder-mode:v1");
const big = (prefs?.simple ?? elder?.on) === true ? Number(prefs?.size ?? elder?.size ?? 1.5) : 1;
if (big > 1) root.style.setProperty("--big", String(Math.min(2.2, big)));

// ③ 主畫面 App 自己不帶通行證。
const pass = alone ? null : read<{ code?: string; at?: number }>("hglobal.learn.install-pass");
const mf = document.createElement("link");
mf.rel = "manifest";
mf.href = `/manifest.webmanifest${pass?.code && /^[\w.-]{8,200}$/.test(pass.code) && Date.now() - (pass.at ?? 0) < 72e6 ? `?t=${encodeURIComponent(pass.code)}` : ""}`;
document.head.append(mf);
export {};
