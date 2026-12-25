/** 不是 /api 的網址：畫面、分享預覽、轉址（負責：帶頭；第一個畫面的樣子由「2 看」做）。 */
import type { App } from "../kernel/app.ts";
import type { Ctx } from "../kernel/ctx.ts";

export async function page(_c: Ctx, _app: App): Promise<Response> {
  return new Response("還沒接上畫面", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
}
