import { useEffect, useRef, useState, type ReactNode } from "react";
import { BTN, Shell } from "./file-view.web";
import { openBook, slimOffice, type Book, type Sheet, type SlimProgress } from "./office-zip";

/**
 * App 內看 Word／PowerPoint／Excel（杜杜龍 2026-12-17「撤銷微軟的外掛，改用其他的開源外掛」）。
 * - 檔案內容只在自己的網站與使用者的瀏覽器之間傳，不經過任何第三方（儲存櫃有「勿外流」的檔案）。
 * - Word、PPT：開源元件 docx-preview、pptx-preview，放在網站自己的 /office/；跑在「隔離的小框」裡——
 *   小框拿不到登入資料、也連不到任何網路，文件裡就算藏了惡意內容也碰不到會員帳號。
 * - Excel：自己讀格子內容（office-zip 的 openBook），不靠外部套件。
 * - 大檔（50～150MB）：只抓需要的部分、影片聲音不抓、大圖先縮小（office-zip 的 slimOffice）。
 * - 舊版格式（.doc／.ppt／.xls）開源元件讀不了：按鈕灰色並說明。
 */
export type OfficeItem = { name: string; bytes?: number | null };
export const isOfficeItem = (it: { name: string }) => /\.(docx?|pptx?|xlsx?)$/i.test(it.name);
const kindOf = (name: string) => (/\.docx$/i.test(name) ? "docx" : /\.pptx$/i.test(name) ? "pptx" : /\.xlsx$/i.test(name) ? "xlsx" : null);
/** 不能在站內看的原因（能看就回傳 undefined）。 */
export const officeOff = (it: OfficeItem): string | undefined => {
  const old = /\.(doc|ppt|xls)$/i.exec(it.name)?.[1]?.toLowerCase();
  return old ? `舊版格式（.${old}）沒辦法在這裡看，請按「下載」，或另存成 .${old}x／PDF 再上傳` : undefined;
};
/** 預覽區自動顯示第一個畫面的大小上限：太大的不自動下載（省流量），按「打開文件」才讀。 */
const AUTO_MAX = 20 * 1024 * 1024;
export const officeAutoPreview = (it: OfficeItem) => !officeOff(it) && (it.bytes ?? 0) > 0 && (it.bytes ?? 0) <= AUTO_MAX;

/** 只把我們自己寫的中文原因給使用者看；元件丟出來的英文錯誤一律換成白話。 */
const why = (e: unknown) => {
  const m = (e as Error)?.message ?? "";
  return /[\u4e00-\u9fff]/.test(m) ? m : "這份文件讀不出來";
};
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
type Doc = { buf: ArrayBuffer; skippedMedia: number; shrunk: number };
// 只記住最近開的一份（省記憶體）
let last: { url: string; p: Promise<Doc> } | null = null;
function useSlim(url: string, on: boolean) {
  const [s, setS] = useState<{ doc: Doc | null; error: string; prog: SlimProgress }>({ doc: null, error: "", prog: { got: 0, all: 0, note: "準備中…" } });
  useEffect(() => {
    if (!on) return;
    let dead = false;
    const report = (prog: SlimProgress) => !dead && setS((x) => ({ ...x, prog }));
    if (last?.url !== url) {
      const cur = { report };
      const p = slimOffice(url, (pr) => cur.report(pr));
      listeners.set(p, cur);
      p.catch(() => last?.p === p && (last = null));
      last = { url, p };
    } else {
      const cur = listeners.get(last.p);
      if (cur) cur.report = report;
    }
    setS((x) => ({ ...x, doc: null, error: "" }));
    last.p.then((doc) => !dead && setS((x) => ({ ...x, doc })), (e: unknown) => !dead && setS((x) => ({ ...x, error: why(e) })));
    return () => {
      dead = true;
    };
  }, [url, on]);
  return s;
}
const listeners = new WeakMap<Promise<Doc>, { report: (p: SlimProgress) => void }>();

/** 小框裡那支程式的版本號＝/office/office-<版本號>.min.mjs。要跟 apps/launch/scripts/build-office-frame.mjs 的 VER 一樣；
 *  檔名帶版本號，預覽版的新程式才不會蓋到正式站正在用的那一份。 */
