/**
 * 在背後慢慢傳的檔案（全站一套，聊天和雲端檔案都用它）：離開那一頁也繼續傳，每一頁上面都看得到進度（upload-bar.tsx）。
 * 同時傳三個比較快；傳好以後要做的事（存進雲端、送進聊天室）照選的順序一個一個做。
 *   await uploadLater(picked, (file) => api("POST", …, { hash: file.hash }), (r) => 進度);   // 他按了取消＝丟出 cancelled
 */
import { holdPage } from "@kit/layers";
import { createStore } from "@kit/store";
import type { Picked } from "@kit/ui";
import { needNow } from "@/shell/slots.ts";
import { sendFile, type Uploaded } from "./send.ts";

export type Upload = { id: number; name: string; /** 0～1。 */ up: number; done: boolean };
export const uploads = createStore<readonly Upload[]>([]);
const stops = new Map<number, AbortController>();
const LANES = 3;
let last = 0;
let busy = 0;
const waiting: (() => void)[] = [];
let line: Promise<unknown> = Promise.resolve();

async function lane<T>(run: () => Promise<T>): Promise<T> {
  if (busy >= LANES) await new Promise<void>((ok) => waiting.push(ok));
  busy++;
  try {
    return await run();
  } finally {
    busy--;
    waiting.shift()?.();
  }
}
export function uploadLater<T>(f: Pick<Picked, "file" | "name" | "type" | "size">, finish: (file: Uploaded) => Promise<T>, onProgress?: (ratio: number) => void): Promise<T> {
  const id = ++last;
  const stop = new AbortController();
  stops.set(id, stop);
  const mark = (x: Partial<Upload>) => uploads.set((l) => l.map((u) => (u.id === id ? { ...u, ...x } : u)));
  uploads.set((l) => [...l, { id, name: f.name, up: 0, done: false }]);
  needNow("uploads");
  holdPage(true);
  const bytes = lane(() =>
    sendFile(f, {
      signal: stop.signal,
      onProgress: (r) => {
        mark({ up: r * 0.98 });
        onProgress?.(r * 0.98);
      },
    }),
  );
  bytes.catch(() => undefined);
  const all = line.then(() => bytes).then(finish);
  const end = () => {
    holdPage(false);
    stops.delete(id);
    mark({ up: 1, done: true });
    // 全部傳完才一起收掉：中途拿掉傳好的，平均進度會忽然倒退。
    if (uploads.get().every((u) => u.done)) uploads.set([]);
  };
  line = all.then(end, end);
  return all;
}
/** 全部取消。 */
export const stopUploads = (): void => stops.forEach((s) => s.abort());
