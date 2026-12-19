import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "@/lib/back-close";

/**
 * App 內看 PDF（杜杜龍 2026-12-17：文件不要跳去下載，要能在 App 裡直接看、按上下頁）。
 * 用開源的 pdf.js（檔案放網站自己的 /pdfjs/，用到才下載，不經過任何第三方網站——儲存櫃有「勿外流」的檔案）。
 * - PdfFirstPage：分享頁預覽區顯示第一頁。
 * - PdfViewer：全螢幕閱讀，下方「上一頁／下一頁」，手機返回鍵＝關閉。
 * Word、PPT、Excel 在 office-view（開源元件，不經過第三方）。
 */
export const isPdfItem = (it: { name: string; mime?: string }) => /\.(pdf|ai)$/i.test(it.name) || it.mime === "application/pdf";

type PdfPage = { getViewport: (o: { scale: number }) => { width: number; height: number }; render: (o: object) => { promise: Promise<void>; cancel: () => void }; getTextContent: () => Promise<{ items: { str?: string; hasEOL?: boolean }[] }> };
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage>; destroy: () => void };
type PdfLib = { getDocument: (o: object) => { promise: Promise<PdfDoc> } };
const W = () => window as unknown as { __hgPdf?: PdfLib };
let libP: Promise<PdfLib> | null = null;
function loadLib(): Promise<PdfLib> {
  libP ??= new Promise<PdfLib>((ok, fail) => {
    if (W().__hgPdf) return ok(W().__hgPdf!);
    window.addEventListener("hg-pdf-ready", () => ok(W().__hgPdf!), { once: true });
    const s = document.createElement("script");
    s.type = "module";
    s.src = "/pdfjs/loader.mjs";
    s.onerror = () => { libP = null; fail(new Error("load")); };
    document.head.appendChild(s);
  });
  return libP;
}
const docs = new Map<string, Promise<PdfDoc>>();
const openDoc = (url: string) => {
  let d = docs.get(url);
  if (!d) {
    d = loadLib().then((lib) => lib.getDocument({ url, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true }).promise);
    d.catch(() => docs.delete(url));
    docs.set(url, d);
  }
  return d;
};

