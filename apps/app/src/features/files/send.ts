/**
 * 上傳檔案（全站一套）：90 MB 以內一次傳完；更大的一段一段傳，斷線會自己再試，關掉再選同一個檔案可以接著傳。
 *   const file = await sendFile(picked, { onProgress, signal });   // → 放進課程、儲存櫃時把 key 和 hash 一起帶回去
 */
import { api, RequestError, upload } from "@kit/data";
import type { Picked } from "@kit/ui";

export type Uploaded = { key: string; hash: string; name: string; kind: string; mime: string; size: number };
type State = { id: string; part: number; done: number[]; file?: Uploaded };
const ONE_SHOT = 90 * 1024 * 1024;
const TRIES = 4;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export async function sendFile(f: Pick<Picked, "file" | "name" | "type" | "size">, { onProgress, signal }: { onProgress?: (ratio: number) => void; signal?: AbortSignal } = {}): Promise<Uploaded> {
  const headers = { "content-type": f.type || "application/octet-stream" };
  if (f.size <= ONE_SHOT) return again(() => upload<Uploaded>(`/files/upload?name=${encodeURIComponent(f.name)}`, f.file, { onProgress, signal, headers }), signal);
  const s = await api<State>("POST", "/files/uploads", { name: f.name, type: f.type, size: f.size }, { signal });
  if (s.file) return s.file;
  const total = Math.ceil(f.size / s.part);
  const had = new Set(s.done);
  for (let n = 1; n <= total; n++) {
    if (had.has(n)) continue;
    const piece = f.file.slice((n - 1) * s.part, n * s.part);
    await again(() => upload(`/files/uploads/${s.id}/${n}`, piece, { method: "PUT", signal, headers: { "content-type": "application/octet-stream" }, onProgress: (r) => onProgress?.((n - 1 + r) / total) }), signal);
  }
  return again(() => api<Uploaded>("POST", `/files/uploads/${s.id}/done`, undefined, { signal }), signal);
}
/** 網路斷了、伺服器忙：等一下再試；檔案本身有問題（太大、不是圖片）就不用再試。 */
async function again<T>(run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await run();
    } catch (e) {
      const retry = e instanceof RequestError && !e.cancelled && (e.status === 0 || e.status >= 500 || e.status === 429);
      if (!retry || i >= TRIES || signal?.aborted) throw e;
      await wait(1000 * i * i);
    }
  }
}
/** 多大：「3.2 MB」。 */
export const sizeText = (n: number): string => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : "");
