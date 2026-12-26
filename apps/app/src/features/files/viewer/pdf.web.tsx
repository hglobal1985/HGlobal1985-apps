/**
 * 看 PDF：一頁接一頁往下捲，捲到附近才畫（幾百頁也不卡）。兩指放大縮小；縮到一半以下變成一次看很多頁，點一頁回到那一頁。
 * 用開源的 pdf.js，放在自己網站的 /pdfjs/，檔案不經過任何第三方。
 */
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { paper } from "./paper.ts";
import { Bar, Note } from "./parts.tsx";

type Shape = { width: number; height: number };
type PdfPage = { getViewport: (o: { scale: number }) => Shape; render: (o: object) => { promise: Promise<void>; cancel: () => void } };
export type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage>; destroy: () => void };
type PdfLib = { getDocument: (o: object) => { promise: Promise<PdfDoc> } };

const win = window as unknown as { __hgPdf?: PdfLib };
let lib: Promise<PdfLib> | null = null;
/** 讀 PDF 的程式：第一次用到才下載。 */
export function loadPdf(): Promise<PdfLib> {
  return (lib ??= new Promise<PdfLib>((ok, no) => {
    if (win.__hgPdf) return ok(win.__hgPdf);
    window.addEventListener("hg-pdf-ready", () => ok(win.__hgPdf!), { once: true });
    const s = Object.assign(document.createElement("script"), { type: "module", src: "/pdfjs/loader.mjs" });
    const bad = () => {
      lib = null;
      no(new Error("看文件的程式下載不下來，請檢查網路再試一次"));
    };
    s.onerror = bad;
    // iOS 16.0～16.3 下載得到、卻讀不懂新的寫法：不會說「失敗」，不檢查的話會一直停在「正在打開」。
    s.onload = () => void (win.__hgPdf || bad());
    document.head.append(s);
  }));
}
export const openPdf = async (url: string): Promise<PdfDoc> => (await loadPdf()).getDocument({ url, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, withCredentials: true }).promise;

const [MIN, MAX, GAP] = [0.1, 4, 8];
/** 縮到一半以下：一列放幾頁。 */
const colsOf = (zoom: number): number => (zoom >= 0.95 ? 1 : Math.min(10, Math.max(2, Math.round(1 / zoom))));

