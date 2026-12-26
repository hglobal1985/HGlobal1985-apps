/** 假的 KV、R2、佇列、內部連線、限流：本機和測試用，資料放記憶體（R2 可以放資料夾）。 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExecutionContext, ImagesBinding, KVNamespace, Queue, R2Bucket, R2Object, R2ObjectBody, R2Range, RateLimit, ServiceBinding } from "../../shared/src/cloud.ts";

export function fakeKV(): KVNamespace & { map: Map<string, { v: string; until: number }> } {
  const map = new Map<string, { v: string; until: number }>();
  const read = (k: string) => {
    const x = map.get(k);
    if (!x || x.until < Date.now()) return null;
    return x.v;
  };
  return {
    map,
    get: (async (k: string, type?: "json") => {
      const v = read(k);
      return v !== null && type === "json" ? JSON.parse(v) : v;
    }) as KVNamespace["get"],
    put: async (k, v, o) => void map.set(k, { v, until: o?.expirationTtl ? Date.now() + o.expirationTtl * 1000 : Infinity }),
    delete: async (k) => void map.delete(k),
  };
}

type Kept = { bytes: Uint8Array; type?: string; cache?: string; custom?: Record<string, string>; at: Date };
const toBytes = async (v: unknown): Promise<Uint8Array> => {
  if (typeof v === "string") return new TextEncoder().encode(v);
  if (v instanceof Uint8Array) return new Uint8Array(v);
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return new Uint8Array(await new Response(v as ReadableStream).arrayBuffer());
};
const etag = (b: Uint8Array) => createHash("md5").update(b).digest("hex");

/** folder＝檔案存在這個資料夾（重開還在）；missing＝找不到時怎麼生一個（本機沒有正式站的圖片，用它畫一張代替）。 */
export function fakeR2(opts: { folder?: string; missing?: (key: string) => { bytes: Uint8Array; type: string } | null } = {}): R2Bucket & { keys(): string[] } {
  const mem = new Map<string, Kept>();
  const parts = new Map<string, { key: string; type?: string; list: Map<number, Uint8Array> }>();
  const file = (k: string) => join(opts.folder!, encodeURIComponent(k));
  const load = (k: string): Kept | null => {
    const m = mem.get(k);
    if (m) return m;
    if (opts.folder && existsSync(file(k))) {
      const meta = existsSync(`${file(k)}.json`) ? (JSON.parse(readFileSync(`${file(k)}.json`, "utf8")) as { type?: string }) : {};
      const x = { bytes: new Uint8Array(readFileSync(file(k))), type: meta.type, at: new Date() };
      mem.set(k, x);
      return x;
    }
    const made = opts.missing?.(k);
    return made ? { bytes: made.bytes, type: made.type, at: new Date(0) } : null;
  };
  const save = (k: string, x: Kept) => {
    mem.set(k, x);
    if (!opts.folder) return;
    mkdirSync(dirname(file(k)), { recursive: true });
    writeFileSync(file(k), x.bytes);
    writeFileSync(`${file(k)}.json`, JSON.stringify({ type: x.type }));
  };
  const info = (k: string, x: Kept): R2Object => ({ key: k, size: x.bytes.length, etag: etag(x.bytes), uploaded: x.at, httpMetadata: { contentType: x.type, cacheControl: x.cache }, customMetadata: x.custom });
  const cut = (b: Uint8Array, r: R2Range): { from: number; to: number } => {
    if ("suffix" in r) return { from: Math.max(0, b.length - r.suffix), to: b.length };
    const from = r.offset ?? 0;
    return { from, to: r.length === undefined ? b.length : Math.min(b.length, from + r.length) };
  };
  const bucket: R2Bucket & { keys(): string[] } = {
    keys: () => [...mem.keys()],
    head: async (k) => {
      const x = load(k);
      return x ? info(k, x) : null;
    },
    get: async (k, o) => {
      const x = load(k);
      if (!x) return null;
      const { from, to } = o?.range ? cut(x.bytes, o.range) : { from: 0, to: x.bytes.length };
      const bytes = x.bytes.slice(from, to);
      return { ...info(k, x), ...(o?.range ? { range: { offset: from, length: to - from } } : {}), body: new Blob([bytes]).stream(), arrayBuffer: async () => bytes.buffer as ArrayBuffer, text: async () => new TextDecoder().decode(bytes) } satisfies R2ObjectBody;
    },
    put: async (k, v, o) => {
      const x: Kept = { bytes: await toBytes(v), type: o?.httpMetadata?.contentType, cache: o?.httpMetadata?.cacheControl, custom: o?.customMetadata, at: new Date() };
      save(k, x);
      return info(k, x);
    },
    delete: async (ks) => {
      for (const k of Array.isArray(ks) ? ks : [ks]) {
        mem.delete(k);
        if (opts.folder) for (const f of [file(k), `${file(k)}.json`]) rmSync(f, { force: true });
      }
    },
    list: async (o = {}) => {
      const all = [...mem.keys()].filter((k) => k.startsWith(o.prefix ?? "")).sort();
      const from = o.cursor ? Number(o.cursor) : 0;
      const page = all.slice(from, from + (o.limit ?? 1000));
      const truncated = from + page.length < all.length;
      return { objects: page.map((k) => info(k, mem.get(k)!)), truncated, ...(truncated ? { cursor: String(from + page.length) } : {}) };
    },
    createMultipartUpload: async (k, o) => {
      const id = crypto.randomUUID();
      parts.set(id, { key: k, type: o?.httpMetadata?.contentType, list: new Map() });
      return bucket.resumeMultipartUpload(k, id);
    },
    resumeMultipartUpload: (k, id) => ({
      uploadId: id,
      uploadPart: async (n, v) => {
        const b = await toBytes(v);
        const up = parts.get(id);
        if (!up) throw new Error("這次上傳已經結束");
        up.list.set(n, b);
        return { partNumber: n, etag: etag(b) };
      },
      complete: async (list) => {
        const up = parts.get(id);
        if (!up) throw new Error("這次上傳已經結束");
        const bytes = Buffer.concat(list.map((p) => up.list.get(p.partNumber)!));
        parts.delete(id);
        const x: Kept = { bytes: new Uint8Array(bytes), type: up.type, at: new Date() };
        save(k, x);
        return info(k, x);
      },
      abort: async () => void parts.delete(id),
    }),
  };
  return bucket;
}

