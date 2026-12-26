/** mail/*、line/*：行動大學寄信、綁定官方 LINE 前來問的。只有同一個雲端帳號裡的 App 伺服器自己可以叫，前台轉不過來。 */
import { fail } from "../lib/errors.ts";
import { linesOf, mailsOf } from "../members/contact.ts";
import { app, type Routes } from "../route.ts";

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export const MAIL_ROUTES: Routes = {
  "mail/find": app(async (c) => {
    if (c.app.kind !== "inside") return fail(403, "forbidden", "這款 App 不能查信箱");
    const members = list(c.body.members);
    return { emails: members.length ? await mailsOf(c, c.app.id, members, "寄通知信") : {} };
  }),
  "line/find": app(async (c) => {
    if (c.app.kind !== "inside") return fail(403, "forbidden", "這款 App 不能查 LINE 編號");
    const members = list(c.body.members);
    return { ids: members.length ? await linesOf(c, c.app.id, members) : {} };
  }),
};
