import { inAppOf } from "../../../../../packages/server-shared/src/in-app-ua.ts";
import { openInSystemBrowser } from "../../../../../packages/ui/src/lib/open-system-browser.ts";
import { DARK, flowColor, glowOf, LIGHT, shineOf, TEXT } from "../../ui/brand-title-colors.ts";
import { artOf, type Layer } from "./art.ts";
import { BRAND_LOGO } from "./brand-assets.ts";
import { DOOR, DOOR_TOP } from "./door.ts";
import { GARDENS, pickGarden } from "./gardens.ts";
import { layoutOf } from "./layout.ts";
import { mix, seeded } from "./plants.ts";
import { CSS, WALK_MS } from "./style.ts";

/**
 * 「花園大門」引導頁（杜杜龍 2026-12-23）。這一份不依賴 React，兩個地方共用：
 * ① 在 LINE 等 App 裡打開網址時，伺服器直接送一個只有這支小程式的網頁（boot.ts、apps/launch/src/open-guide.ts），不必下載整個 App；
 * ② 後台「設定 › LINE 引導頁」（open-guide.web.tsx）。
 * 順暢的做法：每一層花園先畫成點陣圖，全部畫好才開始播；之後只移動、縮放、淡入。量到手機跑不動時自動收掉飄落的花瓣、蝴蝶與搖動。
 */
export type GuideOptions = { /** 指定花園（不給就每次隨機）。 */ garden?: string; /** 強制淺色或深色（不給就跟著手機）。 */ look?: "light" | "dark"; /** 後台看用：按了只播動畫、不真的打開。 */ demo?: boolean };

const STUCK_MS = 2600; // 過這麼久還停在這一頁＝沒有成功打開
const TRY_KEY = "hg:open-guide:try";
const LAST_KEY = "hg:open-guide:garden";
const HAND = "M18.84 15.87l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z";

/** 瀏覽器存不了東西（無痕模式）就當沒有。 */
function safe<R>(f: () => R, other: R): R {
  try {
    return f();
  } catch {
    return other;
  }
}
/** 剛剛按過「走進校園」（內建瀏覽器有時會自己把網頁重新載入，畫面重來也要記得）。 */
const tries = {
  mark: () => safe(() => sessionStorage.setItem(TRY_KEY, String(Date.now())), undefined),
  recent: () => safe(() => Date.now() - Number(sessionStorage.getItem(TRY_KEY) ?? 0) < 12_000, false),
  clear: () => safe(() => sessionStorage.removeItem(TRY_KEY), undefined),
};
/** 隨機抽花園並記住（下次換別的）。剛按過「走進校園」就被重新載入時，維持同一種，畫面才不會突然換掉。 */
function drawGarden(): string {
  const last = safe(() => localStorage.getItem(LAST_KEY), null);
  if (last && tries.recent()) return last;
  const key = pickGarden(last, Math.random());
  safe(() => localStorage.setItem(LAST_KEY, key), undefined);
  return key;
}
async function copyUrl(): Promise<boolean> {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    // 有些內建瀏覽器不開放剪貼簿：改用舊的選取複製。
    const box = document.createElement("textarea");
    box.value = url;
    box.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}
const matches = (q: string) => typeof matchMedia !== "undefined" && matchMedia(q).matches;

/** 把一層花園畫成點陣圖（只畫這一次）。畫不出來（很舊的瀏覽器）就直接放圖檔。 */
function bake(host: HTMLElement, l: Pick<Layer, "box" | "svg">, scale: number): Promise<void> {
  const [x, y, w, h] = l.box;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pw = Math.max(1, Math.round(w * scale * dpr));
  const ph = Math.max(1, Math.round(h * scale * dpr));
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement("canvas");
        cv.width = pw;
        cv.height = ph;
        cv.getContext("2d")!.drawImage(img, 0, 0, pw, ph);
        host.appendChild(cv);
      } catch {
        host.appendChild(img);
      }
      done();
    };
    img.onerror = () => done();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${ph}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="none">${l.svg}</svg>`)}`;
  });
}

