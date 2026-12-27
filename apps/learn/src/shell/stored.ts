/**
 * 放在檔案桶裡的公開檔案（部署時由 scripts/keep.mjs 放上去）：
 *   /_expo、/_hg、/assets              檔名有內容編號 → static-old/…；一年不用重抓，留 14 天、至少 10 版，還開著舊畫面的手機照樣讀得到
 *   /fonts、/pdfjs、/office、網站的圖示、聊天裡 AI助理的頭像和總部標誌（/chat/…）、各款佈景的圖（/skins/…）   檔名沒有編號 → static-web/…；過一陣子才再問一次
 * 平常由 edge/ 那支小程式在離會員最近的機房回答；那支沒有、或在本機，才由 files.ts 回答。
 */
import type { R2Bucket } from "../shared.ts";

const TYPES: Record<string, string> = {
  js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8",
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif", ttf: "font/ttf", woff2: "font/woff2", mp3: "audio/mpeg", m4a: "audio/mp4",
};
/** 這幾種存的時候已經壓好了（檔名多 .br），瀏覽器都收；圖片、woff2 本來就是壓過的。 */
const PACKED = /^(?:js|mjs|css|json|svg|ttf|txt|bcmap)$/;
const BUILT = /^\/(?:_expo|_hg|assets)\/.+\.([a-z0-9]+)$/i;
const LIBS = /^\/(?:fonts|pdfjs|office)\/[\w./-]+\.([a-z0-9]+)$/i;
const PICS = /^\/(?:(?:skins\/[\w-]+\/)?[\w-]+\.(png|jpg|webp)|chat\/[\w-]+\.(svg|webp|png))$/i;
const DAY = 86_400;

/** 存在哪裡、多久再問一次；不是這一類的回 null。 */
export function storedAt(pathname: string): { key: string; ext: string; cache: string } | null {
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const built = BUILT.exec(path);
  // 連續的點，上傳時會被 Cloudflare 擋下，存的時候換成別的字。
  if (built) return { key: `static-old${path.replace(/\.{2,}/g, "_dots_")}`, ext: built[1]!.toLowerCase(), cache: "public, max-age=31536000, immutable" };
  const plain = LIBS.exec(path) ?? PICS.exec(path);
  if (!plain || path.includes("..")) return null;
  return { key: `static-web${path}`, ext: (plain[1] ?? plain[2])!.toLowerCase(), cache: `public, max-age=${path.lastIndexOf("/") ? 7 * DAY : DAY}` };
}
/** 每一種檔案該帶的檔頭。本機從資料夾讀的也用這一份，和正式站才會一樣。 */
export function storedHeaders(pathname: string): Record<string, string> {
  const at = storedAt(pathname);
  if (!at) return {};
  return {
    "content-type": TYPES[at.ext] ?? "application/octet-stream",
    "cache-control": at.cache,
    "x-content-type-options": "nosniff",
    // 看 Word、PPT 的元件在隔離的小框裡跑，那個小框沒有網站身分，要明確准許讀取。
    ...(pathname.startsWith("/office/") ? { "access-control-allow-origin": "*" } : {}),
  };
}
/** 沒有這個檔案（或不是這一類）回 null。 */
export async function storedFile(bucket: R2Bucket, pathname: string, head = false): Promise<Response | null> {
  const at = storedAt(pathname);
  if (!at) return null;
  const packed = PACKED.test(at.ext) ? await bucket.get(`${at.key}.br`) : null;
  const obj = packed ?? (await bucket.get(at.key));
  if (!obj) return null;
  const headers = { ...storedHeaders(pathname), etag: `"${obj.etag}"`, ...(packed ? { "content-encoding": "br" } : { "content-length": String(obj.size), "accept-ranges": "bytes" }) };
  // encodeBody：告訴執行環境「內容已經壓好了」，不要再壓一次。
  return new Response(head ? null : obj.body, { headers, ...(packed ? { encodeBody: "manual" } : {}) } as ResponseInit);
}
