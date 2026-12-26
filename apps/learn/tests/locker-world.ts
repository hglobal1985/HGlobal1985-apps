/** 雲端檔案測試共用的起手式：整套網站＋上傳檔案、直接放一筆檔案。 */
import type { LockerFile } from "../src/shared.ts";
import { SHELL } from "./cards.ts";
import { pic, start as line } from "./line-world.ts";
import type { WorldOptions } from "./world.ts";

export { pic } from "./line-world.ts";
type Added = { items: LockerFile[]; had: { id: string; name: string }[] };

export async function start(more: WorldOptions = {}) {
  const w = await line({ files: { "/shell.json": SHELL }, ...more, env: { MEDIA_URL_SECRET: "test-media-secret", ...more.env } });
  /** 先傳到檔案庫，回指紋。 */
  const upload = async (who: string, name: string, data: Uint8Array | string): Promise<string> => {
    const r = await w.as(who).raw(`/api/v3/files/upload?name=${encodeURIComponent(name)}`, { method: "POST", body: data as BodyInit });
    return ((await r.json()) as { hash: string }).hash;
  };
  /** 上傳並放進雲端檔案；回整個回應。 */
  const put = async (who: string, name: string, o: Record<string, unknown> = {}, data: Uint8Array | string = `${who}/${name}`) =>
    w.as(who).post<Added>("/locker/files", { items: [{ hash: await upload(who, name, data), name }], ...o });
  /** 同上，只回那一個檔案。 */
  const add = async (who: string, name: string, o: Record<string, unknown> = {}, data?: Uint8Array | string): Promise<LockerFile> => (await put(who, name, o, data)).body.items[0]!;
  /** 這個人打開那個檔案頁的結果。 */
  const see = async (who: string, id: string, headers?: Record<string, string>) => (await w.as(who).get(`/locker/files/${id}`, headers)).status;
  const list = async (who: string, owner: string, headers?: Record<string, string>): Promise<string[]> => (await w.as(who).get(`/locker/of/${owner}`, headers)).body.files.map((f: LockerFile) => f.name).sort();
  /** 排在十分鐘後的工作（通知訂閱的人）：時間到了，現在就做。 */
  const due = async () => {
    await w.drain(true);
    const list = w.all<{ key: string }>("SELECT key FROM jobs WHERE status = 'wait'");
    w.env.DB.raw.prepare("UPDATE jobs SET run_at = '2026-01-01T00:00:00.000Z' WHERE status = 'wait'").run();
    await w.app.queue({ messages: list.map(({ key }) => ({ id: "", body: { job: key }, attempts: 1, timestamp: new Date(), ack() {}, retry() {} })) } as never, w.env, w.exec);
    await w.drain(true);
  };
  return Object.assign(w, { due, upload, put, add, see, list, photo: (who: string, n: string | number, o: Record<string, unknown> = {}) => add(who, `照片${n}.png`, o, pic(n)) });
}
