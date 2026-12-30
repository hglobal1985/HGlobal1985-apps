/**
 * 把聊天室裡的一段畫成圖片（網頁版）。
 * 瀏覽器沒有「把畫面存成圖」的功能，所以照著畫面上每一塊的位置自己畫一次：底色、圓角、框線、字、圖片、圖示。
 * 每一張最上面先畫對方的大頭照和名字那一列（shot.tsx 排在畫面外面的 data-shot-head），下面接著訊息。
 * 分三步：①當場量好每一塊在哪裡（量完才開始等圖片，捲動、來新訊息都不會畫歪）②把圖片拿齊 ③一張一張畫出來。
 */
import { cutPages, MAX_PAGES } from "./shot-core.ts";
import type { Drawn } from "./shot-paint.ts";

type G = CanvasRenderingContext2D;
type Box = { x: number; y: number; w: number; h: number };
/** 等一下要畫的一筆；y、h 是它在畫面上的高低，不在這一張裡的就不畫。 */
type Step = { y: number; h: number; draw: (g: G, pics: Pics) => void } | "push" | "pop" | { clip: Box; r: readonly number[] } | { fade: number };
type Pic = HTMLImageElement | HTMLCanvasElement;
type Pics = Map<string, Pic>;
type Wants = Map<string, () => Promise<Pic>>;

/** iPhone 一張圖最多大約 1,670 萬點，高度也不要太誇張，傳到 LINE 才不會被縮糊。 */
const MOST_TALL = 8000;
const MOST_DOTS = 16_000_000;
const ROOM = 5;
const px = (v: string): number => parseFloat(v) || 0;
const seen = (color: string): boolean => !!color && color !== "transparent" && !/^rgba\(.*, 0\)$/.test(color);
const boxOf = (r: DOMRect): Box => ({ x: r.left, y: r.top, w: r.width, h: r.height });

export async function drawShot(from: string, to: string): Promise<Drawn[]> {
  const rows = [...document.querySelectorAll<HTMLElement>("[data-shot]")].filter((e) => !e.closest("[inert]") && e.offsetParent);
  const [a, b] = [rows.findIndex((e) => e.dataset.shot === from), rows.findIndex((e) => e.dataset.shot === to)];
  const first = rows[a];
  const last = rows[b];
  const inner = first?.closest('[data-scroll="chat"]')?.firstElementChild;
  if (!first || !last || !inner) return [];
  // 上下多留一點，泡泡才不會貼著邊；隔壁那兩則不畫，才不會露出一小截。
  const [head, foot] = [first.getBoundingClientRect().top, last.getBoundingClientRect().bottom];
  const [top, bottom] = [head - ROOM, foot + ROOM];
  const { left, width } = inner.getBoundingClientRect();
  const steps: Step[] = [];
  const wants: Wants = new Map();
  // 兩則中間的日期也要：所以整個捲動區都看一遍，不在範圍裡的一列直接跳過。
  for (const row of inner.children) {
    const r = row.getBoundingClientRect();
    if (r.bottom > head + 1 && r.top < foot - 1) walk(row, steps, wants, [head, foot]);
  }
  const edges = rows.slice(a, b + 1).map((e) => e.getBoundingClientRect().top - 1);
  const k = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  const bar = headOf(wants);
  const pages = cutPages(top, bottom, edges, Math.floor(Math.min(MOST_TALL / k, MOST_DOTS / (width * k * k))) - bar.h);
  if (pages.length > MAX_PAGES) throw new Error("選的範圍太長，請少選幾則");
  const back = backOf(first);

  const pics: Pics = new Map();
  await Promise.all([...wants].map(async ([key, get]) => pics.set(key, await get().catch(() => blank()))));
  const stamp = new Date();
  const day = [stamp.getFullYear(), stamp.getMonth() + 1, stamp.getDate(), stamp.getHours(), stamp.getMinutes(), stamp.getSeconds()].map((n) => String(n).padStart(2, "0")).join("");
  const out: Drawn[] = [];
  for (const [i, [y0, y1]] of pages.entries()) {
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(width * k), height: Math.round((bar.h + y1 - y0) * k) });
    const g = canvas.getContext("2d")!;
    g.scale(k, k);
    paintBack(g, back, width, bar.h + y1 - y0);
    g.save();
    // 字比框高一點點的那幾筆會跨過邊界：訊息只畫在自己那一塊，不會疊到最上面那一列。
    round(g, { x: 0, y: bar.h, w: width, h: y1 - y0 }, [0]);
    g.clip();
    g.translate(-left, bar.h - y0);
    run(g, steps, y0, y1, pics);
    g.restore();
    bar.draw(g, width, pics);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
    if (!blob) throw new Error("這支手機的記憶體不夠，請少選幾則");
    out.push({ file: new File([blob], `聊天截圖${day}${pages.length > 1 ? `-${i + 1}` : ""}.png`, { type: "image/png" }), w: canvas.width, h: canvas.height });
    // 馬上還記憶體，手機一次放不下好幾張大圖。
    canvas.width = canvas.height = 0;
  }
  return out;
}

