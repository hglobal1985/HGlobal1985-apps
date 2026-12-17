import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useBackToClose } from "@/lib/back-close";

/**
 * 更多檔案類型的 App 內預覽（杜杜龍 2026-12-17「可以照你的建議開始」）：
 * - SVG 向量圖：把檔案內容讀下來，用「圖片」的方式顯示（瀏覽器不會執行圖裡的程式碼，安全）。
 * - zip 壓縮檔：只讀檔案最後面的「目錄」那一小段（不下載整個檔），列出裡面的資料夾與檔案。
 * 全部在自己的網站內完成，不經過任何第三方。AI 檔（Illustrator）走 pdf-view 的 PDF 閱讀器。
 */
export const isSvgItem = (it: { name: string }) => /\.svg$/i.test(it.name);
export const isZipItem = (it: { name: string }) => /\.zip$/i.test(it.name);

const SVG_MAX = 8 * 1024 * 1024;
const svgs = new Map<string, Promise<string>>();
/** 讀 SVG 檔，變成瀏覽器可以當圖片顯示的網址。 */
function svgUrl(url: string): Promise<string> {
  let p = svgs.get(url);
  if (!p) {
    p = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error("讀不到");
      const buf = await r.arrayBuffer();
      if (buf.byteLength > SVG_MAX) throw new Error("太大");
      return URL.createObjectURL(new Blob([buf], { type: "image/svg+xml" }));
    });
    p.catch(() => svgs.delete(url));
    svgs.set(url, p);
  }
  return p;
}
function useSvg(url: string) {
  const [s, setS] = useState<{ src: string | null; error: boolean }>({ src: null, error: false });
  useEffect(() => {
    let dead = false;
    setS({ src: null, error: false });
    svgUrl(url).then((src) => !dead && setS({ src, error: false }), () => !dead && setS({ src: null, error: true }));
    return () => {
      dead = true;
    };
  }, [url]);
  return s;
}
// 透明底的圖放在淺色棋盤格上，才看得出哪裡是透明的。
const CHECKER = { backgroundColor: "#fff", backgroundImage: "linear-gradient(45deg,#e9ecea 25%,transparent 25%,transparent 75%,#e9ecea 75%),linear-gradient(45deg,#e9ecea 25%,transparent 25%,transparent 75%,#e9ecea 75%)", backgroundSize: "20px 20px", backgroundPosition: "0 0,10px 10px" } as const;

