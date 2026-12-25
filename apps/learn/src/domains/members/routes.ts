/** 前台直接叫會員中心（/api/v3/id/<路徑>）：原樣轉過去，由會員中心自己核對是誰、有沒有權限。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { post, type Routes } from "../../kernel/router.ts";
import { forgetSession } from "../../kernel/session.ts";
import { follow } from "./follow.ts";

/** 通知要等幾秒才拿得到：會員中心留十秒給人按「復原」。 */
const SOON = 12;

/** 畫面下方的「復原」：要還原什麼會員中心自己留著（十分鐘內、只能復原自己做的）。 */
export async function undoBatch(c: Ctx, batch: string): Promise<void> {
  await c.id.call("me/undo", { batch }, c.token);
  if (c.token) forgetSession(c, c.token);
}

/**
 * 有哪些路徑、送什麼、回什麼：apps/id/README.md。
 * calm：這裡不需要先知道是誰（會員中心自己會認），名冊剛好沒回答時也不用叫他等。
 */
export const routes: Routes = [
  post("/id/*", "guest", async (c: Ctx) => {
    const res = await c.id.forward(c.params.rest ?? "", c.req, c.token);
    // 改的可能就是他自己的名片：不要再用 10 秒內的那一份
    if (c.token) forgetSession(c, c.token);
    // 剛剛那一下合併、刪除了誰，或有通知要送：不用等下一分鐘
    const news = res.headers.get("x-hg-news") ?? "";
    if (news.includes("now")) c.after(() => follow(c), "跟上會員中心");
    if (news.includes("soon")) c.after(enqueue(c, { kind: "members.follow", key: "members.follow", delay: SOON }), "拿會員中心的通知");
    return res;
  }, { calm: true }),
];
