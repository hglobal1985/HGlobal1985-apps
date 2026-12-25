/** 機房的快取：同一張圖第二個人來就不用再讀 R2。快取出任何問題都當作沒有，不可以讓圖片出不來。 */
import type { Ctx } from "../../kernel/ctx.ts";

const store = (): Cache | null => (globalThis as { caches?: { default?: Cache } }).caches?.default ?? null;
const at = (c: Ctx, name: string): string => `${c.url.origin}/__media/${name}`;

/** range＝只要其中一段（影片），快取會自己切。 */
export async function fromEdge(c: Ctx, name: string, range?: string | null): Promise<Response | null> {
  try {
    const hit = await store()?.match(new Request(at(c, name), range ? { headers: { range } } : {}));
    return hit ? new Response(hit.body, hit) : null; // 快取拿出來的標頭是唯讀的，重新包一層
  } catch {
    return null;
  }
}
export function toEdge(c: Ctx, name: string, res: Response): void {
  const s = store();
  if (s) c.after(s.put(at(c, name), res).catch(() => undefined), "存進快取");
}
export const hasEdge = (): boolean => !!store();