export function SvgPreview({ url, fallback }: { url: string; fallback: ReactNode }) {
  const s = useSvg(url);
  if (s.error) return <>{fallback}</>;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", ...CHECKER }}>
      {s.src ? <img src={s.src} alt="" onError={() => svgs.delete(url)} style={{ width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" }} /> : <div style={{ color: "#5a635e", font: "15px system-ui, sans-serif" }}>圖檔讀取中…</div>}
    </div>
  );
}

export const BTN = { minHeight: 52, padding: "0 18px", borderRadius: 26, border: 0, background: "rgba(255,255,255,0.14)", color: "#fff", font: "800 17px system-ui, sans-serif", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 } as const;
export function Shell({ title, label, onClose, children, footer, extra }: { title: string; label: string; onClose: () => void; children: ReactNode; footer?: ReactNode; /** 標題列「關閉」左邊多放的按鈕（例如下載）。 */ extra?: ReactNode }) {
  useBackToClose(onClose);
  return createPortal(
    <div role="dialog" aria-label={`${label}：${title}`} style={{ position: "fixed", inset: 0, zIndex: 3000, background: "#1c1f1e", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "calc(env(safe-area-inset-top, 0px) + 8px) 12px 8px", color: "#fff" }}>
        <div style={{ flex: 1, minWidth: 0, font: "700 17px system-ui, sans-serif", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
        {extra}
        <button type="button" aria-label="關閉" onClick={onClose} style={BTN}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          關閉
        </button>
      </div>
      {children}
      {footer}
    </div>,
    document.body,
  );
}

/** 全螢幕看 SVG：下方拉桿放大（100%～800%，向量圖放大不會糊），放大後可以上下左右拖著看；手機也可以兩指開合。 */
export function SvgViewer({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const s = useSvg(url);
  const [zoom, setZoom] = useState(1);
  return (
    <Shell
      title={title}
      label="看圖檔"
      onClose={onClose}
      footer={
        <label style={{ display: "flex", alignItems: "center", gap: 10, color: "#fff", font: "700 15px system-ui, sans-serif", padding: "10px 12px calc(env(safe-area-inset-bottom, 0px) + 12px)", background: "#141716" }}>
          <span style={{ whiteSpace: "nowrap" }}>大小</span>
          <input type="range" aria-label="放大縮小" min={100} max={800} step={10} value={Math.round(zoom * 100)} onChange={(e) => setZoom(Number(e.target.value) / 100)} style={{ flex: 1, height: 32, accentColor: "#2e8b57" }} />
          <span style={{ width: 52, textAlign: "right" }}>{Math.round(zoom * 100)}%</span>
        </label>
      }
    >
      <div style={{ flex: 1, overflow: "auto", WebkitOverflowScrolling: "touch", ...CHECKER }}>
        {s.error ? (
          <div style={{ color: "#333", padding: 24, textAlign: "center", font: "16px system-ui, sans-serif" }}>這個圖檔讀不出來，請改按「下載」。</div>
        ) : s.src ? (
          <img src={s.src} alt={title} style={{ display: "block", width: `${zoom * 100}%`, height: zoom === 1 ? "100%" : "auto", objectFit: "contain" }} />
        ) : (
          <div style={{ color: "#333", padding: 24, textAlign: "center", font: "16px system-ui, sans-serif" }}>圖檔讀取中…</div>
        )}
      </div>
    </Shell>
  );
}

// ───────── zip 目錄 ─────────
export type ZipEntry = { path: string; dir: boolean; size: number; locked: boolean };
type ZipList = { entries: ZipEntry[]; total: number };
const ZIP_SHOW = 3000;
async function range(url: string, from: number, to: number): Promise<{ buf: ArrayBuffer; total: number }> {
  const r = await fetch(url, { headers: { range: `bytes=${from}-${to}` } });
  if (r.status !== 206) throw new Error("讀不到");
  const total = Number(/\/(\d+)$/.exec(r.headers.get("content-range") ?? "")?.[1] ?? 0);
  return { buf: await r.arrayBuffer(), total };
}
function decodeName(bytes: Uint8Array, utf8: boolean): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    if (!utf8) {
      try {
        return new TextDecoder("big5").decode(bytes); // 舊版 Windows 壓的中文檔名
      } catch {
        /* 往下 */
      }
    }
    return new TextDecoder("utf-8").decode(bytes);
  }
}
/** 讀 zip 的目錄：先拿檔案大小，再只抓最後面的目錄區。 */
async function readZip(url: string): Promise<ZipList> {
  const { total } = await range(url, 0, 0);
  if (!total) throw new Error("讀不到");
  const tailFrom = Math.max(0, total - 66000);
  const tail = new DataView((await range(url, tailFrom, total - 1)).buf);
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("不是 zip");
  const count = tail.getUint16(e + 10, true);
  const cdSize = tail.getUint32(e + 12, true);
  const cdOff = tail.getUint32(e + 16, true);
  if (cdOff === 0xffffffff || count === 0xffff) throw new Error("太大");
  if (cdSize > 24 * 1024 * 1024) throw new Error("太大");
  const cd = cdOff >= tailFrom ? new DataView(tail.buffer, cdOff - tailFrom, Math.min(cdSize, tail.byteLength - (cdOff - tailFrom))) : new DataView((await range(url, cdOff, cdOff + cdSize - 1)).buf);
  const entries: ZipEntry[] = [];
  let p = 0;
  let n = 0;
  while (p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50) {
    const flags = cd.getUint16(p + 8, true);
    const nameLen = cd.getUint16(p + 28, true);
    const skip = cd.getUint16(p + 30, true) + cd.getUint16(p + 32, true);
    n++;
    if (entries.length < ZIP_SHOW) {
      const path = decodeName(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen), (flags & 0x800) !== 0);
      // Mac 壓縮時自動加的隱藏檔不列出來
      if (!/(^|\/)(__MACOSX\/|\.DS_Store$)/.test(path)) entries.push({ path: path.replace(/\/$/, ""), dir: path.endsWith("/"), size: cd.getUint32(p + 24, true), locked: (flags & 1) !== 0 });
    }
    p += 46 + nameLen + skip;
  }
  entries.sort((a, b) => a.path.localeCompare(b.path, "zh-Hant"));
  return { entries, total: Math.max(n, count) };
}
const zips = new Map<string, Promise<ZipList>>();
function useZip(url: string) {
  const [s, setS] = useState<{ list: ZipList | null; error: boolean }>({ list: null, error: false });
  useEffect(() => {
    let dead = false;
    let p = zips.get(url);
    if (!p) {
      p = readZip(url);
      p.catch(() => zips.delete(url));
      zips.set(url, p);
    }
    setS({ list: null, error: false });
    p.then((list) => !dead && setS({ list, error: false }), () => !dead && setS({ list: null, error: true }));
    return () => {
      dead = true;
    };
  }, [url]);
  return s;
}
const sizeText = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);
const FOLDER = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>;
const FILE = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5" /></svg>;
const LOCK = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="已加密"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>;

function Rows({ list, max, big }: { list: ZipList; max: number; big: boolean }) {
  const fs = big ? 16 : 14;
  return (
    <>
      {list.entries.slice(0, max).map((en) => {
        const parts = en.path.split("/");
        const name = parts[parts.length - 1];
        return (
          <div key={en.path + (en.dir ? "/" : "")} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: big ? 44 : 30, paddingLeft: Math.min(parts.length - 1, 6) * (big ? 18 : 12), color: en.dir ? "#8fd3aa" : "#e8ecea", font: `${en.dir ? 700 : 400} ${fs}px system-ui, sans-serif`, borderBottom: big ? "1px solid rgba(255,255,255,0.07)" : undefined }}>
            <span style={{ flexShrink: 0, display: "flex" }}>{en.dir ? FOLDER : FILE}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: big ? "normal" : "nowrap", wordBreak: "break-all" }}>{name}</span>
            {en.locked ? <span style={{ flexShrink: 0, display: "flex", color: "#f0a050" }}>{LOCK}</span> : null}
            {en.dir ? null : <span style={{ flexShrink: 0, color: "#9aa5a0", fontSize: fs - 2 }}>{sizeText(en.size)}</span>}
          </div>
        );
      })}
    </>
  );
}
const countText = (l: ZipList) => `共 ${l.total} 個項目${l.total > l.entries.length && l.entries.length >= ZIP_SHOW ? `（只列出前 ${ZIP_SHOW} 個）` : ""}`;

