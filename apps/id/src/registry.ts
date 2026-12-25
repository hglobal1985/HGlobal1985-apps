/** 後台「App 登記」：新增、改、暫停、停用、刪除，換鑰匙，自動檢查。一款 App 的名稱、圖示、網址只登記在這裡。 */
import type { SqlValue } from "../../../packages/shared/src/cloud.ts";
import { type App, type AppRow, appsOf, forgetApps } from "./apps.ts";
import type { Ctx } from "./env.ts";
import { type Row, type Who, Work } from "./lib/changes.ts";
import { hashSecret, newUuid, randomToken } from "./lib/crypto.ts";
import { batch, both, note, row, rows, type Stmt, st } from "./lib/db.ts";
import { fail } from "./lib/errors.ts";
import { appSecret } from "./hooks.ts";
import { type FieldBook, fieldBook } from "./members/fields.ts";

/** 舊接法的權限範圍（新接法只看「可以查哪些欄位」）。 */
export const SCOPES: Record<string, string> = {
  "profile.read": "讀取會員基本資料與通知", "profile.basic.write": "修改基本資料", "profile.avatar.write": "更換或移除頭像", "profile.contact.write": "修改聯絡與地區資料", "profile.birthday.write": "修改生日",
  "profile.visibility.write": "設定各欄位要公開或隱藏", "profile.spouse.write": "夫妻綁定與解除", "amway.read": "讀取安麗資料與查詢資格", "amway.write": "修改安麗資料",
};
export const PURPOSES: Record<string, string> = { payment_notice: "付款相關通知（繳費提醒、收據、對帳）", course_notice: "課程相關通知（報名成功、開課、課程異動）", account_security: "帳號安全通知（異常登入、重要資料被修改）" };
/** 不是「欄位」、但可以給 App 用的資料。 */
const MORE: [string, string][] = [["display_name", "名字"], ["avatar", "頭像"], ["member_number", "會員編號"], ["public_code", "公開代碼（個人頁網址）"], ["hglobal", "是不是寰宇的人"], ["identity", "身分（事業經營者、會員消費者、非安麗）"], ["passed", "資料審核通過了沒有"]];
/** 電話、生日、信箱：永遠不給對外窗口。 */
const NEVER = new Set(["phone", "birthday", "contact_email"]);
export const fieldChoices = (f: FieldBook, outside: boolean): { key: string; label: string; group: string }[] => [
  ...MORE.map(([key, label]) => ({ key, label, group: "名片" })),
  ...f.list.filter((x) => x.active !== false && !(outside && NEVER.has(x.key))).map((x) => ({ key: x.key, label: x.label, group: { basic: "基本資料", education: "學歷", contact: "聯絡與地區", birthday: "生日", amway: "安麗資料", custom: "自訂欄位" }[x.group as string] ?? "其他" })),
];

