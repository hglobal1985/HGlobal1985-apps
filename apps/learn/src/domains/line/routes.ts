import type { Ctx } from "../../kernel/ctx.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { bindList, linePage, redo, saveLine } from "./admin.ts";
import { autoBind, bind, bindView, mine, unbind } from "./bind.ts";
import { webhook } from "./webhook.ts";

export const routes: Routes = [
  // 沒登入也看得到「這個連結可以用」，按了才請他登入。
  get("/line/bind", "guest", bindView),
  post("/line/bind", "member", bind),
  del("/line/bind", "member", async (c: Ctx) => ({ count: await unbind(c, c.me.id) })),
  get("/line/mine", "member", mine),
  post("/line/auto", "member", autoBind),
  get("/admin/line", "page:line", linePage),
  put("/admin/line", "page:line", saveLine),
  post("/admin/line/menu", "page:line", redo),
  get("/admin/line/binds", "page:line", bindList),
  del("/admin/line/binds/:member", "super", async (c: Ctx) => ({ count: await unbind(c, c.params.member!) })),
];
/** LINE 後台填的就是這個網址，一個字都不能變。停機時大門先收著，開放後補送。 */
export const compat: Routes = [post("/line/webhook", "open", webhook, { hold: true })];
