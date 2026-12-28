/** 掃別人的通行證：是誰。工作人員要對照片和名字，所以給的是名片（大家本來就看得到的那些）；沒有電話、生日。 */
import type { Card } from "../../../../../packages/shared/src/member.ts";
import { passCodeOf } from "../../../../../packages/shared/src/pass.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { get, type Routes } from "../../kernel/router.ts";
import { cardOwners } from "./am-card.ts";

export type Scanned = { list: Card[] };
/** 夫妻共用、後面沒有 -1／-2 的編號是兩個人：兩位都給，請他對照片選。 */
async function scan(c: Ctx): Promise<Scanned> {
  const text = c.q("code") ?? "";
  const code = passCodeOf(text);
  // 我們自己的條碼、編號先認；認不出來，才看是不是哪一位上傳的 Am-Card。
  const mine = code ? (await c.roster.byCode(code)).members : [];
  const members = mine.length ? mine : await cardOwners(c, text);
  if (!code && !members.length) return fail(400, "bad_code", "認不出這張條碼是誰的。安麗會員請直接打會員編號");
  const cards = await c.roster.cards(members);
  const list = members.map((id) => cards.get(id)).filter((x): x is Card => !!x && x.state !== "gone");
  return list.length ? { list } : fail(404, "no_member", "找不到這位會員，請確認編號有沒有打錯");
}
export const passRoutes: Routes = [get("/members/scan", "member", scan)];
