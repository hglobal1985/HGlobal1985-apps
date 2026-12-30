/** 上傳檔案（網頁版）：可以看進度、可以取消。fetch 看不到上傳進度，所以用 XMLHttpRequest。 */
import { apiHeaders, apiUrl, checkAllowed, noteSetup } from "./client.ts";
import { cancelledError, errorFrom, networkError } from "./errors.ts";
import type { UploadOptions } from "./upload-types.ts";

export type { UploadOptions };
export function upload<T = void>(path: string, body: Blob | FormData, opt: UploadOptions = {}): Promise<T> {
  const method = opt.method ?? "POST";
  checkAllowed(method);
  return new Promise<T>((ok, no) => {
    if (opt.signal?.aborted) return no(cancelledError());
    const x = new XMLHttpRequest();
    const stop = () => x.abort();
    const end = () => opt.signal?.removeEventListener("abort", stop);
    x.open(method, apiUrl(path));
    for (const [k, v] of Object.entries({ ...apiHeaders(), ...opt.headers })) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => e.lengthComputable && opt.onProgress?.(e.loaded / e.total);
    x.onload = () => {
      end();
      let data: unknown = null;
      try {
        data = x.responseText ? JSON.parse(x.responseText) : undefined;
      } catch {
        data = null;
      }
      if (x.status >= 200 && x.status < 300 && data !== null) ok(data as T);
      else no(noteSetup(errorFrom(x.status, data), method));
    };
    x.onerror = () => (end(), no(networkError()));
    x.onabort = () => (end(), no(cancelledError()));
    opt.signal?.addEventListener("abort", stop, { once: true });
    x.send(body);
  });
}
