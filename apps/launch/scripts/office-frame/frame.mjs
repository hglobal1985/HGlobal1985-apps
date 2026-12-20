/* global document, window, parent, screen, ResizeObserver */
// 寰宇行動大學：App 內看 Word／PowerPoint（杜杜龍 2026-12-17「撤銷微軟的外掛，改用其他的開源外掛」）。
// 這支程式跑在「隔離的小框」裡（沒有登入資料、不能連任何網路），由外面的頁面把檔案內容傳進來畫出來。
// Word 用套件 docx-preview（Apache-2.0）；簡報（PowerPoint）是自己寫的顯示程式 ./pptx-render.mjs（只用 jszip（MIT）解壓縮）。打包方式見 ../build-office-frame.mjs。
import { renderAsync } from "docx-preview";
import { renderPptx } from "./pptx-render.mjs";
import { ZMAX, colsFor, minZoom, pinchStep, tabletMode } from "./zoom-logic.mjs";

const root = document.getElementById("root");
let zoom = 1; // 使用者選的倍數
let base = 1; // 讓文件寬度剛好貼齊畫面的倍數
let preview = false;
let freeLast = null; // 釋放上一份簡報佔用的圖片記憶體
const tell = (m) => parent.postMessage({ hgOffice: 1, ...m }, "*");
const ZMIN = 0.1; // Word 的最小倍數；簡報的最小倍數看螢幕寬度（zmin）
const GAP = 8;
const deckOf = () => (preview ? null : root.querySelector(".hg-pptx"));
const TOUCH = (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window;
/** 平板直放／橫放（不是平板＝空字串）：平板一排最多 5／6 頁（杜杜龍 2026-12-18），規則在 zoom-logic.mjs。 */
const tab = () => tabletMode({ touch: TOUCH, sw: screen.width, sh: screen.height, vw: window.innerWidth, vh: window.innerHeight });
/** 簡報縮到 100% 以下＝小縮圖牆：一列放幾張（50%＝2 張、30%＝3 張…；手機直放最多 3 張、平板直放 5 張、橫放 6 張，規則在 zoom-logic.mjs）。 */
const cols = () => (deckOf() ? colsFor(zoom, window.innerWidth, tab()) : 1);
/** 目前這份文件能縮到的最小倍數：簡報＝手機直放一排 3 頁、平板直放 5 頁、橫放 6 頁的程度（杜杜龍 2026-12-18）；Word 維持 10%。 */
const zmin = () => (deckOf() ? minZoom(window.innerWidth, tab()) : ZMIN);
const resetDeck = (deck) => {
  const pw = deck && deck.firstElementChild ? deck.firstElementChild.offsetWidth : 0;
  if (pw) deck.style.cssText = `width:${pw}px;padding:8px;box-sizing:content-box;`;
};
// 放大縮小一律用 transform（杜杜龍 2026-12-17 回報 iPad 放大又縮小後版面亂掉）：
// iPad／iPhone 的瀏覽器用 CSS zoom 時，文字不會跟著框一起縮，字就跑出投影片外面；transform 是整塊一起縮放，各家瀏覽器都一致。
// transform 不會改變版面佔的大小，所以外面包一層「尺寸框」，大小＝縮放後的實際大小，捲動範圍才會剛好。
const sizer = document.createElement("div");
sizer.style.cssText = "overflow:hidden;";
root.parentNode.insertBefore(sizer, root);
sizer.appendChild(root);
let scale = 1;
const pad = () => {
  if (scale === 1) {
    sizer.style.width = "";
    sizer.style.height = "";
    return;
  }
  sizer.style.width = `${Math.ceil(root.scrollWidth * scale)}px`;
  sizer.style.height = `${Math.ceil(root.offsetHeight * scale)}px`;
};
const setScale = (s) => {
  scale = s > 0 && Number.isFinite(s) ? s : 1;
  root.style.transformOrigin = "0 0";
  root.style.transform = scale === 1 ? "" : `scale(${scale})`;
  root.style.width = scale === 1 ? "" : `${window.innerWidth / scale}px`;
  pad();
};
document.documentElement.style.setProperty("-webkit-text-size-adjust", "100%");
document.documentElement.style.setProperty("text-size-adjust", "100%");
if (typeof ResizeObserver === "function") new ResizeObserver(pad).observe(root);
const apply = () => {
  const deck = root.querySelector(".hg-pptx");
  const n = cols();
  if (deck && n > 1) {
    const pw = deck.firstElementChild ? deck.firstElementChild.offsetWidth : 0;
    if (pw) {
      const w = n * pw + (n - 1) * GAP;
      deck.style.cssText = `display:flex;flex-wrap:wrap;align-content:flex-start;column-gap:${GAP}px;width:${w}px;padding:${GAP}px;box-sizing:content-box;cursor:pointer;`;
      setScale(window.innerWidth / (w + GAP * 2));
      return;
    }
  }
  resetDeck(deck);
  setScale(base * zoom);
};
/** 文件裡的連結只留一般網址，其他（會執行程式的）一律拿掉；多餘的可執行元素也移除。 */
function clean() {
  root.querySelectorAll("script,iframe,object,embed,form,base,meta").forEach((e) => e.remove());
  root.querySelectorAll("a").forEach((a) => {
    const href = a.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href) && !preview) {
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer");
    } else a.removeAttribute("href");
  });
}
function fit() {
  resetDeck(root.querySelector(".hg-pptx"));
  setScale(1);
  const w = root.scrollWidth;
  base = w > window.innerWidth ? window.innerWidth / w : 1;
  // 最小倍數跟著螢幕寬度走（轉向後可能變大）：太小就拉回來，並告訴外面的拉桿
  const lo = zmin();
  const low = zoom < lo;
  if (low) zoom = lo;
  apply();
  tell({ type: "zmin", zmin: lo });
  if (low) tell({ type: "zoom", zoom });
}
async function render(m) {
  preview = !!m.preview;
  if (preview) {
    document.documentElement.style.overflow = "hidden";
    // 小預覽只看第一頁（杜杜龍 2026-12-19：按「打開文件」之前只要第一張，比較快）：Word 只顯示第一頁。
    const st = document.createElement("style");
    st.textContent = ".docx-wrapper>section.docx~section.docx{display:none!important}";
    document.head.appendChild(st);
  }
  root.innerHTML = "";
  freeLast?.();
  freeLast = null;
  root.setAttribute("inert", "");
  if (m.kind === "docx") {
    await renderAsync(m.buf, root, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, renderComments: false, renderChanges: false, useBase64URL: true });
  } else {
    // 簡報：一頁一頁畫（每頁之間讓出執行緒，不會卡住）；第一頁畫好就先讓外面顯示，其餘繼續往下畫。小預覽只畫第 1 頁（杜杜龍 2026-12-19）。
    const r = await renderPptx(m.buf, root, {
      limit: preview ? 1 : Infinity,
      onProgress: (page, pages) => tell({ type: "progress", page, pages }),
      onFirst: () => {
        clean();
        root.removeAttribute("inert");
        fit();
        tell({ type: "done" });
      },
    });
    freeLast = r.free;
  }
  clean();
  root.removeAttribute("inert");
  fit();
}
window.addEventListener("message", (ev) => {
  if (ev.source !== parent) return;
  const m = ev.data;
  if (!m || m.hgOffice !== 1) return;
  if (m.type === "zoom") {
    // 兩指開合進行中（和剛放開的瞬間）不理會外面拉桿回傳的倍數：那是稍早的舊數字，照做畫面會抖
    if (pinch || Date.now() - pinchEnd < 300) return;
    zoom = Math.min(ZMAX, Math.max(zmin(), Number(m.zoom) || 1));
    apply();
  } else if (m.type === "render") {
    render(m).then(
      () => tell({ type: "done" }),
      (e) => tell({ type: "error", message: String((e && e.message) || e).slice(0, 200) }),
    );
  }
});
// 手機兩指開合放大縮小（倍數回報給外面的拉桿）。
// 杜杜龍 2026-12-18「輕輕一放或一縮，它就跳 2-3 級」→ 縮圖牆改成「明確開合一次換一級」，100% 以上加起始緩衝；規則在 zoom-logic.mjs。
let pinch = null;
let pinchEnd = 0; // 上一次兩指開合結束的時間
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
/** 手指位置下的那一頁（簡報才有）。 */
const pageAt = (x, y) => {
  const deck = deckOf();
  if (!deck) return null;
  let el = document.elementFromPoint(x, y);
  while (el && el.parentElement !== deck) el = el.parentElement;
  if (el) return el;
  for (const c of deck.children) if (c.getBoundingClientRect().bottom > y) return c;
  return null;
};
/** 換倍數，並讓手指下的內容留在原位（不然一縮放就不知道看到哪裡）。 */
function zoomAt(z, cx, cy) {
  const wall = cols() >= 2;
  const before = scale;
  const page = pageAt(cx, cy);
  const top = page ? page.getBoundingClientRect().top : 0;
  const sx = window.scrollX;
  const sy = window.scrollY;
  zoom = z;
  apply();
  if (wall || cols() >= 2) {
    if (page) window.scrollBy(0, page.getBoundingClientRect().top - top);
  } else if (before > 0 && scale !== before) {
    const k = scale / before;
    window.scrollTo((sx + cx) * k - cx, (sy + cy) * k - cy);
  }
  tell({ type: "zoom", zoom });
}
const startPinch = (t) => ({ d: dist(t), z: zoom, live: false, stepped: false });
window.addEventListener("touchstart", (e) => {
  if (e.touches.length === 2) pinch = startPinch(e.touches);
}, { passive: true });
window.addEventListener("touchmove", (e) => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const d = dist(e.touches);
  if (!(pinch.d > 0)) {
    pinch.d = d;
    return;
  }
  const r = pinchStep(pinch, d / pinch.d, { vw: window.innerWidth, tab: tab(), wall: !!deckOf(), zmin: zmin() });
  if (!r) return;
  if (r.rebase) pinch.d = d;
  if (r.rebase) pinch.z = r.z;
  pinch.live = r.live;
  pinch.stepped = r.stepped;
  if (r.z !== zoom) zoomAt(r.z, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
}, { passive: false });
const endPinch = (e) => {
  if (!pinch) return;
  pinchEnd = Date.now();
  // 三指變兩指：從目前的指距重新起算；少於兩指＝這次開合結束
  pinch = e.touches && e.touches.length === 2 ? { ...startPinch(e.touches), stepped: pinch.stepped } : null;
};
window.addEventListener("touchend", endPinch);
window.addEventListener("touchcancel", endPinch);
// 縮圖牆裡點一頁＝回到 100% 並捲到那一頁
root.addEventListener("click", (e) => {
  const deck = deckOf();
  if (!deck || cols() < 2) return;
  // 剛縮放完 0.5 秒內的放開不算點擊（不然兩指一放開就誤開一頁）
  if (pinch || Date.now() - pinchEnd < 500) return;
  let page = e.target;
  while (page && page.parentElement !== deck) page = page.parentElement;
  if (!page) return;
  e.preventDefault();
  zoom = 1;
  apply();
  tell({ type: "zoom", zoom });
  page.scrollIntoView({ block: "start" });
}, true);
// 轉向或視窗變寬變窄：重新貼齊畫面寬度
let lastW = window.innerWidth;
window.addEventListener("resize", () => {
  if (window.innerWidth === lastW) return;
  lastW = window.innerWidth;
  fit();
});
window.addEventListener("pagehide", () => freeLast?.());
tell({ type: "ready" });
