/** App 登記：每一款的名字、網址、可以轉回哪裡。登入、舊接法、後台都從這裡讀。 */
import type { D1Database } from "../../../packages/shared/src/cloud.ts";
import type { Ctx } from "./env.ts";
import { fail } from "./lib/errors.ts";
import { safePath, sameFamily } from "./lib/http.ts";

export type AppRow = {
  id: string; name: string; state: "on" | "paused" | "off"; why: string | null; kind: "inside" | "outside" | "login"; url: string | null; icon: string | null; pos: number; callback: string | null;
  origins_json: string; returns_json: string; fields_json: string; scopes_json: string | null; purposes_json: string; google_json: string; config_json: string; min_version: string; ios: string | null; android: string | null;
  hook_url: string | null; hook_on: number; hook_ver: number; people_url: string | null; day_limit: number; created_at: string; updated_at: string; by_id: string | null;
};
export type App = AppRow & { origins: string[]; returns: string[]; /** 可以查哪些欄位、哪些用途可以拿信箱。 */ fields: string[]; purposes: string[] };

/** 半分鐘重看一次；資料庫讀不到時，五分鐘內的舊份照用，再舊就不認（寧可不讓人登入，也不要認錯 App）。 */
const FRESH = 30_000;
const STALE = 300_000;
const kept = new WeakMap<D1Database, { at: number; apps: Map<string, App> }>();
export const forgetApps = (db: D1Database): void => void kept.delete(db);

export async function appsOf(c: Pick<Ctx, "roster" | "now">): Promise<Map<string, App>> {
  const had = kept.get(c.roster);
  const age = had ? c.now.getTime() - had.at : Infinity;
  if (had && age >= 0 && age < FRESH) return had.apps;
  try {
    const list = (await c.roster.prepare("SELECT * FROM apps ORDER BY id").all<AppRow>()).results;
    const read = (v: string): string[] => JSON.parse(v) as string[];
    const apps = new Map(list.map((a) => [a.id, { ...a, origins: read(a.origins_json), returns: read(a.returns_json), fields: read(a.fields_json), purposes: read(a.purposes_json) }]));
    kept.set(c.roster, { at: c.now.getTime(), apps });
    return apps;
  } catch (e) {
    if (had && age < STALE) return had.apps;
    throw e;
  }
}
export const appOf = async (c: Pick<Ctx, "roster" | "now">, id: string | null | undefined): Promise<App | null> => (id ? ((await appsOf(c)).get(id) ?? null) : null);

/** 可以登入的 App：登記過、開著。 */
export async function mustApp(c: Pick<Ctx, "roster" | "now">, id: string | null | undefined): Promise<App> {
  const app = await appOf(c, id);
  if (!app) return fail(404, "unknown_app", "這款 App 還沒有在會員中心登記");
  if (app.state === "off") return fail(403, "app_off", `${app.name}已經停用`);
  if (app.state === "paused") return fail(403, "app_paused", app.why ? `${app.name}暫時不能登入：${app.why}` : `${app.name}暫時不能登入，請晚一點再試`);
  return app;
}

/**
 * 登入完可以轉回哪裡：沒指定就是登記的 callback；要指定，只能是登記過的手機 App 網址。
 * 網址一律用登記的，不用請求裡帶來的，別人才沒辦法把登入結果轉到自己的網站。
 */
export function returnOf(app: App, want: string | null): string {
  const to = want ? (app.returns.includes(want) ? want : null) : app.callback;
  return to ?? fail(400, "bad_return", "這款 App 沒有登記這個轉回網址");
}
/** App 自己網站裡的路徑；不像樣的一律回首頁。 */
export const backOf = (v: string | null): string => (safePath(v) ? v : "/");

/** 這個網頁來源是哪一款 App 的（同一家網域才算，瀏覽器才會帶得到登入記號）。 */
export async function appOfOrigin(c: Pick<Ctx, "roster" | "now" | "issuer">, origin: string | null): Promise<App | null> {
  if (!origin || !sameFamily(origin, c.issuer)) return null;
  for (const a of (await appsOf(c)).values()) if (a.state === "on" && a.origins.includes(origin)) return a;
  return null;
}
