/** 前台直接叫會員中心（/api/v3/id/<路徑>）：原樣轉過去，由會員中心自己核對是誰、有沒有權限。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { get, post, type Routes } from "../../kernel/router.ts";
import { forgetSession } from "../../kernel/session.ts";
import { facesIn } from "./faces.ts";
import { follow } from "./follow.ts";
import { plainAnswer, plainIn } from "./unit-names.ts";

/** 通知要等幾秒才拿得到：會員中心留十秒給人按「復原」。 */
const SOON = 12;

/**
 * 只讀、不會改到東西的：畫面用 GET 拿（useApi 才能先畫上次的、背後再換新的）。要送的內容放網址的 ?b=（JSON）。
 * 沒有列在這裡的一律只收 POST：會改資料的、要留「誰看過」紀錄的，不可以讓一個連結就做掉。
 */
export const READS = new Set(
  `me/profile me/leave me/apps me/links me/cards me/invitees login/open login/list session/list card/page card/invite fields/list badges/sets terms/suggest people/suggest
  review/list review/count review/history review/legacy people/list people/one people/leaving people/devices couples/list merge/plan merge/list dups/list claims/list names/list today/count today/overview changes/list
  units/list roles/list ranks/list assist/me assist/list assist/one assist/groups helpers/list terms/list fields/all platforms/list settings/list apps/list apps/check apps/errors features/list keys/list`.split(/\s+/),
);
const bodyIn = (b: string): object => {
  try {
    const x: unknown = b ? JSON.parse(b) : {};
    return x && typeof x === "object" && !Array.isArray(x) ? x : {};
  } catch {
    return {};
  }
};

/**
 * 一頁一頁往下拿的清單（?more=1）：會員中心回 { list, next }，前台的 useMore 要 { items, next }、下一頁用 ?after= 來拿。
 * 有的清單用 after、有的用 before（看更早的），兩個都給，它只認自己的那一個。
 */
async function paged(c: Ctx, path: string): Promise<object> {
  const after = c.q("after");
  const said = await c.id.call<{ list?: unknown[]; next?: string | null }>(path, { ...bodyIn(c.q("b") ?? ""), ...(after ? { after, before: after } : {}) }, c.token);
  const { list = [], next = null, ...rest } = await plainIn(c, path, await facesIn(c, path, said));
  return { ...rest, items: list, next };
}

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
  get("/id/*", "guest", async (c: Ctx) => {
    const path = c.params.rest ?? "";
    if (!READS.has(path)) return fail(404, "not_found", "沒有這個功能");
    return c.q("more") ? paged(c, path) : plainIn(c, path, await facesIn(c, path, await c.id.call<object>(path, bodyIn(c.q("b") ?? ""), c.token)));
  }, { calm: true }),
  post("/id/*", "guest", async (c: Ctx) => {
    // 會員中心收的最大是獎章圖（4 MB）；再大的不讀進來
    const body = await c.bytes(12, "送出的內容太大了，請分幾次送");
    const res = await c.id.forward(c.params.rest ?? "", new Request(c.req.url, { method: "POST", headers: c.req.headers, body }), c.token);
    // 改的可能就是他自己的名片：不要再用 10 秒內的那一份
    if (c.token) forgetSession(c, c.token);
    // 剛剛那一下合併、刪除了誰，或有通知要送：不用等下一分鐘
    const news = res.headers.get("x-hg-news") ?? "";
    if (news.includes("now")) c.after(() => follow(c), "跟上會員中心");
    if (news.includes("soon")) c.after(enqueue(c, { kind: "members.follow", key: "members.follow", delay: SOON }), "拿會員中心的通知");
    return plainAnswer(c, c.params.rest ?? "", res);
  }, { calm: true }),
];