const px = (v: number) => `${Math.round(v * 10) / 10}px`;
const late = (s: number) => `animation-delay:calc(${s}s - var(--t,0s))`;
/** 每一層外面包的動作：長出來＋隨風搖、淡入、雲飄…。順序＝由遠到近。 */
const MOTION: Record<string, (inner: string) => string> = {
  stars: (i) => `<div class="og-tw" style="width:100%;height:100%">${i}</div>`,
  rear: (i) => `<div class="og-grow" style="${late(0.2)}">${i}</div>`,
  bloom: (i) => `<div class="og-hide" style="${late(1)}">${i}</div>`,
  sprout: (i) => `<div class="og-spr">${i}</div>`,
  glow: (i) => `<div class="og-hide" style="animation-duration:2.6s;${late(1.8)}">${i}</div>`,
  frontf: (i) => `<div class="og-grow" style="${late(0.5)}">${i}</div>`,
  stripf: (i) => `<div class="og-grow" style="${late(0.4)}">${i}</div>`,
};
const sway = (delay: number, beat: number) => (i: string) => `<div class="og-grow" style="${late(delay)}"><div class="og-sw" style="animation-delay:-${beat}s">${i}</div></div>`;
Object.assign(MOTION, { front0: sway(0.4, 0), front1: sway(0.8, 1.7), front2: sway(1.2, 3.3), strip0: sway(0.3, 2.4), strip1: sway(0.7, 0.8) });

/** 標題：和 App 的 BrandTitle 同一套字型、標誌、色階與由左到右的反光；這裡改成幾份疊在一起淡入淡出，不必每一格重新上色。 */
function titleHtml(dark: boolean): string {
  const pal = dark ? DARK : LIGHT;
  const row = (cls: string, draw: (ch: string, i: number) => string) => `<i class="${cls}">${[...TEXT].map(draw).join("")}</i>`;
  const flow = (t: number) => (ch: string, i: number) => `<b style="color:${flowColor(pal, t, i, TEXT.length)}">${ch}</b>`;
  const glint = (ch: string, i: number) => `<b style="color:rgb(${shineOf(dark).join(",")});text-shadow:0 0 10px ${glowOf(dark)};animation-delay:${(0.1 + i * 0.5).toFixed(1)}s">${ch}</b>`;
  return `<div><img class="og-lo" src="${BRAND_LOGO}" alt=""/><div class="og-tt" aria-hidden="true">${row("og-f1", flow(0))}${row("og-f2", flow(0.5))}${row("og-g", glint)}</div></div>`;
}

