/**
 * 行動大學 API 路由：會員資料協助窗口（杜杜龍 2026-12-08；中央串接指令 2026-12-09.1，三、17、檢查清單第 56 項）。
 * 全部轉給中央（本人 Token、權限由中央判斷、任何非 200 當沒有權限）；名單、搜尋字與範圍不保存、不寫日誌。
 */
import type { AssistGroupsPage, AssistMembersAll, AssistHelper, AssistMe, AssistMemberDetail, AssistMembersPage, AssistScope } from "../contract.ts";
import { UPGRADING_MSG } from "../contract.ts";
import { ASSIST_GROUP_TYPES, assistCall, assistError, isAssistScopeType, lookupLegalNames, rankOptionList, toAssistMember, toAssistScopes, type AssistResult } from "../central.ts";
import { fail, readJson, requireMember } from "../api-core.ts";
import type { Ctx, Handler } from "../api-core.ts";
import { enrichPeople } from "./orders.ts";

/** 中央的非 200 回應 → 行動大學的錯誤（訊息用中文）。 */
function deny(r: AssistResult, forbidden = "你沒有權限使用協助窗口功能"): never {
  const e = assistError(r);
  if (r.status === 403 && e.code === "field_not_allowed") return fail(503, "central_field_not_allowed", "會員中心尚未開放「顯示名稱」給行動大學：請杜杜龍到會員中心後台「平台設定」勾選 display_name");
  if (r.status === 401 || r.status === 403) return fail(403, "forbidden", e.message || forbidden);
  if (r.status === 404) return fail(404, "not_found", e.message || "找不到這位會員（或已停用）");
  if (r.status === 422) {
    const m = e.reason === "not_in_vocabulary" ? "中心不在會員中心的清單內" : e.reason === "not_an_option" ? "獎銜不在會員中心的階梯內" : e.message || "會員中心不接受這些內容";
    return fail(422, "invalid_field", m);
  }
  if (r.status === 429) return fail(429, "rate_limited", "操作太頻繁，請稍後再試");
  return fail(503, "central_unavailable", UPGRADING_MSG);
}
function central(ctx: Ctx) {
  const s = requireMember(ctx);
  if (s.kind !== "central") return fail(403, "forbidden", "只有中央會員可以使用");
  return s;
}
/** 個別會員範圍（value＝會員 ID）的顯示名稱：用本名（讀不到就寫「指定會員」）。 */
async function labelScopes(ctx: Ctx, scopes: AssistScope[]): Promise<AssistScope[]> {
  const ids = [...new Set(scopes.filter((x) => x.type === "member").map((x) => x.value))];
  if (!ids.length) return scopes;
  const names = await lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, ids).catch(() => new Map<string, string>());
  return scopes.map((x) => (x.type === "member" ? { ...x, label: names.get(x.value) || "指定會員" } : x));
}
const clip = (v: string | null, n: number) => (v ?? "").trim().slice(0, n);

