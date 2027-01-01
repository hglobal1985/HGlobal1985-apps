/** 課程、系列的海報：直式封面（edm）和其他的（posters）怎麼排在一起。 */
import { same } from "./studio.ts";

/** 全部的海報，照輪播的順序：直式封面在最前面。 */
export const artKeys = (c: { edm: string | null; posters: readonly string[] }): string[] => [...new Set([...(c.edm ? [c.edm] : []), ...c.posters])];
/** 有海報就一定有直式封面：沒有指定的，第一張當封面；封面不會在其他海報裡再出現一次。 */
export function tidyArt<T extends { edm: string | null; posters: string[] }>(c: T): T {
  const [edm = null, ...posters] = artKeys(c);
  return same([edm, posters], [c.edm, c.posters]) ? c : { ...c, edm, posters };
}
