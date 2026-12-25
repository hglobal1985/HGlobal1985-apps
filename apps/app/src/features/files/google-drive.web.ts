/**
 * 從自己的 Google 雲端硬碟挑檔案（只有網頁版）。
 * 權限只要 drive.file：只讀得到他親手挑的那幾個檔案。通行證只留在這個分頁的記憶體裡，檔案由瀏覽器直接向 Google 拿，不經過我們的伺服器。
 */
import type { Picked } from "@kit/ui";
import { kindOfFile } from "@shared/links.ts";
import type { CloudFile, PickerKeys } from "./google-drive-types.ts";

type Doc = { id: string; name: string; mimeType?: string; sizeBytes?: number };
type Google = {
  accounts: { oauth2: { initTokenClient: (o: { client_id: string; scope: string; callback: (r: { access_token?: string; error?: string }) => void; error_callback: (e: { type?: string }) => void }) => { requestAccessToken: () => void } } };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  picker: any;
};
type Win = Window & { google?: Google; gapi?: { load: (what: string, o: { callback: () => void }) => void } };
const win = () => window as Win;

/** Google 自己的文件沒有「檔案」，要轉一下：文件變 PDF，試算表和簡報變成 Office 格式。 */
const TURN: Record<string, [string, string]> = {
  "application/vnd.google-apps.document": ["application/pdf", ".pdf"],
  "application/vnd.google-apps.spreadsheet": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx"],
  "application/vnd.google-apps.presentation": ["application/vnd.openxmlformats-officedocument.presentationml.presentation", ".pptx"],
  "application/vnd.google-apps.drawing": ["image/png", ".png"],
};
const KINDS = [...Object.keys(TURN), ...["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "txt", "csv", "zip", "epub", "jpg", "png", "webp", "gif", "heic", "mp3", "m4a", "wav", "aac", "mp4", "mov", "webm"].map((x) => kindOfFile(`a.${x}`).mime.split(";")[0]!)].join(",");
/** 手機瀏覽器的記憶體有限，太大的請他先存到手機或電腦。 */
const MOST = 500 * 1024 * 1024;

const scripts = new Map<string, Promise<void>>();
function script(src: string): Promise<void> {
  const had = scripts.get(src);
  if (had) return had;
  const p = new Promise<void>((ok, bad) => {
    const el = Object.assign(document.createElement("script"), { src, async: true });
    el.onload = () => ok();
    el.onerror = () => (scripts.delete(src), bad(new Error("連不上 Google，請檢查網路再試一次")));
    document.head.append(el);
  });
  scripts.set(src, p);
  return p;
}
let ready: Promise<void> | null = null;
export const canDrive = (): boolean => true;
/** 先載好 Google 的程式（還不會要任何權限）：手機瀏覽器只有在按下去的那一刻才准跳出授權視窗，所以要提早準備。 */
export function warmDrive(): Promise<void> {
  ready ??= Promise.all([script("https://accounts.google.com/gsi/client"), script("https://apis.google.com/js/api.js")])
    .then(() => new Promise<void>((ok) => win().gapi!.load("picker", { callback: ok })))
    .catch((e: unknown) => {
      ready = null;
      throw e;
    });
  return ready;
}
/** 打開 Google 的選檔視窗；按取消回空的。 */
export async function pickDrive(keys: PickerKeys): Promise<CloudFile[]> {
  await warmDrive();
  const g = win().google!;
  const pass = await new Promise<string | null>((ok, bad) => {
    g.accounts.oauth2
      .initTokenClient({
        client_id: keys.client,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: (r) => (r.access_token ? ok(r.access_token) : r.error === "access_denied" ? ok(null) : bad(new Error("Google 沒有同意，請再試一次"))),
        error_callback: (e) => (e.type === "popup_closed" ? ok(null) : bad(new Error("打不開 Google 的登入視窗。如果是在 LINE 裡面，請先用手機的瀏覽器打開"))),
      })
      .requestAccessToken();
  });
  if (!pass) return [];
  // Google 的視窗預設圖層很低，會被我們的面板蓋住。
  if (!document.getElementById("hg-drive")) document.head.append(Object.assign(document.createElement("style"), { id: "hg-drive", textContent: ".picker-dialog-bg{z-index:100000!important}.picker-dialog{z-index:100001!important}" }));
  const docs = await new Promise<Doc[]>((ok) => {
    const p = g.picker;
    new p.PickerBuilder()
      .setAppId(keys.app)
      .setDeveloperKey(keys.key)
      .setOAuthToken(pass)
      .setLocale("zh-TW")
      .addView(new p.DocsView(p.ViewId.DOCS).setIncludeFolders(true).setMimeTypes(KINDS))
      .enableFeature(p.Feature.MULTISELECT_ENABLED)
      .setCallback((d: { action: string; docs?: Doc[] }) => (d.action === p.Action.PICKED ? ok(d.docs ?? []) : d.action === p.Action.CANCEL ? ok([]) : undefined))
      .build()
      .setVisible(true);
  });
  return docs.map((d) => ({ name: d.name, get: (o) => load(d, pass, o) }));
}
async function load(d: Doc, pass: string, { onProgress, signal }: { onProgress?: (ratio: number) => void; signal?: AbortSignal }): Promise<Picked> {
  if ((d.sizeBytes ?? 0) > MOST) throw new Error("這個檔案超過 500 MB，請先下載到電腦，再用「選檔案」上傳");
  const turn = TURN[d.mimeType ?? ""];
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(d.id)}${turn ? `/export?mimeType=${encodeURIComponent(turn[0])}` : "?alt=media&supportsAllDrives=true"}`, { headers: { authorization: `Bearer ${pass}` }, signal });
  if (!res.ok || !res.body) throw new Error(res.status === 401 ? "Google 的登入過期了，請再挑一次" : turn ? "這個檔案太大，Google 沒辦法轉檔，請先在雲端硬碟下載成 PDF 再上傳" : "Google 沒有把這個檔案給我們，請再挑一次");
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const total = d.sizeBytes ?? 0;
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    if (total) onProgress?.(Math.min(1, got / total));
  }
  const type = turn?.[0] ?? d.mimeType ?? "application/octet-stream";
  const file = new Blob(parts, { type });
  const uri = URL.createObjectURL(file);
  const name = turn && !d.name.toLowerCase().endsWith(turn[1]) ? d.name + turn[1] : d.name;
  return { file, name, type, size: file.size, uri, forget: () => URL.revokeObjectURL(uri) };
}