type KeyRow = { id: string; app: string; kind: "service" | "outside"; created_at: string; last_at: string | null };
export type AppView = {
  id: string; name: string; state: AppRow["state"]; why: string | null; kind: AppRow["kind"]; url: string | null; icon: string | null; callback: string | null; origins: string[]; returns: string[]; fields: string[]; scopes: string[] | null; purposes: string[]; google: string[];
  minVersion: string; ios: string | null; android: string | null; hook: { url: string | null; on: boolean; waiting: number; failed: number; lastAt: string | null }; peopleUrl: string | null; dayLimit: number; today: number; members: number; lastAt: string | null;
  keys: { id: string; kind: string; at: string; lastAt: string | null }[]; leaves: string[];
};
export async function appList(c: Ctx): Promise<{ apps: AppView[]; choices: ReturnType<typeof fieldChoices>; scopes: typeof SCOPES; purposes: typeof PURPOSES }> {
  const [apps, used, hooks, keys, today, clients, f] = await Promise.all([
    rows<AppRow>(c.roster, "SELECT * FROM apps ORDER BY pos, id"),
    rows<{ app: string; n: number; at: string }>(c.roster, "SELECT app, COUNT(*) AS n, MAX(last_at) AS at FROM app_members GROUP BY app"),
    rows<{ app: string; waiting: number; failed: number; at: string | null }>(c.roster, "SELECT app, SUM(state = 'waiting') AS waiting, SUM(state = 'failed') AS failed, MAX(CASE WHEN state = 'sent' THEN last_at END) AS at FROM hooks GROUP BY app"),
    rows<KeyRow>(c.vault, "SELECT id, app, kind, created_at, last_at FROM service_keys WHERE ended_at IS NULL ORDER BY app, created_at DESC"),
    rows<{ app: string; n: number }>(c.vault, "SELECT s.app, s.n FROM (SELECT DISTINCT app FROM service_keys WHERE ended_at IS NULL) k CROSS JOIN service_uses s ON s.app = k.app AND s.day = ?", c.at.slice(0, 10)),
    rows<{ id: string; returns_json: string; leaves_json: string }>(c.vault, "SELECT id, returns_json, leaves_json FROM oauth_clients"),
    fieldBook(c),
  ]);
  const list = (j: string): string[] => JSON.parse(j) as string[];
  return {
    choices: fieldChoices(f, false), scopes: SCOPES, purposes: PURPOSES,
    apps: apps.map((a) => {
      const [u, h, o] = [used.find((x) => x.app === a.id), hooks.find((x) => x.app === a.id), clients.find((x) => x.id === a.id)];
      return {
        id: a.id, name: a.name, state: a.state, why: a.why, kind: a.kind, url: a.url, icon: a.icon, callback: a.callback, origins: list(a.origins_json), returns: a.kind === "login" ? list(o?.returns_json ?? "[]") : list(a.returns_json), leaves: list(o?.leaves_json ?? "[]"),
        fields: list(a.fields_json), scopes: a.scopes_json ? list(a.scopes_json) : null, purposes: list(a.purposes_json), google: list(a.google_json), minVersion: a.min_version, ios: a.ios, android: a.android,
        hook: { url: a.hook_url, on: a.hook_on === 1, waiting: h?.waiting ?? 0, failed: h?.failed ?? 0, lastAt: h?.at ?? null }, peopleUrl: a.people_url, dayLimit: a.day_limit, today: today.find((x) => x.app === a.id)?.n ?? 0, members: u?.n ?? 0, lastAt: u?.at ?? null,
        keys: keys.filter((k) => k.app === a.id).map((k) => ({ id: k.id, kind: k.kind, at: k.created_at, lastAt: k.last_at })),
      };
    }),
  };
}

const RESERVED = ["central", "account", "id", "admin", "www"];
const HTTPS = /^https:\/\/[^\s"'<>\\]{3,300}$/;
const RULE: Record<string, [RegExp, string]> = {
  origins: [/^https:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d{1,5})?$/, "網頁版網址要像 https://learn.hglobal1985.com（後面不用斜線）"],
  // 只收自己 App 的深連結：登入結果才不會被轉到沒登記的網頁
  returns: [/^(?!(?:https?|javascript|data|file|intent|blob|about):)[a-z][a-z0-9+.-]{1,30}:\/\/[A-Za-z0-9._~/-]{1,100}$/, "手機 App 的回傳網址要像 hglobal-learn://auth/callback"],
  google: [/^[A-Za-z0-9._:-]{1,200}$/, "Google 用戶端編號格式不正確"],
};
const bad = (message: string, field: string): never => fail(422, "invalid_field", message, { field, reason: "format" });
function listOf(v: unknown, key: string, now: string): string {
  if (v === undefined) return now;
  const all = [...new Set((Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean))];
  if (all.length > 10 || all.some((x) => !RULE[key]![0].test(x))) bad(RULE[key]![1], key);
  return JSON.stringify(all);
}
function urlOf(v: unknown, now: string | null, key: string, what: string): string | null {
  if (v === undefined) return now;
  const s = String(v ?? "").trim();
  return !s ? null : HTTPS.test(s) ? s : bad(`${what}要用 https:// 開頭`, key);
}
const known = (v: unknown, all: readonly string[], now: string, what: string): string => {
  if (v === undefined) return now;
  const list = [...new Set((Array.isArray(v) ? v : []).map(String))];
  const no = list.find((x) => !all.includes(x));
  return no ? bad(`${what}有不認得的項目：${no}`, what) : JSON.stringify(list);
};
const packageOf = (v: unknown, now: string | null, key: string): string | null => {
  if (v === undefined) return now;
  const s = String(v ?? "").trim();
  return !s ? null : s.length <= 150 && /^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/.test(s) ? s : bad("要像 com.hglobal1985.learn", key);
};

