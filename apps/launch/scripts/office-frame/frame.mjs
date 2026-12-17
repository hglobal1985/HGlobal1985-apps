/* global document, window, parent, ResizeObserver */
// 寰宇行動大學：App 內看 Word／PowerPoint（杜杜龍 2026-12-17「撤銷微軟的外掛，改用其他的開源外掛」）。
// 這支程式跑在「隔離的小框」裡（沒有登入資料、不能連任何網路），由外面的頁面把檔案內容傳進來畫出來。
// Word 用套件 docx-preview（Apache-2.0）；簡報（PowerPoint）是自己寫的顯示程式 ./pptx-render.mjs（只用 jszip（MIT）解壓縮）。打包方式見 ../build-office-frame.mjs。
import { renderAsync } from "docx-preview";
import { renderPptx } from "./pptx-render.mjs";

const root = document.getElementById("root");
let zoom = 1; // 使用者選的倍數
let base = 1; // 讓文件寬度剛好貼齊畫面的倍數
let preview = false;
let freeLast = null; // 釋放上一份簡報佔用的圖片記憶體
const tell = (m) => parent.postMessage({ hgOffice: 1, ...m }, "*");
const ZMIN = 0.1;
const GAP = 8;
/** 簡報縮到 100% 以下＝小縮圖牆：一列放幾張（50%＝2 張、25%＝4 張、10%＝10 張）。 */
const cols = () => (zoom >= 0.95 ? 1 : Math.min(10, Math.max(2, Math.round(1 / zoom))));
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
  const n = deck && !preview ? cols() : 1;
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
  apply();
}
async function render(m) {
  preview = !!m.preview;
  if (preview) document.documentElement.style.overflow = "hidden";
  root.innerHTML = "";
  freeLast?.();
  freeLast = null;
  root.setAttribute("inert", "");
  if (m.kind === "docx") {
    await renderAsync(m.buf, root, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, renderComments: false, renderChanges: false, useBase64URL: true });
  } else {
    // 簡報：一頁一頁畫（每頁之間讓出執行緒，不會卡住）；第一頁畫好就先讓外面顯示，其餘繼續往下畫。小預覽只畫前 2 頁。
    const r = await renderPptx(m.buf, root, {
      limit: preview ? 2 : Infinity,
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
    zoom = Math.min(4, Math.max(ZMIN, Number(m.zoom) || 1));
    apply();
  } else if (m.type === "render") {
    render(m).then(
      () => tell({ type: "done" }),
      (e) => tell({ type: "error", message: String((e && e.message) || e).slice(0, 200) }),
    );
  }
});
// 手機兩指開合放大縮小（倍數回報給外面的拉桿）
let pinch = null;
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
window.addEventListener("touchstart", (e) => {
  if (e.touches.length === 2) pinch = { d: dist(e.touches), z: zoom };
}, { passive: true });
window.addEventListener("touchmove", (e) => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  zoom = Math.min(4, Math.max(ZMIN, (pinch.z * dist(e.touches)) / pinch.d));
  apply();
  tell({ type: "zoom", zoom });
}, { passive: false });
window.addEventListener("touchend", () => {
  pinch = null;
});
// 縮圖牆裡點一頁＝回到 100% 並捲到那一頁
root.addEventListener("click", (e) => {
  const deck = root.querySelector(".hg-pptx");
  if (!deck || preview || cols() < 2) return;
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
