/**
 * 量短影音滑得順不順（只放在預覽版，正式版沒有）：每滑一下記一行，寫在畫面左上角很小的字，用 iPad 測試工具讀回來。
 * 用的時候在 apps/app/stage/run/main.ts 最上面加 import "../../../../scripts/ipad/meter.ts";，放預覽版，量完拿掉。
 * 一行的意思：直或橫、手指碰到後幾毫秒畫面開始跟、拖的時候最慢一格／超過一格的有幾格、放開後最慢一格／有幾格、走到定位幾毫秒、放手這件事晚幾毫秒才輪到、幾毫秒後開始走、影片幾毫秒後在動、換到哪裡。
 */
type Stage = { state(): { index: number; tab: string; playing: boolean; muted: boolean; sec: number } };
const stage = () => (window as unknown as { __stage?: Stage }).__stage;
const box = document.createElement("div");
box.style.cssText = "position:fixed;left:0;top:0;z-index:99999;font:6px/7px sans-serif;color:#fff8;pointer-events:none;width:100%";
const rows: string[] = [];
let n = 0;
/** 舞台自己量的：放手那一刻做的事各花幾毫秒（要用的時候在 stage.ts 暫時填 window.__cost）。 */
const cost = () => { const w = window as unknown as { __cost?: string }; const c = w.__cost; delete w.__cost; return c ? ` 做${c}` : ""; };
/** 換過去的那一類：手指剛拉、放開到定位時，播放器準備好了沒（要用的時候在 stage.ts 暫時填 window.__lane）。 */
const lane = () => { const w = window as unknown as { __lane?: string }; const c = w.__lane; delete w.__lane; return c ? ` 備${c}` : ""; };
let run: { late: number; go: number; t0: number; end: number; first: number; side: boolean; f: number[]; still: number; moved: number; was: string } | null = null;
const spot = () => ["dk", "ar"].map((c) => { const e = document.querySelector<HTMLElement>(`#stage .${c}`); return e ? getComputedStyle(e).transform : ""; }).join();
const where = () => { const s = stage()?.state(); return s ? `${s.tab}${s.index}` : "?"; };
const done = () => {
  const r = run!;
  run = null;
  const gaps = (from: number, to: number) => {
    const d = r.f.flatMap((t, i) => (i && t > from && t <= to ? [t - r.f[i - 1]!] : []));
    return `${Math.round(Math.max(0, ...d))}/${d.filter((x) => x > 25).length}`;
  };
  rows.push(`${++n}${r.side ? "橫" : "直"} 跟${Math.round(r.first - r.t0)} 拖${gaps(r.t0, r.end)} 放${gaps(r.end, r.end + 450)} 定${Math.round(r.still - r.end)} 晚${Math.round(r.late)} 起${Math.round(r.go - r.end)}${cost()}${r.side ? lane() : ""} 播${r.moved ? Math.round(r.moved - r.end) : "沒"} ${r.was}>${where()}${stage()?.state().muted ? "靜" : ""}`);
  if (rows.length > 24) rows.shift();
  box.textContent = `量 ${rows.join("｜")}`;
  if (!box.isConnected) document.body.append(box);
};
let at = ["", ""];
const loop = (t: number) => {
  if (!run) return;
  run.f.push(t);
  const now = performance.now();
  const s = spot();
  if (s !== at[0]) {
    if (!run.first) run.first = now;
    run.still = now;
    if (run.end && !run.go) run.go = now;
    at[0] = s;
  }
  if (run.end && !run.moved && where() !== run.was && stage()?.state().playing) run.moved = now;
  if (run.end && now - run.end > 700 && (run.moved || now - run.end > 6000)) return done();
  requestAnimationFrame(loop);
};
let [x, y] = [0, 0];
addEventListener("touchstart", (e) => {
  if (run) done();
  [x, y] = [e.touches[0]!.clientX, e.touches[0]!.clientY];
  at = [spot(), ""];
  run = { late: 0, go: 0, t0: performance.now(), end: 0, first: 0, side: false, f: [], still: 0, moved: 0, was: where() };
  requestAnimationFrame(loop);
}, { capture: true, passive: true });
addEventListener("touchend", (e) => {
  if (!run) return;
  const t = e.changedTouches[0]!;
  run.side = Math.abs(t.clientX - x) > Math.abs(t.clientY - y);
  run.end = run.still = performance.now();
  run.late = run.end - e.timeStamp;
}, { capture: true, passive: true });