/** 最上面那一列：對方的大頭照、名字、第二行。找不到就不畫，截圖照樣做得出來。 */
function headOf(wants: Wants): { h: number; draw: (g: G, width: number, pics: Pics) => void } {
  const e = [...document.querySelectorAll<HTMLElement>("[data-shot-head]")].find((x) => !x.closest("[inert]") && x.offsetHeight);
  if (!e) return { h: 0, draw: () => undefined };
  const r = e.getBoundingClientRect();
  const steps: Step[] = [];
  walk(e, steps, wants, [r.top - 1, r.bottom + 1]);
  const color = getComputedStyle(e).backgroundColor;
  return {
    h: r.height,
    draw(g, width, pics) {
      g.fillStyle = color;
      g.fillRect(0, 0, width, r.height);
      g.save();
      g.translate(-r.left, -r.top);
      run(g, steps, r.top - 1, r.bottom + 1, pics);
      g.restore();
    },
  };
}
function run(g: G, steps: readonly Step[], y0: number, y1: number, pics: Pics): void {
  for (const s of steps) {
    if (s === "push") g.save();
    else if (s === "pop") g.restore();
    else if ("fade" in s) g.globalAlpha *= s.fade;
    else if ("clip" in s) (round(g, s.clip, s.r), g.clip());
    else if (s.y < y1 && s.y + s.h > y0) s.draw(g, pics);
  }
}

/** 聊天室的底：整片的顏色，過節的佈景再加上由上到下的漸層。 */
function backOf(row: Element): { color: string; sky: string[] } {
  let color = "";
  let sky: string[] = [];
  for (let e = row.parentElement; e && !color; e = e.parentElement) {
    const c = getComputedStyle(e).backgroundColor;
    if (!seen(c)) continue;
    color = c;
    for (const x of e.querySelectorAll('[data-chat-back] *')) if (!sky.length) sky = colorsIn(getComputedStyle(x).backgroundImage);
  }
  return { color: color || "white", sky };
}
const colorsIn = (image: string): string[] => (image.startsWith("linear-gradient") ? (image.match(/rgba?\([^)]*\)/g) ?? []) : []);
function shade(g: G, colors: readonly string[], b: Box): CanvasGradient {
  const to = g.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  colors.forEach((c, i) => to.addColorStop(colors.length > 1 ? i / (colors.length - 1) : 0, c));
  return to;
}
function paintBack(g: G, { color, sky }: { color: string; sky: string[] }, w: number, h: number): void {
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  if (sky.length < 2) return;
  g.fillStyle = shade(g, sky, { x: 0, y: 0, w, h });
  g.fillRect(0, 0, w, h);
}

function round(g: G, { x, y, w, h }: Box, [a = 0, b = a, c = a, d = b]: readonly number[]): void {
  const cap = (r: number) => Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + cap(a), y);
  g.arcTo(x + w, y, x + w, y + h, cap(b));
  g.arcTo(x + w, y + h, x, y + h, cap(c));
  g.arcTo(x, y + h, x, y, cap(d));
  g.arcTo(x, y, x + w, y, cap(a));
  g.closePath();
}

