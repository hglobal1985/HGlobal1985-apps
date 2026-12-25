/** card/*、fields/*、terms/*：大家看得到的個人頁、填資料的表單長什麼樣子、打字提示。 */
import { inviteInfo } from "../members/invite.ts";
import { fieldBook } from "../members/fields.ts";
import { mustPerson } from "../members/person.ts";
import { placeBook } from "../members/place.ts";
import { linksOf } from "../members/social.ts";
import { isPool, suggestTerms } from "../members/terms.ts";
import { formView, pageView } from "../members/view.ts";
import { fail } from "../lib/errors.ts";
import { anyone, me, type Routes } from "../route.ts";
import { suggestPeople } from "../members/suggest.ts";

export const CARD_ROUTES: Routes = {
  /** 個人頁上名片以外的東西：只有公開的、有填的。 */
  "card/page": anyone(async (c) => {
    const [x, b, f, links] = await Promise.all([mustPerson(c, c.body.id, { secret: true }), placeBook(c), fieldBook(c), linksOf(c, String(c.body.id ?? ""))]);
    if (x.p.state !== "ok") return fail(404, "no_member", "找不到這位會員");
    return { ...pageView(x, b, f), links };
  }),
  "card/invite": anyone((c) => inviteInfo(c, { code: c.body.code, card: c.body.card })),
  /** 有哪些欄位、怎麼排、可以選什麼。 */
  "fields/list": anyone(async (c) => {
    const [b, f, jobs] = await Promise.all([placeBook(c), fieldBook(c), suggestTerms(c, "occupation", "", 500)]);
    return formView(b, f, jobs);
  }),
  "terms/suggest": me(async (c) => ({ list: isPool(c.body.pool) ? await suggestTerms(c, c.body.pool, String(c.body.text ?? ""), 20) : fail(404, "not_found", "沒有這個詞庫") })),
  /** 選上手、找人：打名字、代碼、中心都可以。 */
  "people/suggest": me((c) => suggestPeople(c, c.me, { text: c.body.text, kind: c.body.kind, limit: c.body.limit })),
};
