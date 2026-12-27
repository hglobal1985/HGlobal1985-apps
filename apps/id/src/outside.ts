/**
 * 對外窗口：別的雲端帳號的 App 接不到內部連線，改從公開網路來，每款帶自己的鑰匙。
 *   POST /out/roster/<函式>、POST /out/id/<路徑>，標頭 x-hg-key；進出的格式和內部連線一樣（packages/member-kit 的 outside() 就是接這裡）。
 * 給得比內部少很多：只開放下面這幾支；只查得到用過這款 App 的人；名片只留後台登記過的欄位；一天查幾位有上限。
 * 這裡絕對不可以因為鑰匙或上限的問題回 401：App 會把 401 當成「這位會員登出了」。
 */
import type { ExecutionContext } from "../../../packages/shared/src/cloud.ts";
import type { Card } from "../../../packages/shared/src/member.ts";
import type { ViewerAnswer } from "../../../packages/member-kit/src/types.ts";
import { type App, appOf } from "./apps.ts";
import { type Ctx, type Deps, type Env, makeCtx } from "./env.ts";
import { internalFetch } from "./internal.ts";
import { hashSecret } from "./lib/crypto.ts";
import { batch, row, st } from "./lib/db.ts";
import { fail, failBody } from "./lib/errors.ts";
import { allowed, ipOf } from "./lib/http.ts";
import { fieldBook } from "./members/fields.ts";
import { rosterFetch } from "./roster/handler.ts";
import { EXTRA, fieldsOf, SECRET, usersOf } from "./v1/lookup.ts";

type Body = Record<string, unknown>;
type Out = { c: Ctx; app: App; body: Body; /** 今天還可以查幾位。 */ left: number; /** 照原樣問名冊窗口。 */ ask: <T>(fn: string, body: Body) => Promise<T> };
/** 回答，和這一次查了幾位（算進今天的次數）。 */
type Answer = { body: object; people: number };

/** 登記的欄位 → 名片上的哪幾格。沒登記的那幾格是空的（格子留著，App 讀的時候才不會壞）。 */
const SHOWS: Record<string, (keyof Card)[]> = {
  display_name: ["name", "noName"], avatar: ["avatar", "own"], public_code: ["code"], identity: ["kind"], rank: ["rank", "rankName", "rankLevel", "badge"], education_center: ["center"], education_system: ["system"], job_title: ["titles"], join_date: ["since"],
};
const BLANK = { code: null, name: "", avatar: null, kind: "outsider", rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [], founder: false, spouse: null, since: null } as const;
export function trim(card: Card, fields: readonly string[]): Card {
  const show = fields.flatMap((f) => SHOWS[f] ?? []);
  return { id: card.id, ...BLANK, titles: [], roles: [], ...Object.fromEntries(show.filter((k) => card[k] !== undefined).map((k) => [k, card[k]])), registered: card.registered, state: card.state, ver: card.ver };
}
/** 等審核的欄位、獎章樣式也只在登記過時才給；登出要用的時間和編號一定給。 */
const trimAnswer = (a: ViewerAnswer, app: App): ViewerAnswer => ({
  card: trim(a.card, app.fields), needsSetup: a.needsSetup, waiting: a.waiting.filter((k) => app.fields.includes(k === "center" ? "education_center" : k)), badgeSet: app.fields.includes("rank") ? a.badgeSet : null, signedOutBefore: a.signedOutBefore, signedOut: a.signedOut, at: a.at,
});
const idsOf = (v: unknown, left: number): string[] => {
  const ids = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 100))] : [];
  if (ids.length > 100) fail(422, "invalid_field", "一次最多查 100 位");
  return ids.length > left ? full() : ids;
};
const full = (): never => fail(429, "day_limit", "今天查的人數到上限了，明天早上 8 點恢復；要調高請找杜杜龍");

const ROSTER: Record<string, (x: Out) => Promise<Answer>> = {
  async viewer(x) {
    const id = String(x.body.id ?? "");
    if (!x.left) full();
    // 沒用過這款 App 的人回 null。剛登入、「用過」還沒記好的那一下看登入紀錄，才不會把他當成登出
    const mine =
      (await row(x.c.roster, "SELECT 1 AS y FROM app_members WHERE app = ? AND member_id IN (SELECT COALESCE(merged_into, id) FROM persons WHERE id = ?)", x.app.id, id)) ??
      (await row(x.c.vault, "SELECT 1 AS y FROM logins WHERE member_id = ? AND app = ? AND ended_at IS NULL LIMIT 1", id, x.app.id));
    const a = mine ? await x.ask<ViewerAnswer | null>("viewer", { id }) : null;
    return { body: (a && trimAnswer(a, x.app)) as object, people: a ? 1 : 0 };
  },
  async cards(x) {
    const users = await usersOf(x.c, x.app.id, idsOf(x.body.ids, x.left));
    const r = await x.ask<{ cards: Card[]; at: string }>("cards", { ids: users });
    return { body: { cards: r.cards.map((k) => trim(k, x.app.fields)), at: r.at }, people: r.cards.length };
  },
  /** 名片上沒有的欄位（例：興趣、學歷）：要登記過，一次說要哪幾個。 */
  async fields(x) {
    const ids = idsOf(x.body.ids, x.left);
    const want = [...new Set((Array.isArray(x.body.fields) ? x.body.fields : []).map(String))];
    if (!want.length) fail(422, "invalid_field", "要說查哪幾個欄位（fields）");
    const book = await fieldBook(x.c);
    const denied = want.filter((k) => !x.app.fields.includes(k) || SECRET.includes(k) || !(EXTRA.includes(k) || k === "passed" || book.map.has(k)));
    if (denied.length) fail(403, "field_not_allowed", `這幾個欄位沒有登記：${denied.join("、")}。請杜杜龍在後台「每一款 App」加上去`, { fields: denied });
    const members = await fieldsOf(x.c, x.app.id, ids, want, "outside");
    return { body: { members, at: x.c.at }, people: members.length };
  },
  /** 單位、獎銜階梯不是某個人的資料。 */
  units: async (x) => ({ body: await x.ask("units", {}), people: 0 }),
  ranks: async (x) => ({ body: await x.ask("ranks", {}), people: 0 }),
  /** 登出、停用、合併、刪除都靠它，漏一筆就會出事，所以整份給；裡面只有編號，沒有任何人的資料。 */
  events: async (x) => ({ body: await x.ask("events", x.body), people: 0 }),
};
/** 登入相關的：不算在今天的次數裡，會員才不會因為 App 查太多而不能登入。 */
const LOGIN = new Set(["login/open", "session/redeem", "session/check", "session/close"]);

