/**
 * 會員公開、放了三樣以上的清單：短影音「為你推薦」那四格會放一張（負責：6 走）。
 * 清單做好以後把這支換成真的（用 b.snapshot 存起來，不要每次查），短影音就會自動出現。
 */
import type { Base } from "../../kernel/base.ts";

export type PublicList = { id: string; title: string; path: string; /** 誰的（會員編號）、他的名字。 */ owner: string; name: string; image: string | null };
export const publicLists = async (_b: Base): Promise<PublicList[]> => [];
