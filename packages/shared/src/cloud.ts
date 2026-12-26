/**
 * Cloudflare 的服務裡，本專案用到的部分（正式環境是真的，測試和本機由 packages/devkit 假裝）。
 * 只放型別。要用新的功能，先在這裡加上，再讓 devkit 假裝得出來。
 */
export type SqlValue = string | number | null | boolean | undefined | ArrayBuffer | Uint8Array;
export interface D1Result<T = unknown> {
  results: T[];
  meta: { changes: number; rows_read?: number; rows_written?: number; last_row_id?: number; /** 做完以後整個資料庫多大（位元組）。 */ size_after?: number };
}
export interface D1PreparedStatement {
  bind(...values: SqlValue[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export type R2Range = { offset: number; length?: number } | { offset?: number; length: number } | { suffix: number };
export interface R2Object {
  key: string;
  size: number;
  etag: string;
  uploaded: Date;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  customMetadata?: Record<string, string>;
  range?: R2Range;
}
export type R2ObjectBody = R2Object & { body: ReadableStream; arrayBuffer(): Promise<ArrayBuffer>; text(): Promise<string> };
export type R2PutOptions = { httpMetadata?: { contentType?: string; cacheControl?: string }; customMetadata?: Record<string, string> };
export interface R2MultipartUpload {
  uploadId: string;
  uploadPart(partNumber: number, value: ArrayBuffer | ReadableStream | Uint8Array): Promise<{ partNumber: number; etag: string }>;
  complete(parts: { partNumber: number; etag: string }[]): Promise<R2Object>;
  abort(): Promise<void>;
}
export interface R2Bucket {
  head(key: string): Promise<R2Object | null>;
  get(key: string, opts?: { range?: R2Range }): Promise<R2ObjectBody | null>;
  put(key: string, value: ArrayBuffer | Uint8Array | string | ReadableStream | Blob, opts?: R2PutOptions): Promise<R2Object | null>;
  delete(keys: string | string[]): Promise<void>;
  list(opts?: { cursor?: string; limit?: number; prefix?: string }): Promise<{ objects: R2Object[]; truncated: boolean; cursor?: string }>;
  createMultipartUpload(key: string, opts?: R2PutOptions): Promise<R2MultipartUpload>;
  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUpload;
}

export interface KVNamespace {
  get(key: string): Promise<string | null>;
  get<T>(key: string, type: "json"): Promise<T | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}
export interface Queue<T = unknown> {
  send(body: T, opts?: { delaySeconds?: number }): Promise<void>;
  sendBatch?(messages: { body: T; delaySeconds?: number }[]): Promise<void>;
}
export interface QueueBatch<T = unknown> {
  queue: string;
  messages: { id: string; body: T; attempts: number; ack(): void; retry(opts?: { delaySeconds?: number }): void }[];
}
/** 內部連線到另一支程式。 */
export interface ServiceBinding {
  fetch(input: string | Request, init?: RequestInit): Promise<Response>;
}
export interface RateLimit {
  limit(o: { key: string }): Promise<{ success: boolean }>;
}
/** 每個請求／排程附帶的：回應送出後繼續做完背景的事。 */
export interface ExecutionContext {
  waitUntil(p: Promise<unknown>): void;
  passThroughOnException?(): void;
}

/** 即時縮圖。 */
export interface ImagesBinding {
  info?(stream: ReadableStream): Promise<{ format?: string; fileSize?: number; width?: number; height?: number }>;
  input(stream: ReadableStream | ArrayBuffer): {
    transform(o: { width?: number; height?: number; fit?: string; gravity?: string; background?: string; blur?: number; trim?: { top?: number; bottom?: number; left?: number; right?: number } }): { output(o: { format: string; quality?: number }): Promise<{ response(): Response }> };
  };
}
/** 影片處理：擷取一格畫面、取出聲音、剪一段。 */
export interface MediaBinding {
  input(media: ReadableStream<Uint8Array>): {
    transform(o: { width?: number; height?: number; fit?: "contain" | "cover" | "scale-down" }): { output(o: { mode: "frame"; time?: string; format?: "jpg" | "png" }): { response(): Promise<Response> } };
    output(o: { mode: "audio" | "video"; time?: string; duration?: string }): { response(): Promise<Response> };
  };
}
export interface AiBinding {
  run(model: string, input: unknown): Promise<unknown>;
}
export interface Mailer {
  send(m: { from: string | { email: string; name?: string }; to: string | string[]; subject: string; html?: string; text?: string; headers?: Record<string, string> }): Promise<unknown>;
}
/** 聊天室的小房間（Durable Object）。 */
export interface DoNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: string | Request, init?: RequestInit): Promise<Response> } & Record<string, (...a: never[]) => Promise<unknown>>;
}
