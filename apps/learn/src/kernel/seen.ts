/** 只要「知道了」就好的待辦：按過的記在 todo_seen，下次不再列。鍵＝種類:編號@什麼時候，同一件事又發生一次會再出現。 */
import type { Base } from "./base.ts";
import { rows } from "./db.ts";

export const SEEN_KINDS = ["couple", "lost"] as const;
export const seenKey = (kind: (typeof SEEN_KINDS)[number], id: string, at: string): string => `${kind}:${id}@${at}`;
/** 還沒按過的留下來。 */
export async function unseen<T>(b: Base, list: readonly T[], keyOf: (x: T) => string): Promise<T[]> {
  if (!list.length) return [];
  const had = new Set((await rows<{ key: string }>(b.db, "SELECT key FROM todo_seen WHERE key IN (SELECT value FROM json_each(?))", JSON.stringify(list.map(keyOf)))).map((r) => r.key));
  return list.filter((x) => !had.has(keyOf(x)));
}
