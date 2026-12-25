/**
 * 看 Word、PowerPoint：檔案只在自己的網站和這台手機之間傳，不經過任何第三方。
 * 排版的程式（自己網站的 /office/）跑在「隔離的小框」裡：小框拿不到登入資料、也連不到網路，文件裡就算藏了壞東西也碰不到會員帳號。
 */
import { useEffect, useRef, useState } from "react";
import { errorText } from "@kit/data";
import { paper } from "./paper.ts";
import { Bar, Note } from "./parts.tsx";
import { type Progress, type SlimDoc, slimOffice } from "./slim.web.ts";

/** 小框裡那支程式的版本（檔名帶版本號，換新的不會影響還開著的人）。 */
const VER = 6;
const page = (): string => {
  const o = location.origin;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${o}/office/; style-src 'unsafe-inline'; img-src blob: data:; font-src data: blob:"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:${paper.desk};overflow:auto;-webkit-overflow-scrolling:touch}.docx-wrapper{background:${paper.desk}!important;padding:8px!important}.docx-wrapper>section.docx{margin-bottom:8px!important}</style></head><body><div id="root"></div><script type="module" src="${o}/office/office-${VER}.min.mjs"></script></body></html>`;
};
type Say = { hgOffice?: number; type?: string; zoom?: number; zmin?: number; page?: number; pages?: number };
const MAX = 4;

export function OfficeView({ url, kind }: { url: string; kind: "docx" | "pptx" }) {
  const [doc, setDoc] = useState<SlimDoc | null>(null);
  const [step, setStep] = useState<Progress>({ got: 0, all: 0, note: "正在打開檔案…" });
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    slimOffice(url, (p) => on && setStep(p)).then((d) => on && setDoc(d), (e: unknown) => on && setError(errorText(e)));
    return () => {
      on = false;
    };
  }, [url]);
  if (error) return <Note text={`${error}。可以按右上角的「下載」。`} />;
  if (!doc) return <Note text={step.all ? `${step.note}${Math.round((step.got / step.all) * 100)}%` : step.note} progress={step.all ? step.got / step.all : undefined} />;
  return <Frame doc={doc} kind={kind} />;
}

function Frame({ doc, kind }: { doc: SlimDoc; kind: "docx" | "pptx" }) {
  const box = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"draw" | "done" | "bad">("draw");
  const [at, setAt] = useState("");
  const [zoom, setZoom] = useState(1);
  const [min, setMin] = useState(0.1);
  const now = useRef(1);
  const tell = (m: object) => box.current?.contentWindow?.postMessage({ hgOffice: 1, ...m }, "*");
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      const m = e.data as Say | null;
      if (!box.current?.contentWindow || e.source !== box.current.contentWindow || m?.hgOffice !== 1) return;
      if (m.type === "ready") tell({ type: "render", kind, preview: false, buf: doc.buf });
      if (m.type === "progress" && m.page && m.pages) setAt(`第 ${m.page}／${m.pages} 頁`);
      if (m.type === "done") {
        setState("done");
        tell({ type: "zoom", zoom: now.current });
      }
      if (m.type === "error") setState((s) => (s === "done" ? s : "bad")); // 已經畫出前面幾頁就不蓋掉
      if (m.type === "zmin" && m.zmin) setMin(Math.min(1, Math.max(0.1, m.zmin)));
      if (m.type === "zoom" && m.zoom) {
        now.current = m.zoom;
        setZoom(m.zoom);
      }
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [doc, kind]);
  const change = (z: number) => {
    now.current = z;
    setZoom(z);
    tell({ type: "zoom", zoom: z });
  };
  const note = [doc.skipped ? `裡面有 ${doc.skipped} 個影片或聲音，要下載才能播` : "", doc.shrunk ? "圖片縮小過，原圖請下載" : ""].filter(Boolean).join("；");
  return (
    <>
      <div style={{ position: "relative", flex: 1, minHeight: 0, background: paper.desk }}>
        <iframe ref={box} title="文件內容" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" srcDoc={page()} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} />
        {state === "done" ? null : (
          <div style={{ position: "absolute", inset: 0, display: "flex", background: paper.wall }}>
            <Note text={state === "bad" ? "這份文件排版不出來，可以按右上角的「下載」。" : `正在排版…${at}`} />
          </div>
        )}
      </div>
      <Bar text={note} value={(zoom - min) / (MAX - min)} onChange={(v) => change(min + v * (MAX - min))} percent={Math.round(zoom * 100)} />
    </>
  );
}