/**
 * 「接上新 App」和修改。新的只要名字和網址：同一家網域的，轉回網址、來源自動帶好。
 * kind：inside 同一個雲端帳號（內部連線）、outside 別的帳號（用鑰匙）、login 只拿寰宇帳號登入。
 */
export async function appSave(c: Ctx, v: Record<string, unknown>, who: Who): Promise<{ batch: string | null; id: string }> {
  const id = String(v.id ?? "").trim();
  if (!/^[a-z][a-z0-9-]{1,31}$/.test(id) || RESERVED.includes(id)) return bad("代號要 2～32 個小寫英文、數字或連字號，用英文開頭", "id");
  const now = await row<AppRow>(c.roster, "SELECT * FROM apps WHERE id = ?", id);
  if (now && v.create === true) return fail(409, "same_name", `已經有代號「${id}」的 App 了`);
  if (!now && v.create !== true) return fail(404, "not_found", "找不到這款 App");
  const name = v.name === undefined ? now?.name : String(v.name).trim();
  if (!name || name.length > 40 || /\p{Cc}/u.test(name)) return bad("名稱必填，最多 40 個字", "name");
  const kind = now?.kind ?? (["inside", "outside", "login"].includes(v.kind as string) ? (v.kind as AppRow["kind"]) : bad("要選怎麼接", "kind"));
  const url = urlOf(v.url, now?.url ?? null, "url", "網址");
  if (!now && !url) return bad("請填 App 的網址", "url");
  const origin = url ? new URL(url).origin : null;
  const f = await fieldBook(c);
  const next: Row = {
    name, url, icon: urlOf(v.icon, now?.icon ?? null, "icon", "圖示"),
    callback: kind === "login" ? null : urlOf(v.callback, now ? now.callback : origin && `${origin}/api/session/callback`, "callback", "登入後轉回的網址"),
    origins_json: listOf(v.origins, "origins", now?.origins_json ?? JSON.stringify(origin ? [origin] : [])), returns_json: kind === "login" ? "[]" : listOf(v.returns, "returns", now?.returns_json ?? "[]"), google_json: listOf(v.google, "google", now?.google_json ?? "[]"),
    fields_json: known(v.fields, fieldChoices(f, kind !== "inside").map((x) => x.key), now?.fields_json ?? '["display_name","avatar"]', "會員資料"),
    scopes_json: v.scopes === null ? null : v.scopes === undefined ? (now ? now.scopes_json : '["amway.read"]') : known(v.scopes, Object.keys(SCOPES), "[]", "權限範圍"), purposes_json: known(v.purposes, Object.keys(PURPOSES), now?.purposes_json ?? "[]", "聯絡信箱用途"),
    min_version: v.minVersion === undefined ? (now?.min_version ?? "0.0.0") : /^\d+\.\d+\.\d+$/.test(String(v.minVersion)) ? String(v.minVersion) : bad("最低版本要像 1.2.3", "minVersion"),
    ios: packageOf(v.ios, now?.ios ?? null, "ios"), android: packageOf(v.android, now?.android ?? null, "android"),
    hook_url: urlOf(v.hookUrl, now?.hook_url ?? null, "hookUrl", "通知網址"), people_url: urlOf(v.peopleUrl, now?.people_url ?? null, "peopleUrl", "名單網址"),
    day_limit: v.dayLimit === undefined ? (now?.day_limit ?? 20_000) : Math.min(1_000_000, Math.max(1, Math.trunc(Number(v.dayLimit)) || 20_000)), updated_at: c.at, by_id: who.by,
  };
  next.hook_on = (v.hookOn === undefined ? now?.hook_on === 1 : v.hookOn === true) && next.hook_url ? 1 : 0;
  const w = new Work(c, "app.save", who);
  if (now) w.set(null, "apps", { id }, now as unknown as Row, next);
  else w.add(null, "apps", { id }, { ...next, state: "on", why: null, kind, pos: (await row<{ n: number }>(c.roster, "SELECT COUNT(*) AS n FROM apps"))!.n + 1, config_json: "{}", hook_ver: 1, created_at: c.at });
  if (kind === "login") w.alsoVault(clientWork(c, id, name, v));
  const r = await w.save();
  forgetApps(c.roster);
  return { batch: r.batch, id };
}
/** 「用寰宇帳號登入」的網站：轉回網址要完全一樣才會放行。 */
function clientWork(c: Ctx, id: string, name: string, v: Record<string, unknown>): Stmt {
  const urls = (x: unknown): string | null => {
    if (x === undefined) return null;
    const all = [...new Set((Array.isArray(x) ? x : []).map((u) => String(u).trim()).filter(Boolean))];
    return all.length <= 10 && all.every((u) => HTTPS.test(u) && !u.includes("#")) ? JSON.stringify(all) : bad("轉回的網址要用 https:// 開頭", "returns");
  };
  const [returns, leaves] = [urls(v.returns), urls(v.leaves)];
  return st(
    `INSERT INTO oauth_clients (id, name, returns_json, leaves_json, scopes_json, state, created_at, updated_at) VALUES (?, ?, COALESCE(?, '[]'), COALESCE(?, '[]'), '["openid","profile"]', 'on', ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, returns_json = COALESCE(?, returns_json), leaves_json = COALESCE(?, leaves_json), updated_at = excluded.updated_at`,
    id, name, returns, leaves, c.at, c.at, returns, leaves,
  );
}

