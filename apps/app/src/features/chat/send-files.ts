/** 傳照片、影片、檔案：馬上出現在畫面上，在背後上傳，傳好就照順序送出去。離開聊天室也會繼續傳。 */
import { api, errorText, RequestError } from "@kit/data";
import type { Picked } from "@kit/ui";
import { uploadLater } from "@/features/files/uploads.ts";
import type { Sec } from "./core.ts";
import { again, dropOut, patchOut, push, ready } from "./outbox.ts";

export type At = { conv: number; sec: Sec };
export function sendFiles(at: At, kind: "image" | "video" | "file", files: readonly Picked[]): void {
  for (const f of files) {
    const ratio = f.width && f.height ? f.width / f.height : undefined;
    const cid = push(at, { kind, body: f.name, file: { id: "", name: f.name, kind, size: f.size, ...(kind === "file" ? {} : { url: f.uri }), ...(kind === "image" ? { thumb: f.uri } : {}), ...(ratio ? { ratio } : {}) } }, null);
    const go = (): void => void up(cid, f);
    again.set(cid, go);
    go();
  }
}
async function up(cid: string, f: Picked): Promise<void> {
  try {
    await uploadLater(
      f,
      async (got) => {
        const r = await api<{ items: { id: string }[]; had: { id: string }[] }>("POST", "/locker/files", { items: [{ hash: got.hash, name: f.name }], chat: true });
        const id = r.items[0]?.id ?? r.had[0]?.id;
        if (!id) throw new Error("沒有存好，請再試一次");
        again.delete(cid);
        ready(cid, { file: id });
      },
      (r) => patchOut(cid, { up: r }),
    );
  } catch (e) {
    // 他自己按了取消：這一則直接拿掉。
    if (e instanceof RequestError && e.cancelled) dropOut(cid);
    else patchOut(cid, { state: "fail", why: errorText(e) });
  }
}