/** 檔案總管上傳時用（杜杜龍 2026-12-19）：把還在電腦裡的 PDF 第一頁畫成封面圖（JPEG，長邊 640），順便回報總頁數；畫不出來就給 null，不擋上傳。 */
export async function pdfCoverOf(file: Blob): Promise<{ cover: Blob | null; pages: number }> {
  const url = URL.createObjectURL(file);
  try {
    return await pdfCoverAt(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** 同上，但讀網址（補做封面用：pdf.js 會分段讀，只抓第一頁需要的部分）。 */
export async function pdfCoverAt(url: string): Promise<{ cover: Blob | null; pages: number }> {
  try {
    const doc = await (await loadLib()).getDocument({ url, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true }).promise;
    try {
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 640 / Math.max(base.width, base.height) });
      const cv = document.createElement("canvas");
      cv.width = Math.max(2, Math.round(viewport.width));
      cv.height = Math.max(2, Math.round(viewport.height));
      const ctx = cv.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      return { cover: await new Promise<Blob | null>((r) => cv.toBlob((b) => r(b), "image/jpeg", 0.8)), pages: doc.numPages };
    } finally {
      doc.destroy();
    }
  } catch {
    return { cover: null, pages: 0 };
  }
}

/** 檔案總管上傳時用（第七批）：讀出還在電腦裡的 PDF 前幾頁的文字（給搜尋用），回傳一小段一小段的字（PDF 常常一個字一段，由呼叫端接起來）；讀不出來回空的。 */
export async function pdfTextOf(file: Blob, maxPages: number, maxChars: number): Promise<string[]> {
  const url = URL.createObjectURL(file);
  try {
    const doc = await (await loadLib()).getDocument({ url, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true }).promise;
    try {
      const out: string[] = [];
      let n = 0;
      for (let pg = 1; pg <= Math.min(doc.numPages, maxPages) && n < maxChars; pg++) {
        for (const it of (await (await doc.getPage(pg)).getTextContent()).items) {
          if (it.str) (out.push(it.str), (n += it.str.length));
          if (it.hasEOL) out.push(" ");
        }
        out.push(" ");
      }
      return out;
    } finally {
      doc.destroy();
    }
  } catch {
    return [];
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 把第 n 頁畫進畫布（寬度配合外框，高解析度）。回傳總頁數。 */
function usePdfPage(url: string, n: number, fit: "width" | "contain", zoom = 1) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [state, setState] = useState<{ pages: number; error: boolean; busy: boolean }>({ pages: 0, error: false, busy: true });
  useEffect(() => {
    let dead = false;
    let task: { cancel: () => void } | null = null;
    setState((s) => ({ ...s, busy: true, error: false }));
    openDoc(url)
      .then(async (doc) => {
        const page = await doc.getPage(Math.min(Math.max(1, n), doc.numPages));
        const cv = ref.current;
        // 量「外框」的寬度：閱讀器要量可捲動的那一層（標了 data-pdf-box），不能量緊貼畫布的那層——那層會跟著畫布變寬，倍數會越乘越大、最後整片白（杜杜龍 2026-12-17 回報）。
        const box = (cv?.closest("[data-pdf-box]") as HTMLElement | null) ?? cv?.parentElement;
        if (dead || !cv || !box) return;
        const base = page.getViewport({ scale: 1 });
        const bw = box.clientWidth || 360;
        const bh = box.clientHeight || 480;
        const css = (fit === "contain" ? Math.min(bw / base.width, bh / base.height) : bw / base.width) * zoom;
        // 放大時畫得更細，但畫布最寬 4096 點、總點數最多 1200 萬（超過手機會畫不出來變白）。
        const dpr = Math.min(3, window.devicePixelRatio || 1, 4096 / (base.width * css), Math.sqrt(12e6 / (base.width * base.height * css * css)));
        const vp = page.getViewport({ scale: css * dpr });
        // 先畫在看不到的暫存畫布，畫好才一次換上去：重畫的過程畫面不會先變白。
        const tmp = document.createElement("canvas");
        tmp.width = Math.round(vp.width);
        tmp.height = Math.round(vp.height);
        const t = page.render({ canvasContext: tmp.getContext("2d"), viewport: vp });
        task = t;
        await t.promise;
        if (dead) return;
        cv.width = tmp.width;
        cv.height = tmp.height;
        cv.style.width = `${Math.round(vp.width / dpr)}px`;
        cv.style.height = `${Math.round(vp.height / dpr)}px`;
        cv.getContext("2d")?.drawImage(tmp, 0, 0);
        if (!dead) setState({ pages: doc.numPages, error: false, busy: false });
      })
      .catch((e: { name?: string }) => {
        if (!dead && e?.name !== "RenderingCancelledException") setState((s) => ({ ...s, error: true, busy: false }));
      });
    return () => {
      dead = true;
      task?.cancel();
    };
  }, [url, n, fit, zoom]);
  return { ref, ...state };
}

export function PdfFirstPage({ url, fallback }: { url: string; /** 讀不出來時顯示的畫面（文件圖示）。 */ fallback: ReactNode }) {
  const p = usePdfPage(url, 1, "contain");
  if (p.error) return <>{fallback}</>;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "#2a2d2c", overflow: "hidden" }}>
      <canvas ref={p.ref} style={{ background: "#fff", opacity: p.busy ? 0 : 1, transition: "opacity 0.2s" }} />
      {p.busy ? <div style={{ position: "absolute", color: "#cfd6d2", font: "15px system-ui, sans-serif" }}>文件讀取中…</div> : null}
    </div>
  );
}

const BTN = { minHeight: 52, minWidth: 104, padding: "0 18px", borderRadius: 26, border: 0, background: "#2e8b57", color: "#fff", font: "800 17px system-ui, sans-serif", cursor: "pointer" } as const;
const ZOOM_MAX = 4;
const ZOOM_MIN = 0.1;
const GAP = 6;
/** 縮到 100% 以下＝小縮圖牆：一列放幾張（50%＝2 張、25%＝4 張、10%＝10 張）。 */
const thumbCols = (zoom: number) => (zoom >= 0.95 ? 1 : Math.min(10, Math.max(2, Math.round(1 / zoom))));

