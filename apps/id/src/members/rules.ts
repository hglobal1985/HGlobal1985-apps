/** 第一次要填什麼、還缺什麼。全站只有這一份：前台、後台、舊接法、排程都問這裡。 */
import { type Identity, UNKNOWN, type UplineKind } from "./fields.ts";
import type { Pick } from "./place.ts";

/** 每個人：名字、身分；安麗事業經營者再加系統、中心、獎銜、上手。其他欄位用到再問，不擋人。 */
export const REQUIRED: Record<Identity, string[]> = {
  business: ["legal_name", "education_system", "education_center", "rank", "upline_platinum", "upline_diamond"],
  consumer: ["legal_name"],
  non_amway: ["legal_name"],
};
/** 判斷要用的幾樣東西；在等審核的值也算填了。 */
export type Filled = { identity: Identity | null; name: string | null; system: Pick; center: Pick; rank: string | null; uplines: UplineKind[]; ours: boolean };

const has = (x: Pick): boolean => !!(x.id || x.text);
/** 還缺哪幾欄，照畫面的順序。 */
export function missingOf(x: Filled): string[] {
  if (!x.identity) return ["identity", ...(x.name ? [] : ["legal_name"])];
  const filled: Record<string, boolean> = {
    legal_name: !!x.name, education_system: has(x.system), rank: !!x.rank, upline_platinum: x.uplines.includes("platinum"), upline_diamond: x.uplines.includes("diamond"),
    // 別的系統沒有寰宇的中心，自動算「無」
    education_center: has(x.center) || (has(x.system) && !x.ours && x.system.text !== UNKNOWN),
  };
  return REQUIRED[x.identity].filter((k) => !filled[k]);
}
