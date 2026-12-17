/* global document, window, parent */
// 寰宇行動大學：App 內看 Word／PowerPoint（杜杜龍 2026-12-17「撤銷微軟的外掛，改用其他的開源外掛」）。
// 這支程式跑在「隔離的小框」裡（沒有登入資料、不能連任何網路），由外面的頁面把檔案內容傳進來畫出來。
// 用到的套件：docx-preview（Apache-2.0）、pptx-preview（ISC）、jszip（MIT）。打包方式見 ../build-office-frame.mjs。
import { renderAsync } from "docx-preview";
import { init } from "pptx-preview";

const root = document.getElementById("root");
let zoom = 1; // 使用者選的倍數
let base = 1; // 讓文件寬度剛好貼齊畫面的倍數
let preview = false;
const tell = (m) => parent.postMessage({ hgOffice: 1, ...m }, "*");
const apply = () => {
  root.style.zoom = String(base * zoom);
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
  root.style.zoom = "1";
  const w = root.scrollWidth;
  base = w > window.innerWidth ? window.innerWidth / w : 1;
  apply();
}
async function render(m) {
  preview = !!m.preview;
  if (preview) document.documentElement.style.overflow = "hidden";
  root.innerHTML = "";
  root.setAttribute("inert", "");
  if (m.kind === "docx") {
    await renderAsync(m.buf, root, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, renderComments: false, renderChanges: false, useBase64URL: true });
  } else {
    const width = Math.max(280, Math.min(window.innerWidth, 1280));
    const p = init(root, { width, height: Math.round((width * 9) / 16), mode: "list" });
    await p.preview(m.buf);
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
    zoom = Math.min(4, Math.max(0.5, Number(m.zoom) || 1));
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
  zoom = Math.min(4, Math.max(0.5, (pinch.z * dist(e.touches)) / pinch.d));
  apply();
  tell({ type: "zoom", zoom });
}, { passive: false });
window.addEventListener("touchend", () => {
  pinch = null;
});
tell({ type: "ready" });