/** 一塊畫面和它裡面的東西，照上下疊的順序排進清單。 */
function walk(e: Element, steps: Step[], wants: Wants, span: readonly [number, number]): void {
  const s = getComputedStyle(e);
  if (s.display === "none" || s.visibility === "hidden") return;
  const b = boxOf(e.getBoundingClientRect());
  // 隔壁那一則、上面的日期不在範圍裡：整塊跳過。
  if (b.h && (b.y + b.h <= span[0] + 0.5 || b.y >= span[1] - 0.5)) return;
  if (e instanceof HTMLImageElement) return void picture(e, s, b, steps, wants);
  const fade = Number(s.opacity);
  if (!fade) return;
  steps.push("push");
  if (fade < 1) steps.push({ fade });
  if (e instanceof SVGElement) vector(e, s, b, steps, wants);
  else {
    const r = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map((v) => (v.endsWith("%") ? (px(v) / 100) * b.w : px(v)));
    const colors = colorsIn(s.backgroundImage);
    if (seen(s.backgroundColor) || colors.length > 1)
      steps.push({ ...b, draw: (g) => {
        round(g, b, r);
        if (seen(s.backgroundColor)) (g.fillStyle = s.backgroundColor), g.fill();
        if (colors.length > 1) (g.fillStyle = shade(g, colors, b)), g.fill();
      } });
    const clips = s.overflowX !== "visible" || s.overflowY !== "visible";
    if (clips) (steps.push("push"), steps.push({ clip: b, r }));
    if (e instanceof HTMLCanvasElement) steps.push({ ...b, draw: (g) => g.drawImage(e, b.x, b.y, b.w, b.h) });
    for (const n of e.childNodes) {
      if (n instanceof Element) walk(n, steps, wants, span);
      else if (n instanceof Text) words(n, s, steps);
    }
    if (clips) steps.push("pop");
    edge(s, b, r, steps);
  }
  steps.push("pop");
}
/** 框線：四邊一樣的照圓角描一圈；只有一兩邊的（引用左邊那一條、分頁下面那一條）各畫各的。 */
function edge(s: CSSStyleDeclaration, b: Box, r: readonly number[], steps: Step[]): void {
  const sides = (["Top", "Right", "Bottom", "Left"] as const).map((k) => ({ w: s[`border${k}Style`] === "none" ? 0 : px(s[`border${k}Width`]), c: s[`border${k}Color`] }));
  const [t, right, bottom, left] = sides as [{ w: number; c: string }, { w: number; c: string }, { w: number; c: string }, { w: number; c: string }];
  if (!sides.some((x) => x.w && seen(x.c))) return;
  if (sides.every((x) => x.w === t.w && x.c === t.c))
    return void steps.push({ ...b, draw: (g) => {
      round(g, { x: b.x + t.w / 2, y: b.y + t.w / 2, w: b.w - t.w, h: b.h - t.w }, r.map((v) => Math.max(0, v - t.w / 2)));
      Object.assign(g, { strokeStyle: t.c, lineWidth: t.w });
      g.stroke();
    } });
  const bars: [{ w: number; c: string }, Box][] = [
    [t, { ...b, h: t.w }],
    [right, { x: b.x + b.w - right.w, y: b.y, w: right.w, h: b.h }],
    [bottom, { x: b.x, y: b.y + b.h - bottom.w, w: b.w, h: bottom.w }],
    [left, { ...b, w: left.w }],
  ];
  for (const [x, at] of bars) if (x.w && seen(x.c)) steps.push({ ...at, draw: (g) => {
    // 照那一塊的圓角切，才不會凸出尖尖的一角。
    g.save();
    round(g, b, r);
    g.clip();
    g.fillStyle = x.c;
    g.fillRect(at.x, at.y, at.w, at.h);
    g.restore();
  } });
}

type Line = Box & { text: string };
/** 一段字在畫面上排成哪幾行、每一行在哪裡。 */
function linesOf(node: Text): Line[] {
  const out: Line[] = [];
  const range = document.createRange();
  let i = 0;
  for (const ch of node.data) {
    range.setStart(node, i);
    range.setEnd(node, (i += ch.length));
    const r = range.getBoundingClientRect();
    if (ch === "\n" || !r.height) continue;
    const now = out[out.length - 1];
    if (now && r.top < now.y + now.h / 2) {
      now.text += ch;
      now.w = Math.max(now.w, r.right - now.x);
    } else out.push({ x: r.left, y: r.top, w: r.width, h: r.height, text: ch });
  }
  return out;
}
/** 放不下寫「…」的那一塊：網頁只是把後面藏起來，要自己補上。 */
function cutBox(e: Element | null): DOMRect | null {
  for (let i = 0; e && i < 3; i++, e = e.parentElement) {
    const s = getComputedStyle(e);
    if (s.textOverflow === "ellipsis" || (s.webkitLineClamp && s.webkitLineClamp !== "none")) return e.getBoundingClientRect();
  }
  return null;
}
function words(node: Text, s: CSSStyleDeclaration, steps: Step[]): void {
  if (!node.data.trim() || !seen(s.color)) return;
  const all = linesOf(node);
  const box = cutBox(node.parentElement);
  const lines = box ? all.filter((l) => l.y + l.h / 2 < box.bottom) : all;
  const last = lines[lines.length - 1];
  const dots = box && last && (lines.length < all.length || last.x + last.w > box.right + 1) ? box.right - last.x : 0;
  const font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  const gap = px(s.letterSpacing);
  for (const l of lines)
    steps.push({ ...l, draw: (g) => {
      Object.assign(g, { font, fillStyle: s.color, textBaseline: "alphabetic", textAlign: "left" });
      const m = g.measureText(l.text);
      // 很舊的手機不知道字型多高，用一般的比例。
      const [up, down] = [m.fontBoundingBoxAscent ?? 0.88, m.fontBoundingBoxDescent ?? 0.24];
      const base = l.y + (l.h * up) / (up + down);
      const text = dots && l === last ? shorten(g, l.text, dots) : l.text;
      if (gap) {
        let x = l.x;
        for (const ch of text) (g.fillText(ch, x, base), (x += g.measureText(ch).width + gap));
      } else g.fillText(text, l.x, base);
      if (s.textDecorationLine.includes("underline")) g.fillRect(l.x, base + 2, l.w, 1);
    } });
}
function shorten(g: G, text: string, room: number): string {
  const chars = [...text];
  while (chars.length && g.measureText(`${chars.join("")}…`).width > room) chars.pop();
  return `${chars.join("")}…`;
}