/** 假的佇列：handle 沒給就先收著（測試自己看 sent）。 */
export function fakeQueue<T = unknown>(handle?: (body: T) => Promise<void>): Queue<T> & { sent: T[] } {
  const sent: T[] = [];
  const push = async (body: T, delay = 0) => {
    sent.push(structuredClone(body));
    if (handle) setTimeout(() => void handle(body).catch((e) => console.error("佇列工作失敗：", e)), Math.min(delay * 1000, 60_000));
  };
  return { sent, send: (b, o) => push(b, o?.delaySeconds), sendBatch: async (list) => void (await Promise.all(list.map((m) => push(m.body, m.delaySeconds)))) };
}
/** 內部連線：直接叫另一支程式的 fetch。 */
export const bindTo = (handler: (req: Request) => Promise<Response> | Response): ServiceBinding => ({ fetch: async (input, init) => handler(typeof input === "string" ? new Request(input, init) : input) });
export const noLimit = (): RateLimit => ({ limit: async () => ({ success: true }) });
/** 假的執行環境：drain() 等全部背景的事做完（測試用）。 */
export function fakeCtx(): ExecutionContext & { drain(): Promise<void> } {
  const list: Promise<unknown>[] = [];
  return {
    waitUntil: (p) => void list.push(p.catch((e) => console.error("背景工作失敗：", e))),
    drain: async () => {
      while (list.length) await list.shift();
    },
  };
}

/** 假的縮圖服務：回一小段「看起來是那種格式」的檔案，後面寫著怎麼縮的；made 記下每一次（測試看用了幾張）。 */
export function fakeImages(): ImagesBinding & { made: { width?: number; height?: number; format: string; quality?: number }[] } {
  const heads: Record<string, number[]> = {
    "image/jpeg": [0xff, 0xd8, 0xff, 0xe0], "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    "image/webp": [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], "image/avif": [0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66],
  };
  const made: { width?: number; height?: number; format: string; quality?: number }[] = [];
  return {
    made,
    input: (body) => ({
      transform: (o) => ({
        output: async (f) => {
          await new Response(body as ReadableStream).arrayBuffer();
          made.push({ ...o, ...f });
          const bytes = new Uint8Array([...(heads[f.format] ?? []), ...new TextEncoder().encode(JSON.stringify({ ...o, ...f }))]);
          return { response: () => new Response(bytes, { headers: { "content-type": f.format } }) };
        },
      }),
    }),
  };
}
