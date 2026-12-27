/**
 * 網頁最開頭的小程式：在瀏覽器畫出第一個畫面之前就要決定好的事。愈小愈好。
 *  ① 版面：橫著的（html.w）、分頁列放左邊（html.s）、深色（html.d）。
 *  ② 字、按鈕、間距放大幾倍（平板、簡單畫面、跟著手機字體），和 App 用同一支計算，接手時不會跳；簡單畫面另外放 html.e，字很大放 html.b。
 *  ③ 加到主畫面：已登入的人帶上通行證，主畫面 App 第一次打開就是登入的（杜杜龍 2026-12-19）。
 *  ④ 主畫面 App 重新打開時，回到縮小前那一頁（杜杜龍 2026-12-20）。
 *  ⑤ 安卓的「可以安裝」只通知一次，來得比 App 早：先收著，App 的 shell/install 再拿去用。
 *  ⑥ 舊版網站的登入還在、正要換成新的：伺服器還不知道他是誰，記 html.o，先畫的內容就不放「登入」（和 App 的 decide() 同一條規則）。
 *  ⑧ 節日佈景：現在輪到哪一款、他有沒有自己切回去，決定 <html data-skin>；先畫的外框一開始就是那個顏色。
 *  ⑨ 手機最上面那一條（瀏覽器的工具列、桌面 App 的狀態列）換成主選單的顏色。
 *  ⑩ 外框的工具列：最右邊的靜音鈕現在是不是靜音（html.q）；標題放不下時自己排一行（和 App 的 TopBar 同一支計算）。
 *  ⑦ 舊手機少的功能先補上（patch.ts），後面的舞台和 App 才跑得動。
 */
import { barFit } from "../../../../packages/kit/src/theme/bar-fit.ts";
import { fitOf, isBig, navFit } from "../../../../packages/kit/src/theme/fit.ts";
import { type Run, skinFor } from "../../../../packages/shared/src/festival.ts";
import { hearLook } from "./look.ts";
import { patch } from "./patch.ts";

patch();
hearLook();

const root = document.documentElement;
const alone = (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
const read = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};

// ⑥ 會員中心說過已經登出的那一份不算（packages/kit/src/session/old.web.ts）。
try {
  const old = localStorage.getItem("hglobal.learn.refresh");
  root.classList.toggle("o", !!old && localStorage.getItem("hg:old-login-dead") !== old.slice(-12));
} catch {
  /* 讀不到就當沒有 */
}

// 主畫面圖示的網址後面永遠帶著第一次的通行證（/?t=…）：已經用過了，網址換乾淨，複製給別人才不會帶出去。
if (/^\?t=[\w-]{43}$/.test(location.search)) history.replaceState(null, "", location.pathname);
// ④ 只有「從圖示全新打開首頁」才回去；重新整理、上一頁不算。先留一筆首頁在後面，按上一頁回得來。
const last = alone && location.pathname === "/" && !location.search ? read<{ href?: string }>("hg-resume-app")?.href : null;
const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
if (last && /^\/[^/\\]/.test(last) && (!nav || nav.type === "navigate")) {
  history.pushState({ hgPos: 1 }, "", last);
  location.reload();
}

// ① 不可以直接拿寬比高：鍵盤打開時 iPhone 的高度會變矮，直拿會被當成橫拿。
type Prefs = { mode?: string; simple?: boolean; size?: number; follow?: boolean; sound?: boolean; music?: boolean; away?: unknown };
const prefs = read<Prefs>("hg:prefs:v1");
const night = matchMedia("(prefers-color-scheme: dark)");
const turn = () => {
  const phone = /iPhone|iPod/.test(navigator.userAgent);
  const kind = (screen as { orientation?: { type?: string } }).orientation?.type;
  const deg = (window as { orientation?: number }).orientation;
  const flat = phone && (kind || typeof deg === "number") ? (kind ? kind.startsWith("landscape") : Math.abs(deg!) === 90) : matchMedia("(orientation: landscape)").matches;
  root.classList.toggle("w", flat && innerWidth >= 560);
  root.classList.toggle("s", innerWidth >= 900 && innerHeight >= 520);
  root.classList.toggle("d", prefs?.mode === "dark" || (prefs?.mode !== "light" && night.matches));
};
turn();
for (const k of ["resize", "orientationchange"]) addEventListener(k, turn);
/** ⑨ 手機最上面那一條和主選單同色（packages/skins/strip.ts）；App 打開以後由它的外框接手。 */
const strip = () => {
  const color = getComputedStyle(root).getPropertyValue("--strip").trim();
  if (color) document.querySelector("meta[name=theme-color]")?.setAttribute("content", color);
};
night.addEventListener?.("change", () => {
  turn();
  strip();
});