/** 開著／暫停登入（只是先不讓人新登入）／整款停用（所有查詢都不再回答它）。 */
export async function appState(c: Ctx, id: string, state: unknown, why: string | null, who: Who): Promise<{ batch: string | null }> {
  if (state !== "on" && state !== "paused" && state !== "off") return bad("狀態不正確", "state");
  const now = (await row<AppRow>(c.roster, "SELECT * FROM apps WHERE id = ?", id)) ?? fail(404, "not_found", "找不到這款 App");
  if (id === "learn" && state === "off") return fail(409, "needed", "行動大學不能整款停用（後台就在裡面），可以改成「暫停登入」");
  const w = new Work(c, "app.state", who);
  w.set(null, "apps", { id }, now as unknown as Row, { state, why: state === "on" ? null : why, updated_at: c.at, by_id: who.by });
  w.alsoVault(st("UPDATE oauth_clients SET state = ?, updated_at = ? WHERE id = ?", state === "off" ? "off" : "on", c.at, id));
  const r = await w.save();
  forgetApps(c.roster);
  return { batch: r.batch };
}
export async function appOrder(c: Ctx, ids: string[], who: Who): Promise<{ batch: string | null }> {
  const list = await rows<{ id: string; pos: number }>(c.roster, "SELECT id, pos FROM apps ORDER BY pos, id");
  const w = new Work(c, "app.save", who);
  for (const a of list) if (ids.includes(a.id)) w.set(null, "apps", { id: a.id }, a, { pos: ids.indexOf(a.id) + 1 });
  const r = await w.save();
  forgetApps(c.roster);
  return { batch: r.batch };
}
/** 刪除登記：沒有會員用過的才可以；有人用過的請停用。 */
export async function appDrop(c: Ctx, id: string, who: Who): Promise<{ ok: true }> {
  const now = (await row<AppRow>(c.roster, "SELECT * FROM apps WHERE id = ?", id)) ?? fail(404, "not_found", "找不到這款 App");
  const used = await row<{ n: number }>(c.roster, "SELECT COUNT(*) AS n FROM app_members WHERE app = ?", id);
  if (used?.n) return fail(409, "in_use", `有 ${used.n} 位會員用過，不能刪除，請改成停用`);
  await both(
    c, "app.drop",
    [st("UPDATE service_keys SET ended_at = ? WHERE app = ? AND ended_at IS NULL", c.at, id), st("DELETE FROM oauth_clients WHERE id = ?", id)],
    [st("DELETE FROM apps WHERE id = ?", id), st("DELETE FROM feature_apps WHERE app = ?", id), st("DELETE FROM hooks WHERE app = ?", id), note(c, "app.drop", null, who.by, who.app, { app: id, name: now.name })],
  );
  forgetApps(c.roster);
  return { ok: true };
}

