/**
 * 功能權限模組的伺服器端（杜杜龍 2026-12-10；資料格式與頁面總表在 contract/perm.ts）。
 * - 規則存在 ui_settings 的 `perm_rules` 一列（一份 JSON，不用新資料表）；同一個伺服器執行個體 10 秒內共用，存檔時立刻清掉。
 * - `permGate`：每個請求在進處理函式之前先過這一關——關閉的擋下、只能看的擋下寫入、開放的記在 `ctx.permGrant`
 *   （`requireSuperAdmin`／`requireAdmin`／`canViewStats`／`rightsOf` 等看到它就放行，只限這個請求、只限登記在那一頁底下的網址）。
 * - 沒有任何設定＝完全不檢查（行為和以前一模一樣）；超級管理員一律不受影響；沒登記的網址永遠不會被放行（fail closed）。
 */
import { emptyPermRules, filterConfigBody, hasPermRules, matchPermApi, normalizePermRules, permBaseOf, permForMember, permIdsOf, permPageOf, resolvePermLevel, type MemberPerm, type PermLevel, type PermPage, type PermPatch, type PermRules } from "../contract.ts";
import type { D1Database } from "../d1.ts";
import { loadConfig } from "../ui-config.ts";
import { type Ctx, type Session, fail } from "./base.ts";
import { rightsOf } from "./course-admin.ts";

const KEY = "perm_rules";
let memo: { at: number; v: PermRules; db: D1Database } | null = null;

/** 讀權限規則（只存讀完的結果，不存讀取中的 Promise；理由同 ui-config.ts 的 loadConfig）。回傳的是共用物件，呼叫端不可以改它。 */
export async function loadPermRules(db: D1Database): Promise<PermRules> {
  if (memo && memo.db === db && Date.now() - memo.at < 10_000) return memo.v;
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>();
  let v: PermRules;
  try {
    v = row ? normalizePermRules(JSON.parse(row.value), (await loadConfig(db)).statsRoles) : emptyPermRules();
  } catch {
    v = emptyPermRules();
  }
  memo = { at: Date.now(), v, db };
  return v;
}

export async function savePermRules(db: D1Database, rules: PermRules): Promise<void> {
  memo = null;
  await db
    .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(KEY, JSON.stringify(rules))
    .run();
}
/** 測試用：清掉記憶體裡的規則。 */
export const forgetPermRules = () => void (memo = null);

/** 規則裡有沒有用到這些身分（沒用到就不必為了它多查資料庫）。 */
function mentions(rules: PermRules, keys: string[]): boolean {
  for (const row of Object.values(rules.pages)) if (keys.some((k) => k in row)) return true;
  for (const h of Object.values(rules.hide)) if (keys.some((k) => h.who.includes(k))) return true;
  return false;
}

/** 這位登入者的身分代碼（同一個請求只算一次）。本站的窗口職責、小編要查資料庫，規則沒用到就不查。 */
const idsMemo = new WeakMap<Ctx, Promise<string[]>>();
export function permIdentities(ctx: Ctx, s: Session, rules: PermRules, known?: { duties: string[]; editor: boolean }): Promise<string[]> {
  const hit = idsMemo.get(ctx);
  if (hit) return hit;
  const p = (async () => {
    if (known) return permIdsOf(s, known.duties, known.editor);
    const [duties, editor] = await Promise.all([
      mentions(rules, ["reviewer", "register", "collect"]) ? ctx.db.prepare("SELECT DISTINCT duty FROM review_group_members WHERE member_sub = ?").bind(s.sub).all<{ duty: string }>().then((r) => r.results.map((x) => x.duty)) : [],
      mentions(rules, ["editor"]) ? rightsOf(ctx).then((r) => !!r.editor) : false,
    ]);
    return permIdsOf(s, duties, editor);
  })();
  idsMemo.set(ctx, p);
  return p;
}

/** 這個人在這一頁的等級（undefined＝照內建規則）。超級管理員一律 undefined。 */
export async function permLevelFor(ctx: Ctx, s: Session, page: PermPage): Promise<PermLevel | undefined> {
  if (s.roles.includes("super_admin")) return undefined;
  const rules = await loadPermRules(ctx.db);
  if (!hasPermRules(rules) || !rules.pages[page.route]) return undefined;
  const base = permBaseOf(page, page.statsBase ? (await loadConfig(ctx.db)).statsRoles : []);
  return resolvePermLevel(rules, page, await permIdentities(ctx, s, rules), s.sub, base);
}