/** 小縮圖牆的一頁：捲到附近才畫（幾百頁的文件也不會卡）；點一下＝回到 100% 看那一頁。 */
function PdfThumb({ url, n, w, onPick }: { url: string; n: number; w: number; onPick: () => void }) {
  const box = useRef<HTMLButtonElement | null>(null);
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const [ratio, setRatio] = useState(1.414);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let dead = false;
    let started = false;
    let task: { cancel: () => void } | null = null;
    const io = new IntersectionObserver(
      (es) => {
        if (started || !es.some((e) => e.isIntersecting)) return;
        started = true;
        io.disconnect();
        openDoc(url)
          .then(async (doc) => {
            const page = await doc.getPage(n);
            const cv = cvRef.current;
            if (dead || !cv) return;
            const base = page.getViewport({ scale: 1 });
            const vp = page.getViewport({ scale: (w / base.width) * Math.min(2, window.devicePixelRatio || 1) });
            cv.width = Math.round(vp.width);
            cv.height = Math.round(vp.height);
            setRatio(base.height / base.width);
            const t = page.render({ canvasContext: cv.getContext("2d"), viewport: vp });
            task = t;
            await t.promise;
          })
          .catch(() => {});
      },
      { root: el.closest("[data-pdf-box]"), rootMargin: "400px" },
    );
    io.observe(el);
    return () => {
      dead = true;
      io.disconnect();
      task?.cancel();
    };
  }, [url, n, w]);
  return (
    <button ref={box} type="button" aria-label={`第 ${n} 頁`} onClick={onPick} style={{ position: "relative", width: w, height: Math.round(w * ratio), padding: 0, border: 0, background: "#fff", cursor: "pointer", overflow: "hidden" }}>
      <canvas ref={cvRef} style={{ width: "100%", height: "100%", display: "block" }} />
      {w >= 56 ? <span style={{ position: "absolute", right: 2, bottom: 2, padding: "0 5px", borderRadius: 8, background: "rgba(0,0,0,0.6)", color: "#fff", font: "700 11px system-ui, sans-serif" }}>{n}</span> : null}
    </button>
  );
}
export function PdfViewer({ url, title, onClose, extra }: { url: string; title: string; onClose: () => void; extra?: ReactNode }) {
  const [n, setN] = useState(1);
  // 放大倍數（杜杜龍 2026-12-17）：手機用兩指開合、電腦用下方的橫向拉桿（10%～400%）；放大後可以左右上下拖著看。
  // 縮到 100% 以下＝小縮圖牆（一次看很多頁，越縮越小；點一頁回到 100% 看那一頁）。
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const cols = thumbCols(zoom);
  const grid = cols > 1;
  const p = usePdfPage(url, n, "width", Math.max(1, zoom));
  const scroller = useRef<HTMLDivElement | null>(null);
  const [bw, setBw] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBw(el.clientWidth));
    ro.observe(el);
    setBw(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const cell = Math.max(16, Math.floor(((bw || 360) - GAP * (cols + 1)) / cols));
  useBackToClose(onClose);
  // 兩指開合：過程中先直接拉大／縮小畫面（順），手指放開才用新的倍數重畫清楚。
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let start = 0;
    let from = 1;
    let live = 1;
    let w0 = 0;
    let h0 = 0;
    // 兩指中間那一點在文件上的位置（比例）與在畫面上的位置：縮放時讓那一點留在手指下。
    let fx = 0;
    let fy = 0;
    let mx = 0;
    let my = 0;
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const down = (e: TouchEvent) => {
      const cv = p.ref.current;
      if (e.touches.length !== 2 || !cv) return;
      start = dist(e);
      from = live = zoomRef.current;
      w0 = cv.clientWidth;
      h0 = cv.clientHeight;
      const box = el.getBoundingClientRect();
      const r = cv.getBoundingClientRect();
      mx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left;
      my = (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top;
      fx = (mx + box.left - r.left) / (w0 || 1);
      fy = (my + box.top - r.top) / (h0 || 1);
    };
    const move = (e: TouchEvent) => {
      const cv = p.ref.current;
      if (e.touches.length !== 2 || !start || !cv) return;
      e.preventDefault();
      live = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, from * (dist(e) / start)));
      if (from < 0.95) return; // 縮圖牆：放開手指才換成新的大小
      cv.style.width = `${Math.round((w0 * live) / from)}px`;
      cv.style.height = `${Math.round((h0 * live) / from)}px`;
      el.scrollLeft = Math.max(0, (fx * w0 * live) / from - mx);
      el.scrollTop = Math.max(0, (fy * h0 * live) / from - my);
    };
    const up = () => {
      if (!start) return;
      start = 0;
      setZoom(Math.round(live * 20) / 20);
    };
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", up);
    return () => {
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", up);
    };
  }, [p.ref]);
  const go = (d: number) => {
    setN((v) => Math.min(Math.max(1, v + d), p.pages || 1));
    scroller.current?.scrollTo({ top: 0, left: 0 });
  };
  const first = n <= 1;
  const last = !!p.pages && n >= p.pages;
  return createPortal(
    <div role="dialog" aria-label={`閱讀文件：${title}`} style={{ position: "fixed", inset: 0, zIndex: 3000, background: "#1c1f1e", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "calc(env(safe-area-inset-top, 0px) + 8px) 12px 8px", color: "#fff" }}>
        <div style={{ flex: 1, minWidth: 0, font: "700 17px system-ui, sans-serif", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
        {extra}
        <button type="button" aria-label="關閉文件" onClick={onClose} style={{ ...BTN, minWidth: 0, background: "rgba(255,255,255,0.14)", display: "flex", alignItems: "center", gap: 6 }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          關閉
        </button>
      </div>
      <div ref={scroller} data-pdf-box="1" style={{ flex: 1, minHeight: 0, overflow: "auto", WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y", overscrollBehavior: "contain" }}>
        <div style={{ minWidth: "100%", width: "max-content", display: grid ? "none" : "flex", justifyContent: "center", alignItems: "flex-start" }}>
          <canvas ref={p.ref} style={{ background: "#fff", display: "block" }} />
        </div>
        {grid && p.pages ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: GAP, padding: GAP, alignItems: "flex-start" }}>
            {Array.from({ length: p.pages }, (_, i) => (
              <PdfThumb key={`${cols}-${cell}-${i}`} url={url} n={i + 1} w={cell} onPick={() => { setN(i + 1); setZoom(1); scroller.current?.scrollTo({ top: 0, left: 0 }); }} />
            ))}
          </div>
        ) : null}
        {p.error ? <div style={{ color: "#fff", padding: 24, textAlign: "center", font: "16px system-ui, sans-serif" }}>這份文件讀不出來，請改按「下載」。</div> : null}
      </div>
      <div style={{ padding: "8px 12px calc(env(safe-area-inset-bottom, 0px) + 10px)", background: "#141716", display: "flex", flexDirection: "column", gap: 8 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 10, color: "#fff", font: "700 15px system-ui, sans-serif" }}>
          <span style={{ whiteSpace: "nowrap" }}>大小</span>
          <input type="range" aria-label="放大縮小" min={ZOOM_MIN * 100} max={ZOOM_MAX * 100} step={5} value={Math.round(zoom * 100)} onChange={(e) => setZoom(Number(e.target.value) / 100)} style={{ flex: 1, height: 32, accentColor: "#2e8b57" }} />
          <span style={{ width: 52, textAlign: "right" }}>{Math.round(zoom * 100)}%</span>
        </label>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <button type="button" onClick={() => go(-1)} disabled={first || grid} style={{ ...BTN, opacity: first || grid ? 0.4 : 1 }}>上一頁</button>
          <div aria-live="polite" style={{ color: "#fff", font: "700 17px system-ui, sans-serif" }}>{!p.pages ? "讀取中…" : grid ? `共 ${p.pages} 頁・點一頁放大` : `${n} / ${p.pages}`}</div>
          <button type="button" onClick={() => go(1)} disabled={last || grid} style={{ ...BTN, opacity: last || grid ? 0.4 : 1 }}>下一頁</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
