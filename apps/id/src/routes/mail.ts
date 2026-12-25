/** mail/*：行動大學寄信前來問信箱。只有同一個雲端帳號裡的 App 伺服器自己可以叫，前台轉不過來。 */
import { fail } from "../lib/errors.ts";
import { mailsOf } from "../members/contact.ts";
import { app, type Routes } from "../route.ts";

export const MAIL_ROUTES: Routes = {
  "mail/find": app(async (c) => {
    if (c.app.kind !== "inside") return fail(403, "forbidden", "這款 App 不能查信箱");
    const members = Array.isArray(c.body.members) ? c.body.members.filter((x): x is string => typeof x === "string") : [];
    return { emails: members.length ? await mailsOf(c, c.app.id, members, "寄通知信") : {} };
  }),
};