export const assistRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/assist\/me$/,
    async (ctx): Promise<AssistMe> => {
      // 入口判斷：先問中央自己是不是窗口；非中央會員或任何非 200 都當不是。
      const s = requireMember(ctx);
      const none: AssistMe = { isHelper: false, all: false, scopes: [] };
      if (s.kind !== "central") return none;
      const r = await assistCall(s.token, "assist/me");
      if (r.status !== 200 || !r.body) return none;
      return { isHelper: r.body.is_helper === true, all: r.body.all === true, scopes: await labelScopes(ctx, toAssistScopes(r.body.scopes)) };
    },
  ],
  [
    "GET",
    /^\/assist\/members\/all$/,
    async (ctx): Promise<AssistMembersAll> => {
      // 表格版（杜杜龍 2026-12-07）：一次把負責的會員全部讀完（每頁 50、最多 20 頁），畫面才能依任一欄排序、篩選。只轉給畫面，不保存。
      const s = central(ctx);
      const sp = ctx.url.searchParams;
      const qs = new URLSearchParams({ limit: "50", order: "newest" });
      const q = clip(sp.get("q"), 31);
      if (q.length > 30) return fail(422, "invalid_query", "搜尋字最多 30 個字");
      if (q) qs.set("q", q);
      const st = sp.get("scope_type");
      const sv = clip(sp.get("scope_value"), 80);
      if (st && sv && isAssistScopeType(st)) {
        qs.set("scope_type", st);
        qs.set("scope_value", sv);
      }
      const ranksP = rankOptionList(s.token).catch(() => []);
      const out: AssistMembersAll["members"] = [];
      let cursor = "";
      for (let page = 0; page < 20; page++) {
        if (cursor) qs.set("cursor", cursor);
        const r = await assistCall(s.token, `assist/members?${qs}`);
        if (r.status !== 200 || !r.body) return deny(r);
        const rows = Array.isArray(r.body.members) ? (r.body.members as Record<string, unknown>[]) : [];
        for (const m of rows.map(toAssistMember)) if (m) out.push(m);
        cursor = typeof r.body.next_cursor === "string" ? r.body.next_cursor : "";
        if (!cursor) break;
      }
      return { members: out, truncated: !!cursor, rankOptions: await ranksP };
    },
  ],
  [
    "GET",
    /^\/assist\/members$/,
    async (ctx): Promise<AssistMembersPage> => {
      const s = central(ctx);
      const sp = ctx.url.searchParams;
      const qs = new URLSearchParams({ limit: "30", order: sp.get("order") === "oldest" ? "oldest" : "newest" });
      const q = clip(sp.get("q"), 31);
      if (q.length > 30) return fail(422, "invalid_query", "搜尋字最多 30 個字");
      if (q) qs.set("q", q);
      const cursor = clip(sp.get("cursor"), 300);
      if (cursor) qs.set("cursor", cursor);
      const st = sp.get("scope_type");
      const sv = clip(sp.get("scope_value"), 80);
      if (st && sv && isAssistScopeType(st)) {
        qs.set("scope_type", st);
        qs.set("scope_value", sv);
      }
      const r = await assistCall(s.token, `assist/members?${qs}`);
      if (r.status !== 200 || !r.body) return deny(r);
      const rows = Array.isArray(r.body.members) ? (r.body.members as Record<string, unknown>[]) : [];
      return { members: rows.map(toAssistMember).filter((m): m is NonNullable<typeof m> => !!m), next: typeof r.body.next_cursor === "string" && r.body.next_cursor ? r.body.next_cursor : null };
    },
  ],
  [
    "GET",
    /^\/assist\/member\/([\w.-]{1,80})$/,
    async (ctx, [memberId]): Promise<AssistMemberDetail> => {
      const s = central(ctx);
      const [r, ranks] = await Promise.all([assistCall(s.token, `members/${encodeURIComponent(memberId!)}/profile`), rankOptionList(s.token).catch(() => [])]);
      if (r.status !== 200 || !r.body) return deny(r, "你沒有權限查看這位會員");
      const m = toAssistMember(r.body);
      if (!m) return fail(404, "not_found", "找不到這位會員");
      return { ...m, rankOptions: ranks };
    },
  ],
  [
    "PUT",
    /^\/assist\/member\/([\w.-]{1,80})$/,
    async (ctx, [memberId]) => {
      // 代改八個欄位（只送有改的）；窗口不能改自己、範圍外的會員由中央擋下（403）。改完直接生效、中央會通知會員。
      const s = central(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const out: Record<string, unknown> = {};
      for (const k of ["rank", "education_system", "education_center", "upline_platinum", "upline_diamond", "after_meeting_group"]) {
        if (!(k in body)) continue;
        const v = body[k];
        if (v !== null && typeof v !== "string") return fail(422, "invalid_field", "欄位格式不正確");
        if (typeof v === "string" && [...v.trim()].length > 50) return fail(422, "invalid_field", "內容最多 50 個字");
        out[k] = v === null || !(v as string).trim() ? null : (v as string).trim();
      }
      if ("job_title" in body) {
        const v = body.job_title;
        const list = v === null ? [] : typeof v === "string" ? [v] : Array.isArray(v) ? v : null;
        if (!list || list.length > 20 || list.some((x) => typeof x !== "string" || x.length > 100)) return fail(422, "invalid_field", "職稱格式不正確");
        const clean = [...new Set((list as string[]).map((x) => x.trim()).filter(Boolean))];
        out.job_title = clean.length ? clean : null;
      }
      if ("join_date" in body) {
        const v = body.join_date;
        if (v === null || v === "") out.join_date = null;
        else if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v > new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)) return fail(422, "invalid_field", "加入日期的年、月、日要選齊，而且不能是未來的日期");
        else out.join_date = v;
      }
      // 本名（legal_name，杜杜龍 2026-12-07 要能代改）：另外單獨送一次，中央還沒開放時不影響其他欄位的儲存。本名只轉送、不保存、不寫日誌。
      let legal: string | null | undefined;
      if ("legal_name" in body) {
        const v = body.legal_name;
        if (v !== null && typeof v !== "string") return fail(422, "invalid_field", "姓名格式不正確");
        if (typeof v === "string" && [...v.trim()].length > 50) return fail(422, "invalid_field", "姓名最多 50 個字");
        legal = v === null || !(v as string).trim() ? null : (v as string).trim();
      }
      if (!Object.keys(out).length && legal === undefined) return fail(422, "nothing_to_save", "沒有要修改的欄位");
      const url = `members/${encodeURIComponent(memberId!)}/profile`;
      const changed: string[] = [];
      if (Object.keys(out).length) {
        const r = await assistCall(s.token, url, { method: "PUT", body: JSON.stringify(out) });
        if (r.status !== 200) return deny(r, "你沒有權限修改這位會員（窗口只能改自己負責範圍內的會員，也不能改自己）");
        if (Array.isArray(r.body?.changed)) changed.push(...(r.body.changed as string[]));
      }
      if (legal !== undefined) {
        const r = await assistCall(s.token, url, { method: "PUT", body: JSON.stringify({ legal_name: legal }) });
        if (r.status === 422) return fail(422, "legal_name_not_open", changed.length || Object.keys(out).length ? "其他欄位已儲存；姓名要等中央會員系統開放代改後才能修改" : "姓名要等中央會員系統開放代改後才能修改");
        if (r.status !== 200) return deny(r, "你沒有權限修改這位會員的姓名");
        if (Array.isArray(r.body?.changed)) changed.push(...(r.body.changed as string[]));
      }
      return { ok: true, changed };
    },
  ],
  [
    "GET",
    /^\/assist\/groups$/,
    async (ctx): Promise<AssistGroupsPage> => {
      // 超級管理員：群組與人數（依人數排序）。
      const s = central(ctx);
      const sp = ctx.url.searchParams;
      const type = sp.get("type") ?? "";
      if (!(ASSIST_GROUP_TYPES as readonly string[]).includes(type)) return fail(400, "invalid_type", "群組種類不正確");
      const qs = new URLSearchParams({ type, limit: "50" });
      const q = clip(sp.get("q"), 31);
      if (q.length > 30) return fail(422, "invalid_query", "搜尋字最多 30 個字");
      if (q) qs.set("q", q);
      const cursor = clip(sp.get("cursor"), 300);
      if (cursor) qs.set("cursor", cursor);
      const r = await assistCall(s.token, `assist/groups?${qs}`);
      if (r.status !== 200 || !r.body) return deny(r, "只有超級管理員可以管理協助窗口");
      const rows = Array.isArray(r.body.groups) ? (r.body.groups as Record<string, unknown>[]) : [];
      return {
        groups: rows.filter((g) => typeof g.name === "string" && g.name).map((g) => ({ name: g.name as string, aliases: Array.isArray(g.aliases) ? g.aliases.filter((x): x is string => typeof x === "string") : [], memberCount: typeof g.member_count === "number" ? g.member_count : 0 })),
        next: typeof r.body.next_cursor === "string" && r.body.next_cursor ? r.body.next_cursor : null,
      };
    },
  ],
  [
    "PUT",
    /^\/assist\/groups\/alias$/,
    async (ctx) => {
      // 超級管理員：把不同寫法併成一組（merge）或拆開（split）；不會改會員自己填的內容。
      const s = central(ctx);
      const b = await readJson<{ type?: unknown; action?: unknown; from?: unknown; to?: unknown }>(ctx.req);
      if (typeof b.type !== "string" || !(ASSIST_GROUP_TYPES as readonly string[]).includes(b.type)) return fail(422, "invalid_type", "群組種類不正確");
      if (b.action !== "merge" && b.action !== "split") return fail(422, "invalid_action", "動作不正確");
      if (!Array.isArray(b.from) || b.from.length > 50 || b.from.some((x) => typeof x !== "string" || !x.trim() || x.length > 50)) return fail(422, "invalid_field", "寫法清單格式不正確");
      if (b.to !== undefined && (typeof b.to !== "string" || b.to.length > 50)) return fail(422, "invalid_field", "群組名稱格式不正確");
      const body = { type: b.type, action: b.action, from: (b.from as string[]).map((x) => x.trim()), ...(typeof b.to === "string" && b.to.trim() ? { to: b.to.trim() } : {}) };
      const r = await assistCall(s.token, "assist/groups/alias", { method: "PUT", body: JSON.stringify(body) });
      if (r.status !== 200) return deny(r, "只有超級管理員可以管理協助窗口");
      return { ok: true, changed: typeof r.body?.changed === "number" ? r.body.changed : 0 };
    },
  ],
  [
    "GET",
    /^\/assist\/helpers$/,
    async (ctx): Promise<{ helpers: AssistHelper[] }> => {
      // 超級管理員：所有被指定的窗口與範圍（中心審核員自動帶的自己中心不在這裡）。
      const s = central(ctx);
      const r = await assistCall(s.token, "assist/helpers");
      if (r.status !== 200 || !r.body) return deny(r, "只有超級管理員可以管理協助窗口");
      const rows = Array.isArray(r.body.helpers) ? (r.body.helpers as Record<string, unknown>[]) : [];
      const base = rows.filter((h) => typeof h.member_id === "string" && h.member_id).map((h) => ({ memberId: h.member_id as string, name: typeof h.display_name === "string" ? h.display_name : "", scopes: toAssistScopes(h.scopes), avatarUrl: null as string | null, center: "" }));
      const people = await enrichPeople(ctx, base);
      const labeled = await labelScopes(ctx, people.flatMap((p) => p.scopes));
      let i = 0;
      return { helpers: people.map((p) => ({ ...p, scopes: p.scopes.map(() => labeled[i++]!) })) };
    },
  ],
  [
    "PUT",
    /^\/assist\/helpers\/([\w.-]{1,80})$/,
    async (ctx, [memberId]) => {
      // 超級管理員：整份取代這位窗口的範圍（空陣列＝移除指定）。
      const s = central(ctx);
      const b = await readJson<{ scopes?: unknown }>(ctx.req);
      if (!Array.isArray(b.scopes) || b.scopes.length > 100) return fail(422, "invalid_scopes", "範圍清單格式不正確");
      const scopes: { type: string; value: string }[] = [];
      for (const x of b.scopes as { type?: unknown; value?: unknown }[]) {
        if (!isAssistScopeType(x?.type) || typeof x.value !== "string" || !x.value.trim() || x.value.length > 80) return fail(422, "invalid_scopes", "範圍清單格式不正確");
        if (!scopes.some((y) => y.type === x.type && y.value === x.value!.toString().trim())) scopes.push({ type: x.type, value: x.value.trim() });
      }
      const r = await assistCall(s.token, `assist/helpers/${encodeURIComponent(memberId!)}`, { method: "PUT", body: JSON.stringify({ scopes }) });
      if (r.status !== 200) return deny(r, "只有超級管理員可以指定協助窗口");
      return { ok: true, scopes: await labelScopes(ctx, toAssistScopes(r.body?.scopes)) };
    },
  ],
];