const OFFICE_VER = 6;
const frameDoc = (preview: boolean) => {
  const o = window.location.origin;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${o}/office/; style-src 'unsafe-inline'; img-src blob: data:; font-src data: blob:"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#e9ecea;${preview ? "overflow:hidden" : "overflow:auto;-webkit-overflow-scrolling:touch"}}.docx-wrapper{background:#e9ecea!important;padding:8px!important}.docx-wrapper>section.docx{margin-bottom:8px!important}</style></head><body><div id="root"></div><script type="module" src="${o}/office/office-${OFFICE_VER}.min.mjs"></script></body></html>`;
};
type FrameMsg = { hgOffice?: number; type?: string; zoom?: number; zmin?: number; message?: string; page?: number; pages?: number };
/** 隔離的小框：把瘦身後的檔案內容傳進去畫。 */
function Frame({ doc, kind, preview, zoom, onZoom, onZmin, title }: { doc: Doc; kind: "docx" | "pptx"; preview: boolean; zoom: number; onZoom?: (z: number) => void; onZmin?: (z: number) => void; title: string }) {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const [st, setSt] = useState<"draw" | "done" | "error">("draw");
  const [pg, setPg] = useState(""); // 簡報排版進度（第幾頁／共幾頁）
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const cb = useRef(onZoom);
  cb.current = onZoom;
  const cbMin = useRef(onZmin);
  cbMin.current = onZmin;
  useEffect(() => {
    const on = (ev: MessageEvent) => {
      const w = ref.current?.contentWindow;
      const m = ev.data as FrameMsg | null;
      if (!w || ev.source !== w || !m || m.hgOffice !== 1) return;
      if (m.type === "ready") w.postMessage({ hgOffice: 1, type: "render", kind, preview, buf: doc.buf }, "*");
      else if (m.type === "done") {
        setSt("done");
        w.postMessage({ hgOffice: 1, type: "zoom", zoom: zoomRef.current }, "*");
      } else if (m.type === "progress" && m.page && m.pages) setPg(`第 ${m.page}／${m.pages} 頁`);
      else if (m.type === "error") setSt((v) => (v === "done" ? v : "error")); // 已經畫出前面幾頁就不蓋掉
      else if (m.type === "zoom" && typeof m.zoom === "number") cb.current?.(m.zoom);
      else if (m.type === "zmin" && typeof m.zmin === "number" && m.zmin >= 0.1 && m.zmin <= 1) cbMin.current?.(m.zmin);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [doc, kind, preview]);
  useEffect(() => {
    if (st === "done") ref.current?.contentWindow?.postMessage({ hgOffice: 1, type: "zoom", zoom }, "*");
  }, [zoom, st]);
  return (
    <div style={{ position: "relative", flex: 1, minHeight: 0, width: "100%", height: "100%", background: "#e9ecea" }}>
      <iframe ref={ref} title={title} sandbox={preview ? "allow-scripts" : "allow-scripts allow-popups allow-popups-to-escape-sandbox"} srcDoc={frameDoc(preview)} tabIndex={preview ? -1 : undefined} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, pointerEvents: preview ? "none" : undefined }} />
      {st === "done" ? null : (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", color: "#3c4541", font: "16px system-ui, sans-serif", background: "#e9ecea" }}>{st === "draw" ? `正在排版…${pg ? ` ${pg}` : ""}` : "這份文件畫不出來，請改按「下載」。"}</div>
      )}
    </div>
  );
}

function Loading({ prog, dark }: { prog: SlimProgress; dark: boolean }) {
  const pct = prog.all ? Math.round((prog.got / prog.all) * 100) : 0;
  return (
    <div role="status" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: 24, color: dark ? "#fff" : "#3c4541", font: "16px system-ui, sans-serif", textAlign: "center" }}>
      <div>{prog.note}</div>
      {prog.all ? (
        <>
          <div style={{ width: "min(320px, 80%)", height: 10, borderRadius: 5, background: dark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.12)", overflow: "hidden" }}>
            <div style={{ width: `${pct}%`, height: "100%", background: "#2e8b57" }} />
          </div>
          <div style={{ fontSize: 14, opacity: 0.8 }}>{mb(prog.got)}／{mb(prog.all)}（{pct}%）</div>
        </>
      ) : null}
    </div>
  );
}

