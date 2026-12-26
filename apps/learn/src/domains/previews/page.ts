/**
 * /office/cover?k=pptx|docx|pdf|text&u=<檔案的短期網址>：只給雲端瀏覽器開的「畫第一頁」（media/shots.ts 的 firstPage）。
 * 公開，但裡面沒有任何資料；要畫的檔案由 u 帶進來，只收本站簽過名的檔案網址，檔案不會交給任何第三方。
 * 畫好以後第一頁那一塊叫 #first，window.__first.state 變成 done。
 */
import { OFFICE_VER } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";

const SCRIPT = `
const q = new URLSearchParams(location.search);
const [u, k] = [q.get("u") || "", q.get("k")];
const set = (s) => { window.__first = s; };
set({ state: "loading" });
const fail = (m) => set({ state: "error", message: String((m && m.message) || m).slice(0, 200) });
const settle = async () => { for (let i = 0; i < 3; i++) { try { await document.fonts.ready; } catch {} await new Promise((r) => setTimeout(r, 300)); } };
const root = document.getElementById("root");
// 雲端瀏覽器沒有微軟正黑體、標楷體、新細明體，字會變寬、跑版：載入免費的網路字型，借用原本字型的名字。
const FONTS = [
  ["Noto+Sans+TC:wght@400;700", ["Noto Sans TC", "Microsoft JhengHei", "微軟正黑體", "Microsoft JhengHei UI", "PingFang TC", "Heiti TC", "黑體-繁", "Microsoft YaHei", "微软雅黑", "Helvetica Neue", "Helvetica Neue Medium", "Helvetica", "Arial", "Calibri", "Calibri Light", "Segoe UI", "Century Gothic", "Verdana", "Tahoma", "等线", "Yu Gothic"]],
  ["LXGW+WenKai+TC:wght@400;700", ["標楷體", "DFKai-SB", "BiauKai", "KaiTi", "楷体", "Kaiti TC", "楷體-繁"]],
  ["Noto+Serif+TC:wght@400;700", ["新細明體", "PMingLiU", "細明體", "MingLiU", "Times New Roman", "Cambria", "宋体", "SimSun"]],
];
const fonts = (async () => {
  try {
    const css = await Promise.all(FONTS.map(async ([family, names]) => {
      const t = await (await fetch("https://fonts.googleapis.com/css2?family=" + family + "&display=block")).text();
      return names.map((n) => t.replace(/font-family: '[^']+'/g, "font-family: '" + n + "'")).join("\\n");
    }));
    const st = document.createElement("style");
    st.textContent = css.join("\\n");
    document.head.appendChild(st);
  } catch {}
})();
const file = async () => {
  const r = await fetch(u);
  if (!r.ok) throw Error("讀不到檔案（" + r.status + "）");
  return r.arrayBuffer();
};
const pdf = async (lib) => {
  const doc = await lib.getDocument({ url: u, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true }).promise;
  const p = await doc.getPage(1);
  const one = p.getViewport({ scale: 1 });
  const viewport = p.getViewport({ scale: 1400 / Math.max(one.width, one.height) });
  const c = document.createElement("canvas");
  c.id = "first";
  c.width = Math.round(viewport.width);
  c.height = Math.round(viewport.height);
  c.style.width = Math.round(viewport.width / 1.5) + "px";
  root.appendChild(c);
  await p.render({ canvasContext: c.getContext("2d"), viewport }).promise;
  set({ state: "done", pages: doc.numPages });
};
const text = async () => {
  const buf = await file();
  let t;
  try { t = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { t = new TextDecoder("big5").decode(buf); }
  await fonts;
  const d = document.createElement("div");
  d.id = "first";
  d.className = "paper";
  d.textContent = t.replace(/^\\ufeff/, "").trim().slice(0, 2400);
  root.appendChild(d);
  await settle();
  set({ state: "done" });
};
const office = () => {
  window.addEventListener("message", async (ev) => {
    const m = ev.data;
    if (ev.source !== window || !m || m.hgOffice !== 1) return;
    if (m.type === "ready") {
      try {
        await fonts;
        const buf = await file();
        window.postMessage({ hgOffice: 1, type: "render", kind: k, preview: true, buf }, "*", [buf]);
      } catch (e) { fail(e); }
    } else if (m.type === "done" && window.__first.state === "loading") {
      const first = document.querySelector(k === "docx" ? ".docx-wrapper>section.docx" : ".hg-pptx>div");
      if (!first) return fail("找不到第一頁");
      first.id = "first";
      set({ state: "drawing" });
      await settle();
      set({ state: "done" });
    } else if (m.type === "error") fail(m.message || "畫不出來");
  });
  const s = document.createElement("script");
  s.type = "module";
  s.src = "/office/office-${OFFICE_VER}.min.mjs";
  s.onerror = () => fail("顯示程式載入失敗");
  document.body.appendChild(s);
};
if (!u.startsWith("/api/v2/locker/raw?")) fail("檔案網址不正確");
else if (k === "pdf") {
  window.addEventListener("hg-pdf-ready", () => pdf(window.__hgPdf).catch(fail), { once: true });
  import("/pdfjs/loader.mjs").catch(fail);
} else if (k === "text") text().catch(fail);
else if (k === "pptx" || k === "docx") office();
else fail("不支援的格式");
`;
const STYLE = `html,body{margin:0;background:#fff}
.docx-wrapper{background:#fff!important;padding:0!important}.docx-wrapper>section.docx{margin:0!important;box-shadow:none!important}
.hg-pptx{padding:0!important}.hg-pptx>div{box-shadow:none!important;margin:0!important}
.paper{box-sizing:border-box;width:794px;height:1123px;overflow:hidden;padding:72px 64px;font:20px/1.8 "Noto Sans TC",sans-serif;color:#222;white-space:pre-wrap;overflow-wrap:anywhere}`;

/** 這一頁在我們的網址上畫別人的文件：只准跑上面這一段程式，文件裡面藏的一律不准。 */
const only = async (): Promise<string> => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(SCRIPT)))))}'`;
export const coverPage = async (_c: Ctx): Promise<Response> =>
  new Response(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><title>封面</title><style>${STYLE}</style></head><body><div id="root"></div><script>${SCRIPT}</script></body></html>`, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "content-security-policy": `default-src 'self'; script-src 'self' ${await only()}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data: https://fonts.gstatic.com; worker-src 'self' blob:; connect-src 'self' https://fonts.googleapis.com; frame-ancestors 'none'`,
    },
  });