/** 發一把新鑰匙：只在這一次顯示。舊的先留著，換好了再按「停用舊的」，中間才不會斷。 */
export async function appKey(c: Ctx, id: string, what: unknown, who: Who): Promise<{ key: string; name: string }> {
  const app = (await row<AppRow>(c.roster, "SELECT * FROM apps WHERE id = ?", id)) ?? fail(404, "not_found", "找不到這款 App");
  if (what === "hook") {
    // 簽章鑰匙由總鑰匙加版本算出來，換版本就是換鑰匙
    await batch(c.roster, [st("UPDATE apps SET hook_ver = hook_ver + 1, updated_at = ? WHERE id = ?", c.at, id), note(c, "app.key", null, who.by, who.app, { app: id, kind: "通知簽章" })]);
    forgetApps(c.roster);
    return { key: await appSecret(c, id, app.hook_ver + 1), name: "WEBHOOK_SECRET" };
  }
  if (app.kind === "login") {
    const secret = randomToken(32);
    await both(c, "app.key", [st("UPDATE oauth_clients SET secret_hash = ?, updated_at = ? WHERE id = ?", await hashSecret(secret), c.at, id)], [note(c, "app.key", null, who.by, who.app, { app: id, kind: "登入用的密碼" })]);
    return { key: secret, name: "client_secret" };
  }
  const kind = app.kind === "outside" ? "outside" : "service";
  const key = `${kind === "outside" ? "hgo_" : "hgs_"}${randomToken(32)}`;
  await both(
    c, "app.key", [st("INSERT INTO service_keys (id, app, kind, hash, created_at, by_id) VALUES (?, ?, ?, ?, ?, ?)", newUuid(c.now.getTime()), id, kind, await hashSecret(key), c.at, who.by)],
    [note(c, "app.key", null, who.by, who.app, { app: id, kind: kind === "outside" ? "對外窗口" : "伺服器" })],
  );
  return { key, name: kind === "outside" ? "HGLOBAL_KEY" : "CENTRAL_SERVICE_SECRET" };
}
/** 停掉一把鑰匙：馬上不能用。 */
export async function appKeyStop(c: Ctx, key: string, who: Who): Promise<{ ok: true }> {
  const k = (await row<{ app: string; kind: string }>(c.vault, "SELECT app, kind FROM service_keys WHERE id = ? AND ended_at IS NULL", key)) ?? fail(404, "not_found", "這把鑰匙已經停用了");
  await both(c, "app.key", [st("UPDATE service_keys SET ended_at = ? WHERE id = ?", c.at, key)], [note(c, "app.key", null, who.by, who.app, { app: k.app, stop: true })]);
  return { ok: true };
}

export type AppCheck = { what: string; ok: boolean | null; why?: string };
/** 接好了沒有：系統自己一項一項看。null＝還沒有人用過，看不出來。 */
export async function appCheck(c: Ctx, id: string): Promise<{ checks: AppCheck[] }> {
  forgetApps(c.roster);
  const app = (await appsOf(c)).get(id) ?? fail(404, "not_found", "找不到這款 App");
  const [login, key] = await Promise.all([
    row<{ at: string }>(c.vault, "SELECT MAX(created_at) AS at FROM logins WHERE app = ?", id),
    row<{ last_at: string | null }>(c.vault, "SELECT last_at FROM service_keys WHERE app = ? AND ended_at IS NULL ORDER BY last_at DESC LIMIT 1", id),
  ]);
  const checks: AppCheck[] = [];
  const reach = async (what: string, url: string | null): Promise<void> => {
    if (!url) return;
    const r = await c.fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(8000) }).catch(() => null);
    checks.push({ what, ok: !!r && r.status < 500 && r.status !== 404, ...(r && r.status < 500 && r.status !== 404 ? {} : { why: r ? `網站回了 ${r.status}` : "打不開" }) });
  };
  await reach("網址打得開", app.url);
  if (app.kind !== "login") {
    checks.push({ what: "登入後轉回的網址是自己的網站", ok: !app.callback || app.origins.includes(new URL(app.callback).origin), ...(app.callback && !app.origins.includes(new URL(app.callback).origin) ? { why: "轉回網址和網頁版網址不是同一個網站" } : {}) });
    await reach("轉回的網址接得到", app.callback);
  }
  if (app.hook_on) checks.push(await hookCheck(c, app));
  checks.push({ what: "有人從這款 App 登入過", ok: login?.at ? true : null });
  if (app.kind === "outside") checks.push({ what: "用鑰匙查過會員資料", ok: key?.last_at ? true : null, ...(key ? {} : { why: "還沒有發鑰匙" }) });
  return { checks };
}
async function hookCheck(c: Ctx, app: App): Promise<AppCheck> {
  const { sendTest } = await import("./hooks.ts");
  const r = await sendTest(c, app);
  return { what: "收得到會員中心的通知", ok: r.ok, ...(r.ok ? {} : { why: r.why }) };
}

