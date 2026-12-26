/** 網址是什麼、分享出去的預覽卡：每一區只回答自己的網址（domain.ts 的 at、card），統一由 domains/share 去問。 */
import { type At, NOWHERE } from "../shared.ts";
import type { Base } from "./base.ts";
import type { Ctx } from "./ctx.ts";

/** parts＝網址拆開、解開中文編碼；owners＝第一段是會員編號時是誰（夫妻共用編號有兩位，沒有人是空的）；q＝問號後面。 */
export type AtHook = (c: Ctx, parts: string[], owners: string[], q: URLSearchParams) => Promise<At | null>;

export type CardPage = { path: string; parts: string[]; q: URLSearchParams; at: At | null };
/** 預覽卡：沒寫的用網站預設的（標題「名稱 | 站名」、說明是一句金句、圖是網站的預覽卡）。私人的內容不可以寫進來。 */
export type PageCard = {
  /** 會變成「名稱 | 寰宇行動大學 🎓」。 */
  name?: string;
  /** 整行標題自己決定（不加站名）。 */
  title?: string;
  description?: string;
  /** 網址（/api/v2/media/pub?… 或 https://…）。一定要是 JPG 或 PNG：LINE 讀不懂 WebP。 */
  image?: string | null;
  /** 這一頁打開第一眼看到的圖：寫在檔頭，手機一連上就開始抓，不用等網頁。 */
  first?: string | null;
  /** 個人頁平常不給搜尋引擎收錄；本人在「帳號與登入」打開了（名冊的 indexable）才給 true。別種頁不用寫。 */
  index?: boolean;
};
export type CardHook = (c: Ctx, page: CardPage) => Promise<PageCard | null>;

/** 夫妻共用一個會員編號：請他選是誰的；rest＝會員編號後面那幾段，選了以後照樣帶過去。 */
export async function pickOwner(b: Base, owners: readonly string[], rest: readonly string[] = []): Promise<At> {
  const cards = await b.roster.cards(owners);
  const tail = rest.map((x) => `/${encodeURIComponent(x)}`).join("");
  return {
    ...NOWHERE, kind: "pick", title: "請選一位",
    pick: owners.flatMap((id) => {
      const x = cards.get(id);
      return x?.code ? [{ name: x.name, sub: [x.rankName, x.center?.name].filter(Boolean).join(" · "), image: x.avatar, href: `/${x.code}${tail}` }] : [];
    }),
  };
}
