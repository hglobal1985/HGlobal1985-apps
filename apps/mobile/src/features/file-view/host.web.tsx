import { useEffect, useState } from "react";
import { api, resolveUrl } from "@/api/client";
import { BTN, Shell } from "@/features/locker/file-view.web";
import { OfficeViewer } from "@/features/locker/office-view";
import { PdfViewer } from "@/features/locker/pdf-view";
import { flashText } from "@/ui/flash-notice";
import { canViewFile, closeViewFile, isAppleTouch, useViewFile, type ViewFile } from "./store";

/**
 * 教材檔案的站內檢視視窗（全站只有一個，掛在 App 最外層；規則見 docs/rules/covers-media.md「教材檔案站內檢視」）。
 * 檢視用的是 Line儲存櫃同一套 PdfViewer／OfficeViewer（只抓看得到的部分，100MB 的簡報也不必整個下載）。
 * 「下載」鈕：
 * - 電腦、安卓：交給瀏覽器自己的下載（背景下載、不佔 App 記憶體）。
 * - iPhone／iPad：先在 App 裡把原始檔抓進來（顯示百分比），抓完按鈕變成「儲存檔案」，按了跳系統的儲存／分享選單；
 *   抓過的原始檔留在記憶體，關掉再開、再按一次都不會重新下載（只記最近一個檔）。
 */
type Got = { att: string; file: File };
let kept: Got | null = null;
let busy: { att: string; p: Promise<File> } | null = null;

const ticket = (att: string) => api<{ url: string; name: string }>("POST", `/materials/${encodeURIComponent(att.slice("dl://".length))}/ticket`);

async function fetchAll(f: ViewFile, onPct: (pct: number) => void): Promise<File> {
  const { url } = await ticket(f.att);
  const r = await fetch(resolveUrl(url));
  if (!r.ok || !r.body) throw new Error("下載失敗，請稍後再試");
  const all = Number(r.headers.get("content-length") ?? 0);
  const type = r.headers.get("content-type") ?? "application/octet-stream";
  const reader = r.body.getReader();
  const parts: BlobPart[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    if (all) onPct(Math.min(99, Math.round((got / all) * 100)));
  }
  return new File(parts, f.name, { type });
}

function saveBlob(file: File) {
  const href = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = href;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

function DownloadBtn({ f }: { f: ViewFile }) {
  const [pct, setPct] = useState(-1); // -1＝還沒開始或已結束
  const [ready, setReady] = useState(kept?.att === f.att);
  useEffect(() => setReady(kept?.att === f.att), [f.att]);
  const press = async () => {
    try {
      if (!isAppleTouch()) {
        const { url } = await ticket(f.att);
        flashText("開始下載");
        const a = document.createElement("a");
        a.href = resolveUrl(url);
        a.rel = "noopener";
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
      if (kept?.att === f.att) {
        const file = kept.file;
        const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
        if (nav.canShare?.({ files: [file] })) await nav.share({ files: [file] }).catch(() => undefined);
        else saveBlob(file);
        return;
      }
      if (pct >= 0) return;
      setPct(0);
      if (busy?.att !== f.att) busy = { att: f.att, p: fetchAll(f, setPct) };
      const file = await busy.p;
      kept = { att: f.att, file };
      setReady(true);
      flashText("下載好了，請按「儲存檔案」");
    } catch (e) {
      flashText((e as Error).message || "下載失敗，請稍後再試");
    } finally {
      if (busy?.att === f.att) busy = null;
      setPct(-1);
    }
  };
  const label = pct >= 0 ? `下載中 ${pct}%` : ready ? "儲存檔案" : "下載";
  return (
    <button type="button" aria-label={`${label}：${f.name}`} onClick={() => void press()} style={{ ...BTN, background: ready ? "#2e8b57" : BTN.background, whiteSpace: "nowrap", flexShrink: 0 }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg>
      {label}
    </button>
  );
}

export function MaterialViewerHost() {
  const f = useViewFile();
  if (!f) return null;
  const extra = <DownloadBtn f={f} />;
  const url = resolveUrl(f.url);
  if (/\.(pdf|ai)$/i.test(f.name)) return <PdfViewer key={f.att} url={url} title={f.name} onClose={closeViewFile} extra={extra} />;
  if (canViewFile(f.name)) return <OfficeViewer key={f.att} url={url} title={f.name} onClose={closeViewFile} extra={extra} />;
  const old = /\.(doc|ppt|xls)$/i.exec(f.name)?.[1]?.toLowerCase();
  return (
    <Shell key={f.att} title={f.name} label="檔案" onClose={closeViewFile} extra={extra}>
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", color: "#fff", font: "17px/1.6 system-ui, sans-serif" }}>
        {old ? `舊版格式（.${old}）在這裡不能預覽，` : "這種檔案在這裡不能預覽，"}請按右上角「下載」。
      </div>
    </Shell>
  );
}
