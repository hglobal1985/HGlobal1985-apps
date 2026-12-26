/**
 * 每一款 App 的錯誤統計：只收「種類、頁面、版本、幾次」，不收任何文字，留 35 天。
 * 在行動大學後台「每一款 App」的那一頁看這七天的（errorList）。
 */
import type { AppErrors } from "../../../../packages/shared/src/id-api.ts";
import { appsOf } from "../apps.ts";
import type { Ctx } from "../env.ts";
import { featuresOf } from "../features.ts";
import { batch, row, rows, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";

export const ERROR_KINDS: Record<string, string> = { crash: "程式當機", render: "畫面顯示錯誤", network: "網路連線錯誤", api: "伺服器回應錯誤", auth: "登入錯誤", other: "其他" };
export const ERROR_DAYS = 35;
/** 一款 App 一天最多幾種「種類＋頁面＋版本」：有人亂送也塞不滿資料庫。 */
const KINDS_A_DAY = 200;
export type ErrorReport = { kind: string; page: string; version: string; n: number };

const no = (message: string): never => fail(422, "invalid_field", message);
/** 頁面只留路徑；像編號的那一段換成 :id，才不會把課程、會員的編號記下來。 */
function pageOf(raw: string): string {
  const path = (raw.split(/[?#]/)[0] ?? "").trim();
  if (!path.startsWith("/")) return no("page 要以 / 開頭（只要路徑）。");
  const like = (s: string): boolean => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s) || /^\d{4,}$/.test(s) || (s.length >= 12 && /\d/.test(s) && /^[\w-]+$/.test(s));
  const out = path.split("/").map((s) => (like(s) ? ":id" : s)).join("/");
  return out.length <= 120 && /^\/[A-Za-z0-9_\-./:]*$/.test(out) ? out : no("page 只能是 120 字以內的路徑（英數、- _ . /）。");
}
export function readReports(raw: unknown): ErrorReport[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 20) return no("reports 要有 1 到 20 筆。");
  return raw.map((x: unknown) => {
    const v = x && typeof x === "object" ? (x as Record<string, unknown>) : no("每筆回報需為物件。");
    if (typeof v.kind !== "string" || !Object.hasOwn(ERROR_KINDS, v.kind)) return no(`kind 只能是 ${Object.keys(ERROR_KINDS).join("、")}。`);
    if (typeof v.page !== "string") return no("page 必填。");
    if (typeof v.app_version !== "string" || !/^\d{1,4}(\.\d{1,4}){0,3}$/.test(v.app_version)) return no("app_version 格式要像 1.2.3。");
    const n = v.count === undefined ? 1 : v.count;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 1000) return no("count 要是 1 到 1000 的整數。");
    return { kind: v.kind, page: pageOf(v.page), version: v.app_version, n };
  });
}
/** 台灣的今天。 */
export const errorDay = (c: Ctx, back = 0): string => new Date(c.now.getTime() + (8 - 24 * back) * 3_600_000).toISOString().slice(0, 10);

/** 記下來；今天這款 App 的種類已經滿了，只加到已經有的那幾種。回收了幾筆。 */
export async function keepReports(c: Ctx, app: string, list: ErrorReport[]): Promise<number> {
  const day = errorDay(c);
  const used = (await row<{ n: number }>(c.vault, "SELECT COUNT(*) AS n FROM error_counts WHERE app = ? AND day = ?", app, day))!.n;
  const one = (x: ErrorReport): Stmt =>
    used + list.length <= KINDS_A_DAY
      ? st("INSERT INTO error_counts (app, day, kind, page, version, n) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (app, day, kind, page, version) DO UPDATE SET n = n + excluded.n", app, day, x.kind, x.page, x.version, x.n)
      : st("UPDATE error_counts SET n = n + ? WHERE app = ? AND day = ? AND kind = ? AND page = ? AND version = ?", x.n, app, day, x.kind, x.page, x.version);
  return (await batch(c.vault, list.map(one))).filter((r) => (r.meta?.changes ?? 1) > 0).length;
}

/** 後台「每一款 App」：這七天回報了哪些錯，次數多的在前面。 */
export async function errorList(c: Ctx, app: string): Promise<AppErrors> {
  const got = await rows<{ kind: string; page: string; version: string; n: number; day: string }>(
    c.vault, "SELECT kind, page, version, SUM(n) AS n, MAX(day) AS day FROM error_counts WHERE app = ? AND day >= ? GROUP BY kind, page, version ORDER BY n DESC LIMIT 100", app, errorDay(c, 6),
  );
  return { total: got.reduce((n, x) => n + x.n, 0), list: got.map((x) => ({ ...x, label: ERROR_KINDS[x.kind] ?? "其他" })) };
}

/** 整理好以後放幾天：三天沒理它就收起來，下星期再說。 */
const SHOWN_DAYS = 3;
/**
 * 錯誤週報：每星期固定那一天，把前七天每一款 App 回報的錯誤整理成一行一款，放在後台「今天」。不寄信。
 * 沒有錯誤就沒有那一行；關掉的、不參加的 App 不算。k 帶著日期，所以同一個星期只會提醒一次。
 */
export async function errorWeek(c: Ctx): Promise<{ k: string; label: string }[]> {
  const { error_digest: f } = await featuresOf(c);
  if (!f.on) return [];
  const ago = (new Date(`${errorDay(c)}T00:00:00Z`).getUTCDay() - f.weekday + 7) % 7;
  if (ago >= SHOWN_DAYS) return [];
  const [got, apps] = await Promise.all([
    rows<{ app: string; kind: string; n: number }>(c.vault, "SELECT app, kind, SUM(n) AS n FROM error_counts WHERE day >= ? AND day < ? GROUP BY app, kind ORDER BY n DESC", errorDay(c, ago + 7), errorDay(c, ago)),
    appsOf(c),
  ]);
  return [...new Set(got.map((x) => x.app))].filter((id) => f.joined(id) && apps.has(id)).map((id) => {
    const mine = got.filter((x) => x.app === id);
    return { k: `${id}:${errorDay(c, ago)}`, label: `${apps.get(id)!.name} ${mine.reduce((n, x) => n + x.n, 0)} 次，最多的是「${ERROR_KINDS[mine[0]!.kind] ?? "其他"}」` };
  });
}
