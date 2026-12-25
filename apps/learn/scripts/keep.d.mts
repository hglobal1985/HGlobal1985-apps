/** keep.mjs 的型別（測試用）。 */
export type Kept = { key: string; data: Uint8Array; hash: string };
export type Listed = { key: string; size: number; at: number };
export type Bucket = { list(prefix: string): Promise<Listed[]>; put(key: string, data: Uint8Array | string, type?: string): Promise<unknown>; text(key: string): Promise<string>; remove(key: string): Promise<unknown> };
export function toKeep(dist: string): Kept[];
export function toDelete(builds: { key: string; at: number; files: string[] }[], objects: { key: string; at: number }[], now: number): string[];
export function keep(bucket: Bucket, files: Kept[], label: string, o?: { preview?: boolean; now?: number; log?: (text: string) => void }): Promise<void>;
