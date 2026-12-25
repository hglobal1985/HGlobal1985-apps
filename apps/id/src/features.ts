/**
 * 共用功能（錯誤週報、每週備份、網站巡檢、上傳設定…）：設定放一份，每一款 App 都照這一份，也可以說不參加。
 * 沒有存過設定＝開著、用預設；沒有說過參不參加＝參加。
 */
import type { SqlValue } from "../../../packages/shared/src/cloud.ts";
import { appsOf } from "./apps.ts";
import type { Ctx } from "./env.ts";
import { type Who, Work } from "./lib/changes.ts";
import { row, rows } from "./lib/db.ts";
import { fail } from "./lib/errors.ts";

export const FEATURES: Record<string, string> = { error_digest: "錯誤週報", weekly_backup: "每週備份", uptime: "網站巡檢", deps_audit: "套件安全提醒", upload: "上傳設定" };
type FeatureKey = "error_digest" | "weekly_backup" | "uptime" | "deps_audit";
/** 沒存過的數字用這些：錯誤週報星期一寄，每週備份星期日做、留八份。 */
const FIRST: Record<FeatureKey, { weekday: number; keep: number }> = { error_digest: { weekday: 1, keep: 0 }, weekly_backup: { weekday: 0, keep: 8 }, uptime: { weekday: 0, keep: 0 }, deps_audit: { weekday: 0, keep: 0 } };

export type Feature = { on: boolean; weekday: number; keep: number; settings: Record<string, unknown>; /** 這款 App 有沒有參加（沒開就都沒有）。 */ joined: (app: string) => boolean };
const whole = (v: unknown, min: number, max: number, first: number): number => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? (v as number) : first);
/** 這幾個功能現在怎麼設定（一趟查完）。 */
export async function featuresOf(c: Ctx): Promise<Record<FeatureKey, Feature>> {
  const [saved, apps] = await Promise.all([
    rows<{ key: string; settings_json: string }>(c.roster, "SELECT key, settings_json FROM features"),
    rows<{ key: string; app: string }>(c.roster, "SELECT key, app FROM feature_apps WHERE joined = 0"),
  ]);
  const one = (key: FeatureKey): Feature => {
    const settings = JSON.parse(saved.find((x) => x.key === key)?.settings_json ?? "{}") as Record<string, unknown>;
    const on = settings.enabled !== false;
    return { on, settings, weekday: whole(settings.weekday, 0, 6, FIRST[key].weekday), keep: whole(settings.keep, 1, 60, FIRST[key].keep), joined: (app) => on && !apps.some((x) => x.key === key && x.app === app) };
  };
  return { error_digest: one("error_digest"), weekly_backup: one("weekly_backup"), uptime: one("uptime"), deps_audit: one("deps_audit") };
}

export type FeatureView = { key: string; label: string; settings: Record<string, SqlValue>; apps: { app: string; name: string; joined: boolean; status: string | null; note: string | null; checkedAt: string | null }[] };
/** 後台「共用功能」。 */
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
    if (text.length > 20_000) return fail(422, "invalid_field", "設定太長了", { field: "settings" });
    w.put(null, "features", { key }, now, { settings_json: text, updated_at: c.at, by_id: who.by });
  }
  if (typeof v.app === "string") {
    if (!(await appsOf(c)).has(v.app)) return fail(404, "not_found", "找不到這款 App");
    const now = await row<{ joined: number; status: string | null; note: string | null; checked_at: string | null; updated_at: string }>(c.roster, "SELECT joined, status, note, checked_at, updated_at FROM feature_apps WHERE key = ? AND app = ?", key, v.app);
    w.put(null, "feature_apps", { key, app: v.app }, now, now ? { joined: v.joined === true ? 1 : 0, updated_at: c.at } : { joined: v.joined === true ? 1 : 0, status: null, note: null, checked_at: null, updated_at: c.at });
  }
  return { batch: (await w.save()).batch };
}