// ───────── Excel ─────────
function useBook(url: string, on: boolean) {
  const [s, setS] = useState<{ book: Book | null; error: string }>({ book: null, error: "" });
  useEffect(() => {
    if (!on) return;
    let dead = false;
    setS({ book: null, error: "" });
    openBook(url).then((book) => !dead && setS({ book, error: "" }), (e: unknown) => !dead && setS({ book: null, error: why(e) }));
    return () => {
      dead = true;
    };
  }, [url, on]);
  return s;
}
function useSheet(book: Book | null, i: number) {
  const [s, setS] = useState<{ sheet: Sheet | null; error: string }>({ sheet: null, error: "" });
  useEffect(() => {
    if (!book) return;
    let dead = false;
    setS({ sheet: null, error: "" });
    book.load(i).then((sheet) => !dead && setS({ sheet, error: "" }), (e: unknown) => !dead && setS({ sheet: null, error: why(e) }));
    return () => {
      dead = true;
    };
  }, [book, i]);
  return s;
}
const colName = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
const TH = { position: "sticky", background: "#dfe5e1", color: "#4a544f", fontWeight: 700, border: "1px solid #c3ccc7", padding: "2px 6px", textAlign: "center" } as const;
function Grid({ sheet, max, zoom }: { sheet: Sheet; max: number; zoom: number }) {
  const cols = Array.from({ length: Math.max(sheet.cols, 1) }, (_, i) => i);
  return (
    <table style={{ borderCollapse: "collapse", font: "14px system-ui, sans-serif", color: "#1c1f1e", background: "#fff", zoom }}>
      <thead>
        <tr>
          <th style={{ ...TH, top: 0, left: 0, zIndex: 3 }} />
          {cols.map((c) => <th key={c} style={{ ...TH, top: 0, zIndex: 2 }}>{colName(c)}</th>)}
        </tr>
      </thead>
      <tbody>
        {sheet.rows.slice(0, max).map((row, r) => (
          <tr key={r}>
            <th style={{ ...TH, left: 0, zIndex: 1 }}>{r + 1}</th>
            {cols.map((c) => <td key={c} style={{ border: "1px solid #d5dcd8", padding: "3px 8px", whiteSpace: "pre-wrap", maxWidth: 360, minWidth: 48, verticalAlign: "top", wordBreak: "break-word" }}>{row[c] ?? ""}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 分享頁預覽區：顯示文件第一個畫面（不能操作，手指在上面仍然是滑動頁面）。只給不大的檔案用（officeAutoPreview）。 */
export function OfficePreview({ url, name }: { url: string; name: string }) {
  const kind = kindOf(name);
  const slim = useSlim(url, kind === "docx" || kind === "pptx");
  const bk = useBook(url, kind === "xlsx");
  const sh = useSheet(bk.book, 0);
  const error = slim.error || bk.error || sh.error;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#e9ecea", display: "flex", flexDirection: "column", pointerEvents: "none" }}>
      {error ? (
        <div style={{ margin: "auto", padding: 24, textAlign: "center", color: "#3c4541", font: "15px system-ui, sans-serif" }}>{error}</div>
      ) : kind === "xlsx" ? (
        sh.sheet ? <Grid sheet={sh.sheet} max={40} zoom={0.8} /> : <Loading prog={{ got: 0, all: 0, note: "正在讀取試算表…" }} dark={false} />
      ) : slim.doc && kind ? (
        <Frame doc={slim.doc} kind={kind as "docx" | "pptx"} preview zoom={1} title={`文件預覽：${name}`} />
      ) : (
        <Loading prog={slim.prog} dark={false} />
      )}
    </div>
  );
}

const TAB = { ...BTN, minHeight: 44, borderRadius: 22, padding: "0 16px", font: "700 15px system-ui, sans-serif", whiteSpace: "nowrap", flexShrink: 0 } as const;
/** 全螢幕看文件：下方「大小」拉桿（最大 400%；簡報縮到 100% 以下＝小縮圖牆，最小＝手機直放一排 3 頁的程度，由小框依螢幕寬度回報；Word／Excel 最小 10%），手機可兩指開合；手機返回鍵＝關閉。 */
export function OfficeViewer({ url, title, onClose, extra }: { url: string; title: string; onClose: () => void; extra?: ReactNode }) {
  const kind = kindOf(title);
  const [zoom, setZoom] = useState(1);
  const [zmin, setZmin] = useState(0.1); // 拉桿最左邊：簡報由小框回報（手機直放＝30%）
  const [tab, setTab] = useState(0);
  const slim = useSlim(url, kind === "docx" || kind === "pptx");
  const bk = useBook(url, kind === "xlsx");
  const sh = useSheet(bk.book, tab);
  const error = slim.error || bk.error;
  const notes = slim.doc ? [slim.doc.skippedMedia ? `有 ${slim.doc.skippedMedia} 個影片／聲音在這裡不播放` : "", slim.doc.shrunk ? "圖片已縮小顯示" : ""].filter(Boolean) : [];
  return (
    <Shell
      title={title}
      label="閱讀文件"
      onClose={onClose}
      extra={extra}
      footer={
        <div style={{ background: "#141716", padding: "8px 12px calc(env(safe-area-inset-bottom, 0px) + 10px)" }}>
          {kind === "xlsx" && bk.book && bk.book.names.length > 1 ? (
            <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 8 }}>
              {bk.book.names.map((n, i) => <button key={i} type="button" aria-pressed={i === tab} onClick={() => setTab(i)} style={{ ...TAB, background: i === tab ? "#2e8b57" : "rgba(255,255,255,0.14)" }}>{n}</button>)}
            </div>
          ) : null}
          {notes.length || sh.sheet?.cut ? <div style={{ color: "#c9d1cd", font: "13px system-ui, sans-serif", paddingBottom: 6 }}>{sh.sheet?.cut ? "表格很大，只顯示前 2000 列、60 欄；" : ""}{notes.join("、")}{notes.length || sh.sheet?.cut ? "，要看完整內容請按「下載」。" : ""}</div> : null}
          <label style={{ display: "flex", alignItems: "center", gap: 10, color: "#fff", font: "700 15px system-ui, sans-serif" }}>
            <span style={{ whiteSpace: "nowrap" }}>大小</span>
            <input type="range" aria-label="放大縮小" min={Math.round(zmin * 100)} max={400} step={5} value={Math.round(zoom * 100)} onChange={(e) => setZoom(Number(e.target.value) / 100)} style={{ flex: 1, height: 32, accentColor: "#2e8b57" }} />
            <span style={{ width: 52, textAlign: "right" }}>{Math.round(zoom * 100)}%</span>
          </label>
        </div>
      }
    >
      {error || !kind ? (
        <div style={{ color: "#fff", padding: 24, textAlign: "center", font: "16px system-ui, sans-serif" }}>{error || "這種格式沒辦法在這裡看"}，請改按「下載」。</div>
      ) : kind === "xlsx" ? (
        <div style={{ flex: 1, minHeight: 0, overflow: "auto", WebkitOverflowScrolling: "touch", background: "#e9ecea", display: "flex", flexDirection: "column" }}>
          {sh.error ? <div style={{ padding: 24, textAlign: "center", color: "#3c4541", font: "16px system-ui, sans-serif" }}>{sh.error}</div> : sh.sheet ? <Grid sheet={sh.sheet} max={2000} zoom={zoom} /> : <Loading prog={{ got: 0, all: 0, note: "正在讀取試算表…" }} dark={false} />}
        </div>
      ) : slim.doc ? (
        <Frame doc={slim.doc} kind={kind} preview={false} zoom={zoom} onZoom={setZoom} onZmin={setZmin} title={title} />
      ) : (
        <Loading prog={slim.prog} dark />
      )}
    </Shell>
  );
}