// ⑧ 時間用手機的：存在手機裡的舊頁，過了節也會自己換回來。也存一份給「沒有網路」那一頁用（apps/learn/src/shell/down.ts）。
try {
  const fest = root.dataset.fest;
  if (fest) localStorage.setItem("hg:fest", fest);
  else localStorage.removeItem("hg:fest");
  const skin = skinFor(JSON.parse(root.dataset.fest ?? "[]") as Run[], Array.isArray(prefs?.away) ? (prefs.away as string[]) : [], Date.now());
  if (skin !== "classic") root.dataset.skin = skin;
} catch {
  /* 看不懂就照平常的 */
}
strip();

// ② 舊網站的「至尊模式」沿用成「簡單畫面」。
const elder = prefs ? null : read<{ on?: boolean; size?: number; followSystem?: boolean }>("elder-mode:v1");
const follow = (prefs ? prefs.follow : elder?.followSystem) !== false;
const touch = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
/** iPhone、iPad 量得到系統字體（標準是 17）；其他瀏覽器量不到就當 1。 */
const system = (): number => {
  if (!follow || !CSS.supports("font", "-apple-system-body")) return 1;
  const e = document.createElement("span");
  e.style.cssText = "font:-apple-system-body;position:absolute";
  root.append(e);
  const px = parseFloat(getComputedStyle(e).fontSize);
  e.remove();
  return px > 1 ? px / 17 : 1;
};
const simple = (prefs?.simple ?? elder?.on) === true;
root.classList.toggle("e", simple);
const tablet = touch && Math.min(screen.width, screen.height) >= 600;
const fit = fitOf({ tablet, simple, size: Number(prefs ? prefs.size : elder?.on ? (elder.size ?? 1.5) : 1), follow, system: system() });
const big = isBig(fit, tablet);
root.classList.toggle("b", big);
// 主選單自己的倍數：電腦整排放大，平板和電腦上的小東西（帽子、返回箭頭、數字）再大一點。和 App 的 theme/nav-fit.ts 同一支計算。
const menu = navFit(fit, tablet, !touch || matchMedia("(hover: hover) and (pointer: fine)").matches);
for (const [k, v] of [["--tx", fit.text], ["--ui", fit.ui], ["--sp", fit.space], ["--nb", menu.bar], ["--nt", menu.text], ["--np", menu.pin]] as const) if (v !== 1) root.style.setProperty(k, String(v));

// ⑩ 工具列寫進網頁、還沒畫到螢幕上的那一刻，量標題分到多寬。
root.classList.toggle("q", prefs?.sound === false && prefs.music === false);
const bar = () => {
  const h = document.querySelector<HTMLElement>(".sh header h1");
  if (!h) return document.readyState === "loading" ? void requestAnimationFrame(bar) : undefined;
  const { below, fixed } = barFit(h.firstChild?.textContent ?? "", h.offsetWidth, fit.text, big);
  h.parentElement!.classList.toggle("tw", below);
  if (fixed) h.style.cssText = "font-size:22px;line-height:25px";
};
requestAnimationFrame(bar);

// ⑤
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  (window as { hgInstall?: Event }).hgInstall = e;
  dispatchEvent(new Event("hg-install"));
});

// ③ 主畫面 App 自己不帶通行證。
const pass = alone ? null : read<{ code?: string; at?: number }>("hglobal.learn.install-pass");
const mf = document.createElement("link");
mf.rel = "manifest";
mf.href = `/manifest.webmanifest${pass?.code && /^[\w.-]{8,200}$/.test(pass.code) && Date.now() - (pass.at ?? 0) < 72e6 ? `?t=${encodeURIComponent(pass.code)}` : ""}`;
document.head.append(mf);