const HOUR = 3_600_000;
/** 鑰匙是哪一款 App 的；停用、暫停的不能用。 */
async function appOfKey(c: Ctx, req: Request): Promise<App> {
  const said = req.headers.get("x-hg-key") ?? "";
  if (!/^hgo_[\w-]{20,200}$/.test(said)) fail(403, "bad_key", "沒有帶鑰匙（標頭 x-hg-key），或格式不對");
  const key = await row<{ id: string; app: string; last_at: string | null }>(c.vault, "SELECT id, app, last_at FROM service_keys WHERE hash = ? AND kind = 'outside' AND ended_at IS NULL", await hashSecret(said));
  const app = await appOf(c, key?.app);
  if (!key || !app) return fail(403, "bad_key", "鑰匙不對，或已經停用了。請杜杜龍在後台重新發一把");
  if (app.kind !== "outside") return fail(403, "bad_key", "這款 App 不是走對外窗口，不能用這把鑰匙");
  if (app.state !== "on") return fail(403, app.state === "off" ? "app_off" : "app_paused", `這款 App ${app.state === "off" ? "已經停用" : "暫停使用中"}${app.why ? `：${app.why}` : ""}`);
  if (!key.last_at || Date.parse(key.last_at) < c.now.getTime() - HOUR) c.after(batch(c.vault, [st("UPDATE service_keys SET last_at = ? WHERE id = ?", c.at, key.id)]));
  return app;
}
export async function outsideFetch(req: Request, env: Env, exec: ExecutionContext, deps?: Deps): Promise<Response> {
  const c = makeCtx(env, exec, deps);
  const [, , where, ...rest] = new URL(req.url).pathname.split("/");
  const name = rest.join("/");
  try {
    if (Number(req.headers.get("content-length") ?? 0) > 100_000) fail(413, "too_big", "內容太大");
    if (!(await allowed(env.RL_AUTH, `out:${ipOf(req)}`))) fail(429, "rate_limited", "太多次了，請等一分鐘再試");
    const app = await appOfKey(c, req);
    if (where === "id" && LOGIN.has(name)) return await login(name, app, req, env, exec, deps);
    const run = where === "roster" && Object.hasOwn(ROSTER, name) ? ROSTER[name] : undefined;
    if (!run) return fail(404, "not_found", "對外窗口沒有這個功能");
    if (!(await allowed(env.RL_READ, `out:${app.id}`))) fail(429, "rate_limited", "太多次了，請等一分鐘再試");
    const day = c.at.slice(0, 10);
    const used = (await row<{ n: number }>(c.vault, "SELECT n FROM service_uses WHERE app = ? AND day = ?", app.id, day))?.n ?? 0;
    const ask = async <T>(fn: string, body: Body): Promise<T> => {
      const r = await rosterFetch(new Request(`https://roster/${fn}`, { method: "POST", headers: { "x-hg-app": app.id }, body: JSON.stringify(body) }), { DB: env.ROSTER, ISSUER: env.ISSUER });
      return r.ok ? ((await r.json()) as T) : fail(503, "server_error", "名冊暫時沒有回答");
    };
    const got = await run({ c, app, body: ((await req.json().catch(() => null)) ?? {}) as Body, left: Math.max(0, app.day_limit - used), ask });
    // 次數先記好才回答：不可以因為紀錄還沒寫完就多查
    if (got.people) await batch(c.vault, [st("INSERT INTO service_uses (app, day, n) VALUES (?, ?, ?) ON CONFLICT (app, day) DO UPDATE SET n = n + excluded.n", app.id, day, got.people)]);
    return json(got.body, 200);
  } catch (e) {
    const { status, ...error } = failBody(e);
    return json({ error }, status, status === 503 ? { "retry-after": "2" } : {});
  }
}
/** 登入那幾支：身分用鑰匙認出來的 App，不聽請求自己說的。回答裡的名片一樣只留登記過的欄位。 */
async function login(name: string, app: App, req: Request, env: Env, exec: ExecutionContext, deps?: Deps): Promise<Response> {
  const token = req.headers.get("authorization");
  const r = await internalFetch(new Request(`https://id/${name}`, { method: "POST", headers: { "x-hg-app": app.id, "content-type": "application/json", ...(token ? { authorization: token } : {}) }, body: await req.text() }), env, exec, deps);
  const body = (await r.json()) as { answer?: ViewerAnswer };
  return json(body.answer ? { ...body, answer: trimAnswer(body.answer, app) } : body, r.status);
}
const json = (body: unknown, status: number, headers: Record<string, string> = {}): Response => Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });
