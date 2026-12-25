/** 前台直接叫會員中心（/api/v3/id/<路徑>）：原樣轉過去，由會員中心自己核對是誰、有沒有權限。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { post, type Routes } from "../../kernel/router.ts";
import { forgetSession } from "../../kernel/session.ts";

/**
 * 有哪些路徑、送什麼、回什麼：apps/id/README.md。
 * calm：這裡不需要先知道是誰（會員中心自己會認），名冊剛好沒回答時也不用叫他等。
 */
export const routes: Routes = [
  post("/id/*", "guest", async (c: Ctx) => {
    const res = await c.id.forward(c.params.rest ?? "", c.req, c.token);
    // 改的可能就是他自己的名片：不要再用 10 秒內的那一份
    if (c.token) forgetSession(c, c.token);
    return res;
  }, { calm: true }),
];