/**
 * 請求進處理函式之前的權限關卡（api.ts 呼叫）。
 * 專用網址：關閉 → 403；只能看 → 寫入 403；開放型頁面的「只能看／可以用」→ 記下放行。
 * 共用網址：只會放行（開放型頁面有「只能看」以上的權限；只能看就只放行讀取），不會擋。
 */
export async function permGate(ctx: Ctx, method: string, path: string): Promise<void> {
  const s = ctx.session;
  if (!s || s.roles.includes("super_admin")) return;
  const hit = matchPermApi(method, path);
  if (!hit) return;
  const rules = await loadPermRules(ctx.db);
  if (!hasPermRules(rules)) return;
  const write = method !== "GET";
  let grant: { route: string; level: "view" | "edit" } | undefined;
  let closed = false;
  let viewOnly = false;
  for (const page of hit.own) {
    const lv = await permLevelFor(ctx, s, page);
    if (!lv) continue;
    if (lv === "none") closed = true;
    else if (lv === "view" && write) viewOnly = true;
    else if (page.kind === "open") grant = { route: page.route, level: lv };
  }
  // 同一個網址登記在兩頁底下時（正常不會），只要有一頁放行就放行。
  if (!grant) {
    if (closed) fail(403, "perm_closed", "這個功能沒有開放給你的身分使用");
    if (viewOnly) fail(403, "perm_view_only", "你只有查看這一頁的權限，不能修改");
    for (const page of hit.shared) {
      if (page.kind !== "open") continue;
      const lv = await permLevelFor(ctx, s, page);
      if (lv === "edit" || (lv === "view" && !write)) grant = { route: page.route, level: lv };
    }
  }
  if (grant) ctx.permGrant = grant;
}

/** 放進 GET /me 的權限結果（超級管理員、或沒有任何設定＝undefined）。 */
export async function memberPermOf(ctx: Ctx, s: Session, known: { duties: string[]; editor: boolean }): Promise<MemberPerm | undefined> {
  if (s.roles.includes("super_admin")) return undefined;
  const rules = await loadPermRules(ctx.db);
  if (!hasPermRules(rules)) return undefined;
  const cfg = await loadConfig(ctx.db);
  return permForMember(rules, await permIdentities(ctx, s, rules, known), s.sub, cfg.statsRoles);
}

/**
 * 存畫面設定（PUT /admin/ui-config）的權限：超級管理員原樣通過；其他人只留下「他可以用的頁面」負責的欄位，一個都不剩就 403。
 */
export async function permConfigBody(ctx: Ctx, s: Session, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (s.roles.includes("super_admin")) return body;
  const levels = new Map<string, PermLevel | undefined>();
  const owners = new Set<PermPage>();
  filterConfigBody(body, (p) => (owners.add(p), true));
  for (const p of owners) levels.set(p.route, p.kind === "open" ? await permLevelFor(ctx, s, p) : undefined);
  const out = filterConfigBody(body, (p) => levels.get(p.route) === "edit");
  return out ?? fail(403, "forbidden", "只有超級管理員可以使用");
}

/** 套用一筆修改（一次改一個點），回傳整理過的新規則。 */
export function applyPermPatch(cur: PermRules, patch: PermPatch, statsRoles: readonly string[]): PermRules {
  if ("reset" in patch) return emptyPermRules();
  const next: PermRules = { v: 1, pages: structuredClone(cur.pages), hide: structuredClone(cur.hide), members: { ...cur.members, ...(patch.names ?? {}) } };
  if ("page" in patch) {
    const page = permPageOf(patch.page);
    if (!page || page.route !== patch.page) fail(400, "invalid_page", "找不到這個功能頁");
    if (page!.kind === "locked") fail(400, "page_locked", page!.why ?? "這一頁不開放分配權限");
    const row = { ...(next.pages[patch.page] ?? {}) };
    for (const [who, lv] of Object.entries(patch.set ?? {})) {
      if (lv === null) delete row[who];
      else row[who] = lv;
    }
    next.pages[patch.page] = row;
  } else {
    if (typeof patch.hide !== "string" || !Array.isArray(patch.who)) fail(400, "invalid_input", "資料格式不正確");
    if (patch.who.length) next.hide[patch.hide] = { label: String(patch.label ?? ""), who: patch.who };
    else delete next.hide[patch.hide];
  }
  return normalizePermRules(next, statsRoles);
}
