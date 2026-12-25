/** 對外連線的唯一出口（推播服務、LINE、YouTube、讀網頁標題…）：測試和本機把 net.fetch 換成假的，就不會真的連出去。 */
export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export const net: { fetch: Fetch } = { fetch: (input, init) => fetch(input, init) };

/** 讀 JSON：連不上、不是 200、內容壞掉都回 null。 */
export async function netJson<T>(url: string, init: RequestInit = {}, ms = 10_000): Promise<T | null> {
  const res = await net.fetch(url, { ...init, signal: AbortSignal.timeout(ms) }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as T | null;
}
