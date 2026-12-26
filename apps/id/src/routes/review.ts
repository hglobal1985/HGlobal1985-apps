/** review/*：審核頁。誰可以按由 members/review.ts 一件一件檢查。 */
import { decide, HISTORY, history, legacyDecide, legacyList, waitingCount, waitingFor } from "../members/reviews.ts";
import { me, type Routes } from "../route.ts";
import { hqOnly, list, self, str } from "../who.ts";

export const REVIEW_ROUTES: Routes = {
  "review/list": me(async (c) => ({ list: await waitingFor(c, c.me) })),
  "review/count": me(async (c) => ({ waiting: await waitingCount(c, c.me) })),
  "review/decide": me((c) => decide(c, c.me, list(c.body.ids), c.body.ok === true, str(c.body.why, 100) || null, self(c))),
  "review/history": me(async (c) => {
    const list = await history(c, c.me, { before: str(c.body.before), member: str(c.body.member) });
    return { list, next: list.length === HISTORY ? list.at(-1)!.asked : null };
  }),
  "review/legacy": me(async (c) => (hqOnly(c), legacyList(c, str(c.body.after)))),
  "review/legacy/decide": me(async (c) => (hqOnly(c), legacyDecide(c, c.me, list(c.body.members, 100), c.body.ok === true, self(c)))),
};