export function mountGuide(root: HTMLElement, opts: GuideOptions = {}): () => void {
  const key = opts.garden ?? drawGarden(); // 只抽一次
  const garden = GARDENS.find((g) => g.key === key) ?? GARDENS[0]!;
  const info = inAppOf(navigator.userAgent);
  const calm = matches("(prefers-reduced-motion: reduce)");
  const night = typeof matchMedia === "undefined" ? null : matchMedia("(prefers-color-scheme: dark)");
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (f: () => void, ms: number) => void timers.push(setTimeout(f, ms));
  let gone = false;
  let walking = false;
  let startedAt = 0;
  let round = 0;

  const style = document.createElement("style");
  style.textContent = CSS;
  const box = document.createElement("div");
  root.append(style, box);
  const $ = (q: string) => box.querySelector<HTMLElement>(q);

  /** 畫整張畫面。replay＝從頭播；否則接著目前的進度（畫面大小或深淺色改變時）。 */
  const draw = async (replay: boolean) => {
    const mine = ++round;
    const dark = opts.look ? opts.look === "dark" : !!night?.matches;
    const w = root.clientWidth || window.innerWidth;
    const h = root.clientHeight || window.innerHeight;
    if (!opts.demo) box.style.padding = "env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)";
    const pad = getComputedStyle(box);
    const l = layoutOf({ w, h, top: parseFloat(pad.paddingTop) || 0, bottom: parseFloat(pad.paddingBottom) || 0 });
    box.style.padding = "0";
    const art = artOf(garden, dark, l, w);
    const X = (v: number) => px(l.ox + v * l.u);
    const Y = (v: number) => px(l.oy + v * l.u);
    const place = (b: Layer["box"]) => `left:${X(b[0])};top:${Y(b[1])};width:${px(b[2] * l.u)};height:${px(b[3] * l.u)}`;
    const slot = (key: string) => `<div class="og-l" data-l="${key}" style="width:100%;height:100%"></div>`;
    const wrap = (key: string) => (MOTION[key] ?? ((i: string) => i))(slot(key));
    const scene: string[] = [];
    for (const layer of art.layers) {
      if (layer.key === "doorL") {
        // 兩扇門：同一個視角（消失點在門中間偏下），各自繞著門軸往外轉。
        const doors = `left:${X(DOOR.x - DOOR.half)};top:${Y(DOOR_TOP)};width:${px(DOOR.half * 2 * l.u)};height:${px((DOOR.base - DOOR_TOP + 1) * l.u)};perspective:${px(430 * l.u)};-webkit-perspective:${px(430 * l.u)};perspective-origin:50% 66%`;
        scene.push(`<div class="og-doors" style="${doors}"><div class="og-l og-dL" data-l="doorL" style="width:50%;transform-origin:0 50%"></div><div class="og-l og-dR" data-l="doorR" style="left:50%;width:50%;transform-origin:100% 50%"></div></div>`);
      } else if (layer.key === "doorR") continue;
      else if (layer.key === "cloud") {
        for (const [i, [cx, cy, s]] of ([[14, l.skyY - 6, 1], [-190, l.skyY - 26, 1.25], [470, l.skyY + 4, 1.1]] as const).entries())
          if (l.ox + (cx + 76 * s) * l.u > 0 && l.ox + cx * l.u < w) scene.push(`<div class="og-l og-cl" style="${place([cx, cy, 76 * s, 41 * s])};animation-delay:-${i * 5}s">${slot("cloud")}</div>`);
      } else scene.push(`<div class="og-l" style="${place(layer.box)}">${wrap(layer.key)}</div>`);
    }
    const rnd = seeded(garden.seed + 7);
    const petal = (i: number) =>
      `<div class="og-pt" style="left:${px((0.08 + rnd() * 0.95) * w)};top:${Y(l.skyY - 20)};animation-delay:-${(i * 1.9).toFixed(1)}s;animation-duration:${(9 + rnd() * 4).toFixed(1)}s"><svg width="${px(12 * l.u)}" height="${px(10 * l.u)}" viewBox="0-6 12 12"><path d="M0 0C5-7 12-4 10 3C8 8 2 8 0 0Z" fill="${art.petals[i % art.petals.length]}"/></svg></div>`;
    const firefly = () =>
      `<div class="og-ff" style="left:${px(rnd() * w)};top:${Y(160 + rnd() * 210)};width:${px(3.4 * l.u)};height:${px(3.4 * l.u)};animation-delay:-${(rnd() * 6).toFixed(1)}s;animation-duration:${(4 + rnd() * 3).toFixed(1)}s"></div>`;
    const butterfly = (i: number, c: string) =>
      `<div class="og-bf og-b${i}" style="left:${X(168)};top:${Y(210)}"><div class="og-fl"><svg width="${px(28 * l.u)}" height="${px(26 * l.u)}" viewBox="-15-14 30 27"><path d="M0 0C-4-12-15-13-14-4C-13 2-5 3 0 0C-7 3-10 10-5 11C-1 11 0 5 0 0Z" fill="${c}"/><path d="M0 0C4-12 15-13 14-4C13 2 5 3 0 0C7 3 10 10 5 11C1 11 0 5 0 0Z" fill="${mix(c, "#ffffff", 0.2)}"/><path d="M0-6V8" stroke="#3D3A33" stroke-width="1.8" stroke-linecap="round"/></svg></div></div>`;
    const life = dark ? Array.from({ length: 9 }, firefly).join("") : butterfly(0, "#F2A03D") + butterfly(1, "#7FA8E0");

    const t = replay ? 0 : startedAt ? (performance.now() - startedAt) / 1000 : 0;
    const next = document.createElement("div");
    next.className = `og${dark ? " og-dk" : ""}${calm ? " og-calm" : ""}`;
    next.style.cssText = `--t:${t.toFixed(2)}s;background:linear-gradient(${art.sky[0]} 0,${art.sky[1]} ${Y(240)},${art.ground} ${Y(330)})`;
    next.innerHTML = `<div class="og-stage" style="transform-origin:${X(DOOR.x)} ${Y(258)}">${scene.join("")}${Array.from({ length: 5 }, (_, i) => petal(i)).join("")}${life}</div>
<div class="og-bt" role="heading" aria-level="1" aria-label="${TEXT}" style="left:${px(l.title.x)};top:${px(l.title.y)};transform:scale(${l.title.scale.toFixed(3)})">${titleHtml(dark)}</div>
<button type="button" class="og-go" style="left:${px(l.button.x)};top:${px(l.button.y)};width:${px(l.button.w)};height:${px(l.button.h)};font-size:${l.button.font}px" aria-label="走進校園，用${info?.browser ?? "手機的瀏覽器"}打開寰宇行動大學">走進校園<svg class="og-hd" viewBox="0 0 24 25" aria-hidden="true"><path fill="#000" opacity=".25" transform="translate(.5 1)" d="${HAND}"/><path fill="#fff" stroke="#0C603C" stroke-width=".7" d="${HAND}"/></svg></button>
<div class="og-st" style="height:${px(l.strip.h)}">${art.strip.map((s) => `<div class="og-l" style="left:${px((s.box[0] - 195) * l.strip.scale + w / 2)};top:0;width:${px(s.box[2] * l.strip.scale)};height:${px(l.strip.h)}">${wrap(s.key)}</div>`).join("")}</div><div class="og-wash"></div>`;
    box.textContent = ""; // 舊手機沒有 replaceChildren
    box.append(next);
    next.querySelector(".og-go")!.addEventListener("click", enter);

    // 全部畫好（最多等 2.2 秒，等的時候標題先出現）才開始播：動畫從第一格就看得到，不會播到一半才出現。
    const all = [...art.layers, ...art.strip].flatMap((layer) => Array.from(next.querySelectorAll<HTMLElement>(`[data-l="${layer.key}"]`)).map((host) => bake(host, layer, layer.key.startsWith("strip") ? l.strip.scale : l.u)));
    const font = document.fonts?.load ? document.fonts.load("32px OgThin", TEXT).catch(() => undefined) : undefined;
    await Promise.race([Promise.all([...all, font]), new Promise((r) => setTimeout(r, 2200))]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (gone || mine !== round) return;
    if (replay || !startedAt) startedAt = performance.now();
    next.classList.add("og-run");
    if (!calm) watchSpeed(next);
  };

  /** 前 2 秒量一下順不順：平均不到每秒 22 格就收掉花瓣、蝴蝶、螢火蟲與搖動，只留開門。 */
  const watchSpeed = (el: HTMLElement) => {
    const t0 = performance.now();
    let frames = 0;
    const tick = () => {
      if (gone || !el.isConnected) return;
      frames++;
      const ms = performance.now() - t0;
      if (ms < 2000) return void requestAnimationFrame(tick);
      if (frames / (ms / 1000) < 22) el.classList.add("og-lite");
    };
    requestAnimationFrame(tick);
  };

  // 真的離開去瀏覽器了（畫面被切到背景）＝成功：回到 LINE 時看到的還是原本的引導頁。
  let left = false;
  let reloading = false; // 內建瀏覽器自己重新載入網頁時也會先變成「看不見」，那不算成功離開
  const reset = () => {
    walking = false;
    const el = $(".og");
    if (!el) return;
    el.classList.remove("og-in");
    const stage = $(".og-stage");
    if (stage) stage.style.transform = "";
  };
  const watchStuck = () => {
    timers.forEach(clearTimeout);
    left = document.hidden;
    later(() => {
      if (!left && !document.hidden) showHelp();
      tries.clear();
      reset();
    }, STUCK_MS);
  };
  const showHelp = (copied?: boolean) => {
    $(".og-help")?.remove();
    const el = document.createElement("div");
    el.className = "og-help";
    el.setAttribute("role", "alert");
    const text = copied === undefined ? "先複製網址，再到手機的瀏覽器貼上。" : copied ? `已複製。請打開手機的 ${info?.browser ?? "瀏覽器"}，在網址列貼上。` : "請按畫面右上角的選單，選「用瀏覽器開啟」。";
    el.innerHTML = `<b>沒有自動打開嗎？</b>${text}<button type="button">${copied ? "再複製一次" : "複製網址"}</button>`;
    el.querySelector("button")!.addEventListener("click", () => void copyUrl().then(showHelp));
    $(".og")?.append(el);
  };

  /** 按下「走進校園」：門還沒全開就先打開，鏡頭走進門裡，再用手機的瀏覽器打開同一個網址。 */
  function enter() {
    const el = $(".og");
    if (walking || !el) return;
    walking = true;
    $(".og-help")?.remove();
    for (const [q, sign] of [[".og-dL", -1], [".og-dR", 1]] as const) {
      const door = $(q);
      if (!door || calm) continue;
      // 從目前的角度接著開（門開到一半就按也不會跳一下）。
      const now = getComputedStyle(door).transform;
      door.style.animation = "none";
      door.style.transform = now === "none" ? "rotateY(0deg)" : now;
      void door.offsetWidth;
      door.style.transition = "transform 800ms ease-out";
      door.style.transform = `rotateY(${sign * 106}deg)`;
    }
    el.classList.add("og-in");
    const stage = $(".og-stage");
    if (stage && !calm) stage.style.transform = "scale(2.9)";
    const wait = calm ? 0 : WALK_MS;
    if (opts.demo) {
      return later(() => {
        walking = false;
        void draw(true); // 後台看用：走進去之後從頭再播一次
      }, wait + 700);
    }
    later(() => {
      if (!info) return reset();
      tries.mark();
      watchStuck();
      openInSystemBrowser(info);
    }, wait);
  }

  const onHide = () => (reloading = true);
  const onVis = () => {
    if (!document.hidden || reloading) return;
    left = true;
    tries.clear();
    reset();
    $(".og-help")?.remove();
  };
  let size = "";
  let wait: ReturnType<typeof setTimeout> | undefined;
  const redraw = () => {
    clearTimeout(wait);
    wait = setTimeout(() => {
      const now = `${root.clientWidth}x${root.clientHeight}`;
      if (gone || walking || now === size) return;
      size = now;
      void draw(false);
    }, 180);
  };
  const onLook = () => {
    if (!walking && !opts.look) void draw(false);
  };
  size = `${root.clientWidth}x${root.clientHeight}`;
  window.addEventListener("resize", redraw);
  night?.addEventListener?.("change", onLook);
  if (!opts.demo) {
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    if (tries.recent()) watchStuck();
  }
  void draw(true);
  return () => {
    gone = true;
    timers.forEach(clearTimeout);
    clearTimeout(wait);
    window.removeEventListener("resize", redraw);
    night?.removeEventListener?.("change", onLook);
    window.removeEventListener("pagehide", onHide);
    document.removeEventListener("visibilitychange", onVis);
    root.textContent = "";
  };
}
