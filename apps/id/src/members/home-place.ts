/**
 * 安麗會員消費者的中心＝「安麗公司」底下、他自己的國家（杜杜龍 2027-01-01）。
 * 看手機的區域國碼：填過手機、有加國碼的看國碼；沒有的看第一次登入時手機在哪個國家（persons.country）。清單上還沒有這個國家，自動建一個。
 */
import { CALLING_CODES, countryName } from "./countries.ts";
import type { Ctx } from "../env.ts";
import type { Person } from "./person.ts";
import { type Book, findUnit, isUnder, placeBook } from "./place.ts";
import { unitSave } from "./units.ts";

/** 會員中心清單上的系統名稱。 */
export const AMWAY_SYSTEM = "安麗公司";
/** 系統內建的中文國名和杜杜龍取的不一樣的。 */
const SAID: Record<string, string> = { KR: "韓國", HK: "香港", MO: "澳門", CN: "中國" };
export const homeName = (iso: string): string => SAID[iso] ?? (countryName(iso) ?? iso).replace(/^中國/, "").replace(/(特別行政區|特別行政区)$/, "");

const CALLING = new Map<string, string[]>();
for (const [iso, code] of Object.entries(CALLING_CODES)) CALLING.set(code, [...(CALLING.get(code) ?? []), iso]);

/** 手機號碼的國碼是哪一國；共用國碼的（+1 美國和加拿大）看他登入的地方，對不上就算第一個。沒有加國碼、認不出來是 null。 */
export function phoneCountry(phone: string | null | undefined, near: string | null): string | null {
  const digits = /^\s*(?:\+|00)\s*([\d\s()-]+)$/.exec(phone ?? "")?.[1]?.replace(/\D/g, "");
  if (!digits) return null;
  for (let n = 4; n > 0; n--) {
    const hits = CALLING.get(digits.slice(0, n));
    if (hits?.length) return hits.includes(near ?? "") ? near : hits.includes("US") ? "US" : hits[0]!;
  }
  return null;
}

/** 算好他的國家是哪一個中心（沒有就建）。沒有「安麗公司」這個系統、看不出國家的，不帶。 */
export async function homePlace(c: Ctx, b: Book, x: Person): Promise<Book> {
  const amway = findUnit(b, "system", AMWAY_SYSTEM);
  const iso = phoneCountry(x.secret.get("phone"), x.p.country) ?? x.p.country;
  if (!amway || !iso || !/^[A-Z]{2}$/.test(iso) || iso === "XX") return b;
  const name = homeName(iso);
  const at = (k: Book): string | null => {
    const u = findUnit(k, "center", name);
    return u && isUnder(k, amway.id, u.id) ? u.id : null;
  };
  const had = at(b);
  // 同名的已經是別的系統的中心：不搶，也不重複建
  if (had || findUnit(b, "center", name)) return { ...b, home: had };
  try {
    await unitSave(c, { kind: "center", name, parent: amway.id }, { by: null, app: null });
  } catch {
    // 兩個人同時第一次用同一個國家：別人剛建好，下面重讀就有了
  }
  const next = await placeBook(c);
  return { ...next, home: at(next) };
}
