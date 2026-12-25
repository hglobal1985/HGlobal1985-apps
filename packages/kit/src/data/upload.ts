/** 上傳檔案（手機 App 版）。包成 App 時再換成可以看進度的做法；現在先能用。網頁版是 upload.web.ts。 */
import { api } from "./client.ts";
import type { UploadOptions } from "./upload-types.ts";

export type { UploadOptions };
export async function upload<T = void>(path: string, body: Blob | FormData, opt: UploadOptions = {}): Promise<T> {
  const out = await api<T>(opt.method ?? "POST", path, body, { signal: opt.signal, headers: opt.headers, timeout: 600_000 });
  opt.onProgress?.(1);
  return out;
}