export function PdfView({ url }: { url: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [error, setError] = useState("");
  const [shape, setShape] = useState(1.414);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState(1);
  useEffect(() => {
    let [on, mine] = [true, null as PdfDoc | null];
    openPdf(url).then(
      async (d) => {
        mine = d;
        const v = (await d.getPage(1)).getViewport({ scale: 1 });
        if (!on) return;
        setShape(v.height / v.width);
        setDoc(d);
      },
      () => on && setError("這份文件讀不出來，請按「下載」。"),
    );
    return () => {
      on = false;
      mine?.destroy();
    };
  }, [url]);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  usePinch(box, zoom, setZoom);
  const cols = colsOf(zoom);
  const w = Math.floor(((width - GAP * (cols + 1)) / cols) * Math.max(1, zoom));
  const jump = useKeep(box, `${w}`);
  const pick = (n: number) => {
    if (cols === 1) return;
    jump(n);
    setZoom(1);
  };
  return (
    <>
      <div ref={box} onScroll={() => setAt(pageAt(box.current!))} style={{ flex: 1, minHeight: 0, overflow: "auto", overscrollBehavior: "contain", touchAction: "pan-x pan-y", background: paper.wall }}>
        {error ? <Note text={error} /> : !doc || !width ? <Note text="正在打開文件…" /> : null}
        {doc && width ? (
          <div data-pages style={{ display: "flex", flexWrap: "wrap", gap: GAP, padding: GAP, width: cols === 1 ? w + GAP * 2 : undefined, minWidth: "100%", boxSizing: "border-box", justifyContent: "center", transformOrigin: "0 0" }}>
            {Array.from({ length: doc.numPages }, (_, i) => (
              <Page key={i} doc={doc} n={i + 1} w={w} shape={shape} label={cols > 1 && w >= 56} onPick={pick} />
            ))}
          </div>
        ) : null}
      </div>
      <Bar text={doc ? (cols > 1 ? `共 ${doc.numPages} 頁，點一頁放大` : `${at} / ${doc.numPages}`) : ""} value={(zoom - MIN) / (MAX - MIN)} onChange={(v) => setZoom(MIN + v * (MAX - MIN))} percent={Math.round(zoom * 100)} />
    </>
  );
}
/** 現在看到第幾頁：畫面中間壓著的那一頁。 */
function pageAt(el: HTMLElement): number {
  const mid = el.scrollTop + el.clientHeight / 2;
  const list = [...el.querySelectorAll<HTMLElement>("[data-page]")];
  const i = list.findIndex((p) => p.offsetTop + p.offsetHeight >= mid);
  return i < 0 ? list.length || 1 : i + 1;
}

/** 丟掉一張畫布。先縮成 0：iPhone 的畫布總共只給幾百 MB，只拿掉的話要等很久才還回來，後面的頁會畫不出來變白。 */
function drop(cv: HTMLCanvasElement | null): void {
  if (!cv) return;
  cv.width = cv.height = 0;
  cv.remove();
}

/** 一頁：靠近畫面才畫，離遠了就清掉（手機記憶體有限）。 */
function Page({ doc, n, w, shape, label, onPick }: { doc: PdfDoc; n: number; w: number; shape: number; label: boolean; onPick: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [mine, setMine] = useState(shape);
  useEffect(() => {
    const el = box.current!;
    const io = new IntersectionObserver(([e]) => setNear(!!e?.isIntersecting), { root: el.closest("[data-pages]")?.parentElement, rootMargin: "900px 200px" });
    io.observe(el);
    return () => {
      io.disconnect();
      drop(el.querySelector("canvas"));
    };
  }, []);
  useEffect(() => {
    const el = box.current!;
    if (!near) return drop(el.querySelector("canvas"));
    let [on, task] = [true, null as { cancel: () => void } | null];
    // 先畫在看不到的畫布，畫好才換上去：重畫時不會先閃白。
    const cv = document.createElement("canvas");
    void (async () => {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const [long, k] = [base.height / base.width, w / base.width];
      // 畫得比螢幕細，但最寬 4096 點、總共 1200 萬點（超過手機會畫不出來變白）。
      const dpr = Math.min(3, devicePixelRatio || 1, 4096 / w, Math.sqrt(12e6 / (w * w * long)));
      const v = page.getViewport({ scale: k * dpr });
      if (!on) return;
      Object.assign(cv, { width: Math.round(v.width), height: Math.round(v.height) });
      cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
      const t = page.render({ canvasContext: cv.getContext("2d"), viewport: v });
      task = t;
      await t.promise;
      if (!on) return drop(cv);
      setMine(long);
      drop(el.querySelector("canvas"));
      el.prepend(cv);
    })().catch(() => drop(cv)); // 捲走了就取消，不是錯誤
    return () => {
      on = false;
      task?.cancel();
    };
  }, [doc, n, w, near]);
  return (
    <div ref={box} data-page={n} role={label ? "button" : undefined} aria-label={`第 ${n} 頁`} onClick={() => onPick(n)} style={{ position: "relative", width: w, height: Math.round(w * mine), background: "white", flexShrink: 0 }}>
      {label ? <span style={{ position: "absolute", right: 3, bottom: 3, padding: "0 6px", borderRadius: 8, background: "rgba(0,0,0,.6)", color: "white", fontSize: 11, fontWeight: 700 }}>{n}</span> : null}
    </div>
  );
}

/** 大小變了以後，本來看的那一頁還在原地；回傳「等一下跳到第幾頁」。 */
function useKeep(box: RefObject<HTMLDivElement | null>, key: string): (n: number) => void {
  const seen = useRef({ n: 1, part: 0 });
  const next = useRef<number | null>(null);
  useEffect(() => {
    const el = box.current!;
    const note = () => {
      const n = pageAt(el);
      const p = el.querySelector<HTMLElement>(`[data-page="${n}"]`);
      if (p) seen.current = { n, part: (el.scrollTop + el.clientHeight / 2 - p.offsetTop) / (p.offsetHeight || 1) };
    };
    el.addEventListener("scroll", note, { passive: true });
    return () => el.removeEventListener("scroll", note);
  }, [box]);
  useLayoutEffect(() => {
    const el = box.current!;
    const { n, part } = next.current ? { n: next.current, part: null } : seen.current;
    next.current = null;
    const p = el.querySelector<HTMLElement>(`[data-page="${n}"]`);
    if (p) el.scrollTop = part === null ? p.offsetTop - GAP : p.offsetTop + p.offsetHeight * part - el.clientHeight / 2;
  }, [box, key]);
  return useCallback((n) => void (next.current = n), []);
}
/** 兩指開合：過程中直接拉大畫面（順），放開才用新的大小重畫清楚。 */
function usePinch(box: RefObject<HTMLDivElement | null>, zoom: number, setZoom: (z: number) => void): void {
  const now = useRef(zoom);
  useEffect(() => {
    now.current = zoom;
  }, [zoom]);
  useEffect(() => {
    const el = box.current!;
    let [gap, k] = [0, 1];
    const pages = () => el.querySelector<HTMLElement>("[data-pages]");
    const far = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const down = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      gap = far(e);
      k = 1;
      const r = pages()?.getBoundingClientRect();
      const [x, y] = [(e.touches[0]!.clientX + e.touches[1]!.clientX) / 2, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2];
      if (r) pages()!.style.transformOrigin = `${x - r.left}px ${y - r.top}px`;
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !gap) return;
      e.preventDefault();
      k = Math.min(MAX / now.current, Math.max(MIN / now.current, far(e) / gap));
      pages()!.style.transform = `scale(${k})`;
    };
    const up = () => {
      if (!gap) return;
      gap = 0;
      pages()!.style.transform = "";
      setZoom(Math.min(MAX, Math.max(MIN, Math.round(now.current * k * 20) / 20)));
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
  }, [box, setZoom]);
}
