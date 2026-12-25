/**
 * 舊接法：App 自己的事（設定、錯誤統計、串接說明），還有 App 的伺服器拿服務憑證來查會員。
 * 查會員只給「用過這款 App、而且帳號好好的」人；一款 App 只拿得到登記過的欄位和用途。
 */
import { type App, appOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { featuresOf } from "../features.ts";
import { HANDOFF, handoffText } from "../handoff.ts";
import { keepReports, readReports } from "../jobs/errors.ts";
import { hashSecret, newUuid } from "../lib/crypto.ts";
import { batch, inChunks, marks, row, rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { allowed, ipOf } from "../lib/http.ts";
import { epoch, JwtError, signingKeys, signJwt, verifyJwt } from "../lib/jwt.ts";
import { mailsOf } from "../members/contact.ts";
import { fieldBook } from "../members/fields.ts";
import { publicCode } from "../members/number.ts";
import { loadPeople, type Person } from "../members/person.ts";
import { type Book, hglobalOf, placeBook, rankName } from "../members/place.ts";
import { rankEnglish, shortRank } from "../members/rank-names.ts";
import { type Call, limited, type Mine, text, tooMany } from "./call.ts";
import { identityOf, isAmway, nickOf, numberOf, plainValue } from "./me.ts";

const mustKnow = async (x: Call, id: string | undefined): Promise<App> => (await appOf(x.c, id)) ?? fail(404, "app_not_found", "Unknown app");

/** GET /apps/:id/config：App 打開時看自己有沒有暫停、要不要更新、參加了哪些共用功能。 */
export async function config(x: Call, [id]: string[]) {
  const [app, f] = await Promise.all([mustKnow(x, id), featuresOf(x.c)]);
  const on = (key: keyof typeof f) => ({ enabled: f[key].joined(app.id) });
  const backup = on("weekly_backup");
  return {
    app_id: app.id, status: { on: "active", paused: "paused", off: "killed" }[app.state], min_version: app.min_version,
    config: {
      ...(JSON.parse(app.config_json) as object),
      eco_features: { dependency_alerts: on("deps_audit"), uptime_watch: on("uptime"), error_digest: on("error_digest"), weekly_backup: backup.enabled ? { ...backup, weekday: f.weekly_backup.weekday, keep: f.weekly_backup.keep } : backup },
    },
  };
}

/** POST /apps/:id/error-reports：不用登入，只有次數。 */
export async function errorReports(x: Call, [id]: string[]) {
  const app = await mustKnow(x, id);
  if (!(await allowed(x.c.env.RL_WRITE, `errrep:${app.id}:${ipOf(x.req)}`)) || !(await allowed(x.c.env.RL_WRITE, `errrep:${app.id}`))) tooMany();
  const list = readReports(x.body.reports);
  return { accepted: (await featuresOf(x.c)).error_digest.joined(app.id) ? await keepReports(x.c, app.id, list) : 0 };
}

/** GET /apps/:id/handoff：串接說明。兩款 App 用它判斷「是不是超級管理員」：不是就回 403，不可以回 401。 */
export async function handoff(x: Mine, [id]: string[]) {
  const app = await mustKnow(x, id);
  if (x.who.app !== app.id) return fail(403, "forbidden", "Only this App's own sign-in can read this");
  if (!(await row(x.c.roster, "SELECT 1 AS ok FROM roles WHERE member_id = ? AND role = 'super_admin'", x.who.member))) return fail(403, "forbidden", "Super admin only");
  const said = x.q.get("integrated");
  const integrated = said && /^\d{4}-\d{2}-\d{2}\.\d{1,3}$/.test(said) ? said : null;
  return { app_id: app.id, version: HANDOFF.version, updated: HANDOFF.updated, integrated, up_to_date: integrated === HANDOFF.version, text: handoffText(app, x.c.issuer) };
}

// ---------- 服務憑證 ----------
const KEEP = 600;
/** POST /service/token：App 的伺服器拿自己的鑰匙換十分鐘的服務憑證。 */
export async function serviceToken(x: Call) {
  await limited(x);
  const [id, secret] = [text(x, "app_id", 1, 32), text(x, "client_secret", 1, 200)];
  const [app, key] = await Promise.all([
    appOf(x.c, id),
    row<{ id: string; last_at: string | null }>(x.c.vault, "SELECT id, last_at FROM service_keys WHERE hash = ? AND app = ? AND kind = 'service' AND ended_at IS NULL", await hashSecret(secret), id),
  ]);
  if (app?.state !== "on" || !key) return fail(401, "invalid_client", "App 或金鑰不正確");
  const at = epoch(x.c.now);
  const token = await signJwt({ iss: x.c.issuer, sub: `app:${app.id}`, aud: x.c.issuer, app_id: app.id, scope: "service.lookup", iat: at, exp: at + KEEP, jti: newUuid(x.c.now.getTime()) }, (await signingKeys(x.c.env)).current, "svc+jwt");
  if (!key.last_at || Date.parse(key.last_at) < x.c.now.getTime() - 3_600_000) x.c.after(batch(x.c.vault, [st("UPDATE service_keys SET last_at = ? WHERE id = ?", x.c.at, key.id)]));
  return { access_token: token, token_type: "Bearer", expires_in: KEEP, scope: "service.lookup" };
}
/** 帶服務憑證來的是哪款 App；只能查自己的。 */
async function service(x: Call, id: string | undefined): Promise<App> {
  const token = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/.exec(x.req.headers.get("authorization") ?? "")?.[1];
  const said = token ? await verifyJwt(token, (await signingKeys(x.c.env)).all, { issuer: x.c.issuer, audience: x.c.issuer, now: epoch(x.c.now), typ: "svc+jwt", skew: 30 }).catch((e: unknown) => (e instanceof JwtError ? null : Promise.reject(e))) : null;
  const app = typeof said?.app_id === "string" ? await appOf(x.c, said.app_id) : null;
  if (app?.state !== "on") return fail(401, "unauthenticated", "Invalid or expired service token");
  return app.id === id ? app : fail(403, "forbidden", "This credential belongs to another App");
}
function idsOf(x: Call, max: number): string[] {
  const v = x.body.member_ids;
  const bad = (reason: string): never => fail(422, "invalid_field", "Invalid request", { field_key: "member_ids", reason });
  if (!Array.isArray(v) || v.some((s) => typeof s !== "string")) return bad("invalid_type");
  return v.length < 1 ? bad("too_small") : v.length > max || v.some((s: string) => s.length > 64) ? bad("too_big") : [...new Set(v as string[])];
}
/** 用過這款 App、帳號好好的。 */
const usersOf = async (c: Ctx, app: string, ids: string[]): Promise<string[]> =>
  (await inChunks(ids, 90, (part) => rows<{ id: string }>(c.roster, `SELECT p.id FROM app_members m JOIN persons p ON p.id = m.member_id WHERE m.app = ? AND m.member_id IN (${marks(part.length)}) AND p.state = 'ok' AND p.registered = 1`, app, ...part))).map((r) => r.id);

/** POST /apps/:id/contacts/lookup：會員的信箱，要登記過用途。 */
export async function contactLookup(x: Call, [id]: string[]) {
  const app = await service(x, id);
  const [ids, purpose] = [idsOf(x, 50), text(x, "purpose", 1, 64)];
  if (!app.purposes.includes(purpose)) return fail(403, "purpose_not_allowed", "這個用途沒有獲得杜杜龍授權", { purpose });
  const users = new Set(await usersOf(x.c, app.id, ids));
  const mails = users.size ? await mailsOf(x.c, app.id, [...users], purpose) : {};
  const own = users.size ? new Set((await rows<{ member_id: string }>(x.c.vault, `SELECT member_id FROM private_values WHERE key = 'contact_email' AND member_id IN (${marks(users.size)})`, ...users)).map((r) => r.member_id)) : new Set<string>();
  const found = ids.filter((m) => mails[m]);
  // 自己填的信箱沒有驗證過；登入帶來的是對方驗證過的
  return { contacts: found.map((m) => ({ member_id: m, email: mails[m], email_verified: !own.has(m) })), not_found: ids.filter((m) => !mails[m]) };
}

const SECRET = ["phone", "birthday", "contact_email"];
const EXTRA = ["avatar", "member_number", "public_code", "display_name", "hglobal", "identity"];
/** POST /apps/:id/members/lookup：一次最多一百位，要登記過欄位。 */
export async function memberLookup(x: Call, [id]: string[]) {
  const app = await service(x, id);
  const ids = idsOf(x, 100);
  const raw = x.body.fields;
  const fields = Array.isArray(raw) && raw.length && raw.every((f) => typeof f === "string") ? [...new Set(raw as string[])] : fail(422, "invalid_field", "Invalid request", { field_key: "fields", reason: Array.isArray(raw) && !raw.length ? "too_small" : "invalid_type" });
  if (x.body.use !== "process" && x.body.use !== "display") return fail(422, "invalid_field", "Invalid request", { field_key: "use", reason: "invalid_value" });
  if (!(await allowed(x.c.env.RL_READ, `svc-members:${app.id}`))) tooMany();
  const f = await fieldBook(x.c);
  const unknown = fields.filter((k) => !EXTRA.includes(k) && !f.map.has(k));
  if (unknown.length) return fail(422, "invalid_field", "不認得的欄位", { fields: unknown });
  const denied = fields.filter((k) => !app.fields.includes(k));
  if (denied.length) return fail(403, "field_not_allowed", "這些欄位沒有獲得杜杜龍授權", { fields: denied });
  const secret = fields.filter((k) => SECRET.includes(k));
  const users = await usersOf(x.c, app.id, ids);
  const [people, b] = await Promise.all([loadPeople(x.c, users, { secret: secret.length > 0 }), placeBook(x.c)]);
  // 看了誰的電話、生日、信箱要留紀錄（只記是誰，不記內容）
  if (secret.length && users.length) x.c.after(batch(x.c.vault, [st("INSERT INTO access_log (member_id, app, what, why, at) SELECT value, ?, ?, ?, ? FROM json_each(?)", app.id, secret.join(","), String(x.body.use), x.c.at, JSON.stringify(users))]));
  const one = (p: Person) => {
    const n = numberOf(p);
    const code = n.own || n.auto ? publicCode(n.list[0]!) : null;
    const more: Record<string, unknown> = { avatar: p.p.avatar, member_number: code, public_code: code && (p.code?.code ?? code), display_name: nickOf(p), hglobal: hglobalOf(b, p.p), identity: p.p.identity };
    const get = (k: string): unknown => (Object.hasOwn(more, k) ? more[k] : isAmway(k) && identityOf(p) === "non_amway" ? null : plainValue(f.map.get(k)!, p, b));
    return { member_id: p.p.id, fields: Object.fromEntries(fields.map((k) => [k, get(k)])), ...(fields.includes("member_number") || fields.includes("public_code") ? { auto: n.auto } : {}), ...(fields.includes("rank") ? rankWords(p, b) : {}) };
  };
  return { members: ids.flatMap((m) => (people.has(m) ? [one(people.get(m)!)] : [])), not_found: ids.filter((m) => !people.has(m)) };
}
/** 獎銜的三種寫法。獎章圖沒有一款 App 在用，不給。 */
function rankWords(p: Person, b: Book) {
  const code = identityOf(p) === "non_amway" ? null : (p.p.rank_own ?? p.dist.rank);
  const label = rankName(b, code);
  return { rank_label: label, rank_label_short: label && shortRank(label), rank_label_en: code && rankEnglish(code) };
}
