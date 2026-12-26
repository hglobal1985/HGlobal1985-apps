/** 傳照片、影片、檔案：馬上出現在畫面上，在背後一個一個上傳，傳好就送出去。離開聊天室也會繼續傳。 */
import { api, errorText } from "@kit/data";
import type { Picked } from "@kit/ui";
import { sendFile } from "@/features/files/send.ts";
import { again, patchOut, push, ready } from "./outbox.ts";

export type At = { conv: number; sec: boolean };
/** 一次一個，順序才會和選的一樣。 */
let line: Promise<void> = Promise.resolve();
export function sendFiles(at: At, kind: "image" | "video" | "file", files: readonly Picked[]): void {
  for (const f of files) {
    const ratio = f.width && f.height ? f.width / f.height : undefined;
    const cid = push(at, { kind, body: f.name, file: { id: "", name: f.name, kind, size: f.size, ...(kind === "file" ? {} : { url: f.uri }), ...(kind === "image" ? { thumb: f.uri } : {}), ...(ratio ? { ratio } : {}) } }, null);
    const go = (): void => {
      line = line.then(() => up(cid, f));
    };
    again.set(cid, go);
    go();
  }
}
async function up(cid: string, f: Picked): Promise<void> {
  try {
    const got = await sendFile(f, { onProgress: (r) => patchOut(cid, { up: r * 0.98 }) });
    const r = await api<{ items: { id: string }[]; had: { id: string }[] }>("POST", "/locker/files", { items: [{ hash: got.hash, name: f.name }], chat: true });
    const id = r.items[0]?.id ?? r.had[0]?.id;
    if (!id) throw new Error("沒有存好，請再試一次");
    again.delete(cid);
    ready(cid, { file: id });
  } catch (e) {
    patchOut(cid, { state: "fail", why: errorText(e) });
  }
}