/** 分享頁預覽區：列出壓縮檔裡前幾個項目（不能操作，手指在上面仍然是滑動頁面）。 */
export function ZipPreview({ url, fallback }: { url: string; fallback: ReactNode }) {
  const s = useZip(url);
  if (s.error) return <>{fallback}</>;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: "#232726", padding: "52px 16px 84px", pointerEvents: "none" }}>
      {s.list ? (
        <>
          <div style={{ color: "#9aa5a0", font: "700 13px system-ui, sans-serif", marginBottom: 4 }}>{countText(s.list)}</div>
          <Rows list={s.list} max={40} big={false} />
        </>
      ) : (
        <div style={{ color: "#cfd6d2", font: "15px system-ui, sans-serif", textAlign: "center", paddingTop: 40 }}>正在讀取壓縮檔清單…</div>
      )}
    </div>
  );
}

/** 全螢幕看壓縮檔裡的完整清單（只能看清單，不能單獨取出裡面的檔案）。 */
export function ZipViewer({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const s = useZip(url);
  return (
    <Shell title={title} label="壓縮檔清單" onClose={onClose}>
      <div style={{ flex: 1, overflow: "auto", WebkitOverflowScrolling: "touch", padding: "4px 14px calc(env(safe-area-inset-bottom, 0px) + 20px)" }}>
        {s.error ? (
          <div style={{ color: "#fff", padding: 24, textAlign: "center", font: "16px system-ui, sans-serif" }}>這個壓縮檔的清單讀不出來，請改按「下載」。</div>
        ) : s.list ? (
          <>
            <div style={{ color: "#9aa5a0", font: "700 14px system-ui, sans-serif", padding: "6px 0" }}>{countText(s.list)}・要取出檔案請按「下載」</div>
            <Rows list={s.list} max={ZIP_SHOW} big />
          </>
        ) : (
          <div style={{ color: "#fff", padding: 24, textAlign: "center", font: "16px system-ui, sans-serif" }}>正在讀取壓縮檔清單…</div>
        )}
      </div>
    </Shell>
  );
}
