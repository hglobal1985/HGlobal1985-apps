/**
 * 請轉檔服務（apps/convert，LibreOffice）做一份：第一頁的圖、每一頁的字。
 * 失敗分兩種：這份檔案自己的問題（算一次，兩次就不再試）、服務沒有回應（不算，這一輪先停）。
 */
import type { Base } from "../../kernel/base.ts";
import { spendStop } from "../../kernel/spend.ts";

/** 服務現在不能用：這一輪先停，不算檔案失敗。 */
export class Busy extends Error {}
/** 轉檔主機關著（後台「雲端花費」）。 */
export class Shut extends Busy {}
/** 這份檔案自己的問題。 */
export class Bad extends Error {}
/** 檔案沒壞，只是大到轉檔服務來不及轉。 */
export class TooBig extends Bad {}
/** 檔案不見了：不用再試。 */
export class Gone extends Error {}

/** 這幾種是檔案的問題：讀不懂、太大、壞掉、太久。 */
const OWN: Record<number, string> = { 400: "這種格式讀不懂", 413: "檔案太大", 422: "檔案打不開（可能壞掉或有密碼）", 504: "轉太久沒有完成" };
const alive = async (b: Base): Promise<boolean> => (await b.env.CONVERT!.fetch("https://convert/health?lane=1", { signal: AbortSignal.timeout(20_000) }).catch(() => null))?.ok ?? false;

export async function convert(b: Base, what: "cover" | "text", ext: string, key: string): Promise<Response> {
  if (!b.env.CONVERT) throw new Busy("轉檔服務沒有開");
  const stop = await spendStop(b, "box");
  if (stop) throw new Shut(stop);
  const o = await b.env.MEDIA.get(key);
  if (!o) throw new Gone("檔案不見了");
  const res = await b.env.CONVERT.fetch(`https://convert/${what}?ext=${encodeURIComponent(ext)}&lane=1`, { method: "POST", body: o.body as ReadableStream, headers: { "content-length": String(o.size) } } as RequestInit).catch(() => null);
  if (res?.ok) return res;
  const why = res ? OWN[res.status] : undefined;
  if (why) throw new (res!.status === 413 || res!.status === 504 ? TooBig : Bad)(why);
  // 剛好在關機、忙不過來：問一下它還在不在。還在就是這份檔案讓它出錯的。
  if (await alive(b)) throw new Bad("轉檔失敗");
  throw new Busy("轉檔服務沒有回應");
}
