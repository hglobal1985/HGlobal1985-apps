/** 會員中心直接回給畫面的內容：裡面寫的中心名字拿掉數字代碼，和全站一樣（kernel/unit-names.ts）。只換真的是中心登記名字的字，別的字不碰。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { unitsList } from "../../kernel/org.ts";
import type { Unit } from "../../shared.ts";

/** 改中心登記名字的畫面（後台「中心和系統」）要看原本登記的全名。 */
const REAL = /^units\//;

/** 把內容裡「剛好等於登記全名」的字換成不帶代碼的。 */
export function plainNames<T>(body: T, units: readonly Pick<Unit, "name" | "full" | "kind">[]): T {
  // 別的系統的中心（「台灣」「日本」）和國家名稱一樣，不可以整份內容跟著換
  const to = new Map(units.flatMap((u) => (u.full && u.kind === "center" ? [[u.full, u.name] as const] : [])));
  if (!to.size) return body;
  const walk = (x: unknown): unknown => {
    if (typeof x === "string") return to.get(x) ?? x;
    if (Array.isArray(x)) return x.map(walk);
    return x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)])) : x;
  };
  return walk(body) as T;
}
/** 名冊這一刻問不到有哪些中心，就照會員中心給的，不擋這一頁。 */
export const plainIn = async <T>(c: Ctx, path: string, body: T): Promise<T> => (REAL.test(path) ? body : plainNames(body, await unitsList(c).catch(() => [])));
/** 存完資料回來的那一份也一樣（只處理成功的 JSON；圖片、檔案原樣轉過去）。 */
export async function plainAnswer(c: Ctx, path: string, res: Response): Promise<Response> {
  if (!res.ok || REAL.test(path) || !res.headers.get("content-type")?.includes("json")) return res;
  const text = await res.text();
  const units = await unitsList(c).catch(() => []);
  const same = !units.some((u) => u.full && u.kind === "center" && text.includes(u.full));
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  return new Response(same ? text : JSON.stringify(plainNames(JSON.parse(text) as unknown, units)), { status: res.status, headers });
}