const blank = () => Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
const load = (src: string, far = false): Promise<HTMLImageElement> =>
  new Promise((ok, no) => {
    const img = new Image();
    if (far) img.crossOrigin = "anonymous";
    // 拿不到的不要一直等，其他的照樣畫。
    const late = setTimeout(no, 8000);
    img.onload = () => (clearTimeout(late), ok(img));
    img.onerror = () => (clearTimeout(late), no(new Error("拿不到圖")));
    img.src = src;
  });
/** 別的網站的圖直接畫上去，整張就不准存了；先把檔案拿回來再畫。 */
async function fetched(url: string): Promise<HTMLImageElement> {
  const same = new URL(url, location.href).origin === location.origin;
  const r = await fetch(url, { credentials: same ? "same-origin" : "omit" }).catch(() => null);
  // 有的主機不給程式拿檔案，但說明是來拿圖的就給。
  if (!r?.ok) return load(url, true);
  const own = URL.createObjectURL(await r.blob());
  try {
    return await load(own);
  } finally {
    setTimeout(() => URL.revokeObjectURL(own), 30_000);
  }
}
function picture(e: HTMLImageElement, s: CSSStyleDeclaration, b: Box, steps: Step[], wants: Wants): void {
  const src = e.currentSrc || e.src;
  // 還沒捲到的圖是先透明的：照樣要畫。載好了還是透明的，是真的不想給人看。
  const fade = e.complete && e.naturalWidth ? Number(s.opacity) : 1;
  if (!src || !fade || !b.w || !b.h) return;
  wants.set(src, () => fetched(src));
  const [fx, fy] = s.objectPosition.split(" ").map((v) => (v.endsWith("%") ? px(v) / 100 : 0.5));
  steps.push("push", { fade }, { clip: b, r: [px(s.borderTopLeftRadius)] }, { ...b, draw: (g, pics) => {
    const pic = pics.get(src);
    if (!pic || pic.width < 2) return;
    if (s.objectFit !== "cover" && s.objectFit !== "contain") return g.drawImage(pic, b.x, b.y, b.w, b.h);
    const n = Math[s.objectFit === "cover" ? "max" : "min"](b.w / pic.width, b.h / pic.height);
    const [w, h] = [pic.width * n, pic.height * n];
    g.drawImage(pic, b.x + (b.w - w) * (fx ?? 0.5), b.y + (b.h - h) * (fy ?? 0.5), w, h);
  } }, "pop");
}
/** 圖示：把那一段向量圖連同顏色存成一張圖，再畫上去。 */
function vector(e: SVGElement, s: CSSStyleDeclaration, b: Box, steps: Step[], wants: Wants): void {
  if (!b.w || !b.h) return;
  const copy = e.cloneNode(true) as SVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(b.w * 3));
  copy.setAttribute("height", String(b.h * 3));
  copy.removeAttribute("style");
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(copy.outerHTML.replace(/currentColor/gi, s.color))}`;
  wants.set(src, () => load(src));
  steps.push({ ...b, draw: (g, pics) => {
    const pic = pics.get(src);
    if (pic && pic.width > 1) g.drawImage(pic, b.x, b.y, b.w, b.h);
  } });
}