export type FeatureView = { key: string; label: string; settings: Record<string, SqlValue>; apps: { app: string; name: string; joined: boolean; status: string | null; note: string | null; checkedAt: string | null }[] };
/** 共用功能（錯誤週報、每週備份、上傳設定…）：設定放一份，每款 App 可以不參加。 */
export const FEATURES: Record<string, string> = { error_digest: "錯誤週報", weekly_backup: "每週備份", uptime: "網站巡檢", deps_audit: "套件安全提醒", upload: "上傳設定" };
export async function featureList(c: Ctx): Promise<{ list: FeatureView[] }> {
  const [all, joined, apps] = await Promise.all([
    rows<{ key: string; settings_json: string }>(c.roster, "SELECT key, settings_json FROM features ORDER BY key"),
    rows<{ key: string; app: string; joined: number; status: string | null; note: string | null; checked_at: string | null }>(c.roster, "SELECT key, app, joined, status, note, checked_at FROM feature_apps ORDER BY key, app"),
    appsOf(c),
  ]);
  const keys = [...new Set([...Object.keys(FEATURES), ...all.map((x) => x.key)])];
  return { list: keys.map((key) => ({ key, label: FEATURES[key] ?? key, settings: JSON.parse(all.find((x) => x.key === key)?.settings_json ?? "{}") as Record<string, SqlValue>, apps: [...apps.values()].filter((a) => a.kind !== "login").map((a) => { const j = joined.find((x) => x.key === key && x.app === a.id); return { app: a.id, name: a.name, joined: j ? j.joined === 1 : false, status: j?.status ?? null, note: j?.note ?? null, checkedAt: j?.checked_at ?? null }; }) })) };
}
export async function featureSave(c: Ctx, v: { key: unknown; settings?: unknown; app?: unknown; joined?: unknown }, who: Who): Promise<{ batch: string | null }> {
  const key = String(v.key ?? "");
  if (!Object.hasOwn(FEATURES, key)) return fail(404, "not_found", "沒有這個共用功能");
  const w = new Work(c, "feature.save", who);
  if (v.settings && typeof v.settings === "object") {
    const now = await row<{ settings_json: string; updated_at: string; by_id: string | null }>(c.roster, "SELECT settings_json, updated_at, by_id FROM features WHERE key = ?", key);
    const text = JSON.stringify(v.settings);
    if (text.length > 20_000) return bad("設定太長了", "settings");
    w.put(null, "features", { key }, now, { settings_json: text, updated_at: c.at, by_id: who.by });
  }
  if (typeof v.app === "string") {
    if (!(await appsOf(c)).has(v.app)) return fail(404, "not_found", "找不到這款 App");
    const now = await row<{ joined: number; status: string | null; note: string | null; checked_at: string | null; updated_at: string }>(c.roster, "SELECT joined, status, note, checked_at, updated_at FROM feature_apps WHERE key = ? AND app = ?", key, v.app);
    w.put(null, "feature_apps", { key, app: v.app }, now, now ? { joined: v.joined === true ? 1 : 0, updated_at: c.at } : { joined: v.joined === true ? 1 : 0, status: null, note: null, checked_at: null, updated_at: c.at });
  }
  return { batch: (await w.save()).batch };
}
