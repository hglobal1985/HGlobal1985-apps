/**
 * 行動大學 API 路由：會員資料協助窗口（杜杜龍 2026-12-08；中央串接指令 2026-12-09.1，三、17、檢查清單第 56 項）。
 * 全部轉給中央（本人 Token、權限由中央判斷、任何非 200 當沒有權限）；名單、搜尋字與範圍不保存、不寫日誌。
 */
import type { AssistGroupsPage, AssistMember, AssistMembersAll, AssistHelper, AssistMe, AssistMemberDetail, AssistMembersPage, AssistScope, TeamLearning } from "../contract.ts";
import { TEAM_RECENT_DAYS, UPGRADING_MSG } from "../contract.ts";
import type { Couple, CouplePeopleItem, CouplePerson, CouplesPage, CoupleSaveResult, CoupleSuggestionSide, CoupleSuggestionsPage } from "../contract.ts";
import { ASSIST_GROUP_TYPES, assistCall, assistError, forgetUpdated, isAssistScopeType, lookupLegalNames, rankOptionList, toAssistMember, toAssistScopes, viewerBadgeLookup, badgeArtOf, type AssistResult } from "../central.ts";
import { fail, nameKey, readJson, requireMember, requireSuperAdmin } from "../api-core.ts";
import { parseExtraSharers } from "../core/course-fields.ts";
import { lookupPeople, personKey, type Person } from "../central.ts";
import { CENTRAL } from "../central-base.ts";
import type { Ctx, Handler } from "../api-core.ts";
import { enrichPeople } from "./orders.ts";
import { findMergePairs, isMergeType, mergePairKey, noteAliasChange, syncAliases } from "../core/name-merge.ts";
import type { NameMergePage } from "../contract.ts";
import { rewriteMemberValues, type RewriteResult } from "../core/name-rewrite.ts";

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
/**
 * 讀團隊名單用誰的身份：平常是本人；超級管理員「檢視身份」時，用超級管理員本人的 Token 帶 as_member_id 代看那位會員的團隊
 * （串接指令 2026-12-12.3，第 78 項；只有 team/me、team/members 可以，協助窗口名單不行）。名單只放記憶體、不保存、不寫日誌。
 */
function teamCaller(ctx: Ctx, path: string): { token: string; sub: string; as: string | null } {
  const s = requireMember(ctx);
  if (s.viewAs?.token && path.startsWith("team/")) return { token: s.viewAs.token, sub: s.viewAs.by, as: s.sub };
  const c = central(ctx);
  return { token: c.token, sub: c.sub, as: null };
}
/** 個別會員範圍（value＝會員 ID）的顯示名稱：用本名（讀不到就寫「指定會員」）。 */
async function labelScopes(ctx: Ctx, scopes: AssistScope[]): Promise<AssistScope[]> {
  const ids = [...new Set(scopes.filter((x) => x.type === "member").map((x) => x.value))];
  if (!ids.length) return scopes;
  const names = await lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, ids).catch(() => new Map<string, string>());
  return scopes.map((x) => (x.type === "member" ? { ...x, label: names.get(x.value) || "指定會員" } : x));
}
const clip = (v: string | null, n: number) => (v ?? "").trim().slice(0, n);

/** 把自己負責的會員讀出來（中央每頁 50 位，這裡一次最多讀 20 頁＝1000 位；next 有值＝還有，帶 cursor 接著讀）。「我負責的會員」與「團隊學習看板」共用。 */
async function readAssistMembers(ctx: Ctx, /** assist/members＝協助窗口負責的會員；team/members＝白金以上自己的團隊（串接指令 2026-12-12.1，欄位相同）。 */ path: "assist/members" | "team/members" = "assist/members"): Promise<{ s: { token: string; sub: string; as: string | null }; first: boolean; members: AssistMember[]; next: string | null }> {
  const s = teamCaller(ctx, path);
  const sp = ctx.url.searchParams;
  const qs = new URLSearchParams({ limit: "50", order: "newest" });
  if (s.as) qs.set("as_member_id", s.as);
  const q = clip(sp.get("q"), 31);
  if (q.length > 30) return fail(422, "invalid_query", "搜尋字最多 30 個字");
  if (q) qs.set("q", q);
  const st = sp.get("scope_type");
  const sv = clip(sp.get("scope_value"), 80);
  if (st && sv && isAssistScopeType(st)) {
    qs.set("scope_type", st);
    qs.set("scope_value", sv);
  }
  let cursor = clip(sp.get("cursor"), 300);
  const first = !cursor;
  const out: AssistMember[] = [];
  for (let page = 0; page < 20; page++) {
    if (cursor) qs.set("cursor", cursor);
    const r = await assistCall(s.token, `${path}?${qs}`);
    if (r.status !== 200 || !r.body) return deny(r, path === "team/members" ? "獎銜白金以上才能查看自己的團隊" : undefined);
    const rows = Array.isArray(r.body.members) ? (r.body.members as Record<string, unknown>[]) : [];
    for (const m of rows.map(toAssistMember)) if (m) out.push(m);
    const nextCursor = typeof r.body.next_cursor === "string" ? r.body.next_cursor : "";
    if (!nextCursor || nextCursor === cursor) {
      cursor = "";
      break;
    }
    cursor = nextCursor;
  }
  return { s, first, members: out, next: cursor || null };
}

export const assistRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/assist\/me$/,
    async (ctx): Promise<AssistMe> => {
      // 入口判斷：先問中央自己是不是窗口；非中央會員或任何非 200 都當不是。
      const s = requireMember(ctx);
      const none: AssistMe = { isHelper: false, all: false, scopes: [] };
      // 檢視身份：只代看團隊（team/me 帶 as_member_id），協助窗口身份不代看。
      if (s.viewAs?.token) {
        const t = await assistCall(s.viewAs.token, `team/me?as_member_id=${encodeURIComponent(s.sub)}`).catch(() => null);
        return t && t.status === 200 && t.body?.is_leader === true ? { ...none, isLeader: true, teamCount: typeof t.body.member_count === "number" ? t.body.member_count : 0 } : none;
      }
      if (s.kind !== "central") return none;
      // 白金以上自動看到自己的團隊（串接指令 2026-12-12.1，三、24）：資格全由中央判斷（team/me），這裡不自己比獎銜；非 200 當作沒有。
      const [r, t] = await Promise.all([assistCall(s.token, "assist/me"), assistCall(s.token, "team/me").catch(() => null)]);
      const team = t && t.status === 200 && t.body?.is_leader === true ? { isLeader: true, teamCount: typeof t.body.member_count === "number" ? t.body.member_count : 0 } : {};
      if (r.status !== 200 || !r.body) return { ...none, ...team };
      return { isHelper: r.body.is_helper === true, all: r.body.all === true, scopes: await labelScopes(ctx, toAssistScopes(r.body.scopes)), ...team };
    },
  ],
  [
    "GET",
    /^\/assist\/members\/all$/,
    async (ctx): Promise<AssistMembersAll> => {
      // 表格版（杜杜龍 2026-12-07）：把負責的會員全部讀完，畫面才能依任一欄排序、篩選。只轉給畫面，不保存。
      // 不設上限（杜杜龍 2026-12-07：會員至少 1000 位以上）：中央每頁最多 50 位，這裡每次讀 20 頁（1000 位）就先回傳，next 有值時畫面帶 cursor 接著讀。
      const r = await readAssistMembers(ctx);
      return { members: r.members, next: r.next, rankOptions: r.first ? await rankOptionList(r.s.token).catch(() => []) : [] };
    },
  ],
  [
    "GET",
    /^\/assist\/team-learning$/,
    async (ctx): Promise<TeamLearning> => {
      // 團隊學習看板（杜杜龍 2026-12-12）：自己負責的會員（名單與權限全由中央判斷，和「我負責的會員」同一份）各自的學習狀況。
      // 學習紀錄是行動大學自己的資料；名單只在這次請求的記憶體裡對照，不保存、不寫日誌。
      // src=team＝白金以上自己的團隊（中央 team/members，只能看）；沒給＝協助窗口負責的會員。兩種都有的人，畫面分別讀再合併（同一位只列一次）。
      const r = await readAssistMembers(ctx, ctx.url.searchParams.get("src") === "team" ? "team/members" : "assist/members");
      // 獎章圖（杜杜龍 2026-12-12 組織圖）：用「看的人」自己選的獎章版本對照（和其他顯示別人獎章的地方同一套）；讀不到就不給圖。
      const badgeOf = await viewerBadgeLookup(r.s.token, r.s.sub).catch(() => null);
      const since = new Date(Date.now() - TEAM_RECENT_DAYS * 86400_000).toISOString();
      const stat = new Map<string, { lessons: number; courses: number; recent: number; last: string | null }>();
      const ids = r.members.map((m) => m.memberId);
      const chunks: string[][] = [];
      for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90));
      await Promise.all(
        chunks.map(async (ch) => {
          const { results } = await ctx.db
            .prepare(`SELECT member_sub AS sub, COUNT(*) AS lessons, COUNT(DISTINCT course_id) AS courses, SUM(completed_at >= ?) AS recent, MAX(completed_at) AS last FROM lesson_progress WHERE member_sub IN (${ch.map(() => "?").join(",")}) GROUP BY member_sub`)
            .bind(since, ...ch)
            .all<{ sub: string; lessons: number; courses: number; recent: number | null; last: string | null }>();
          for (const x of results) stat.set(x.sub, { lessons: x.lessons, courses: x.courses, recent: x.recent ?? 0, last: x.last });
        }),
      );
      const badge = (m: AssistMember) => {
        const b = badgeOf ? badgeOf(m.rank, m.rankLabel) : null;
        return { rankBadge: b?.url ?? null, rankBadgeArt: badgeArtOf(b) };
      };
      return {
        members: r.members.map((m) => {
          const st = stat.get(m.memberId);
          return { memberId: m.memberId, name: m.legalName || m.name, nick: m.name, avatarUrl: m.avatarUrl, system: m.system, uplineDiamond: m.uplineDiamond, afterMeetingGroup: m.afterMeetingGroup, joinDate: m.joinDate, jobTitle: m.jobTitle, rankLabel: m.rankLabel, ...badge(m), roles: m.roles, center: m.center, uplinePlatinum: m.uplinePlatinum, lessons: st?.lessons ?? 0, courses: st?.courses ?? 0, recent: st?.recent ?? 0, last: st?.last ?? null };
        }),
        next: r.next,
        recentDays: TEAM_RECENT_DAYS,
      };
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
      for (const k of ["rank", "education_system", "education_center", "upline_platinum", "upline_diamond", "after_meeting_group", "app_referral", "app_referral_detail"]) {
        if (!(k in body)) continue;
        const v = body[k];
        if (v !== null && typeof v !== "string") return fail(422, "invalid_field", "欄位格式不正確");
        if (typeof v === "string" && [...v.trim()].length > 50) return fail(422, "invalid_field", "內容最多 50 個字");
        out[k] = v === null || !(v as string).trim() ? null : (v as string).trim();
      }
      // 安麗新朋友（布林，串接指令 2026-12-14.1）；app_referral 是選項代碼。
      if ("amway_newcomer" in body) {
        if (typeof body.amway_newcomer !== "boolean") return fail(422, "invalid_field", "欄位格式不正確");
        out.amway_newcomer = body.amway_newcomer;
      }
      if (typeof out.app_referral === "string" && !/^[a-z_]{1,30}$/.test(out.app_referral)) return fail(422, "invalid_field", "「如何得知此 App？」的選項不正確");
      if ("job_title" in body) {
        const v = body.job_title;
        const list = v === null ? [] : typeof v === "string" ? [v] : Array.isArray(v) ? v : null;
        if (!list || list.length > 20 || list.some((x) => typeof x !== "string" || x.length > 100)) return fail(422, "invalid_field", "職稱格式不正確");
        const clean = [...new Set((list as string[]).map((x) => x.trim()).filter(Boolean))];
        if (choppedTitles(clean)) return fail(422, "invalid_field", "職稱看起來被拆成一個字一個（例如「劉、愛、梅」），請重新輸入");
        out.job_title = clean.length ? clean : null;
      }
      if ("join_date" in body) {
        const v = body.join_date;
        if (v === null || v === "") out.join_date = null;
        else if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v > new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)) return fail(422, "invalid_field", "加入日期的年、月、日要選齊，而且不能是未來的日期");
        else out.join_date = v;
      }
      // 本名（legal_name，串接指令 2026-12-09.4 起中央開放代改）：和其他欄位一起送；只轉送、不保存、不寫日誌。
      if ("legal_name" in body) {
        const v = body.legal_name;
        if (v !== null && typeof v !== "string") return fail(422, "invalid_field", "姓名格式不正確");
        if (typeof v === "string" && [...v.trim()].length > 50) return fail(422, "invalid_field", "姓名最多 50 個字");
        out.legal_name = v === null || !(v as string).trim() ? null : (v as string).trim();
      }
      if (!Object.keys(out).length) return fail(422, "nothing_to_save", "沒有要修改的欄位");
      const r = await assistCall(s.token, `members/${encodeURIComponent(memberId!)}/profile`, { method: "PUT", body: JSON.stringify(out) });
      if (r.status !== 200) return deny(r, "你沒有權限修改這位會員（窗口只能改自己負責範圍內的會員，也不能改自己）");
      return { ok: true, changed: Array.isArray(r.body?.changed) ? r.body.changed : [], updatedMembers: forgetUpdated(r.body?.updated_members) };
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
      // 超級管理員：把不同寫法併成一組（merge）或拆開（split）。
      // 合併時另外把會員資料欄位直接改成保留的寫法（杜杜龍 2026-12-15：資料庫要乾淨；core/name-rewrite.ts）。拆開不改。
      const s = central(ctx);
      const b = await readJson<{ type?: unknown; action?: unknown; from?: unknown; to?: unknown }>(ctx.req);
      if (typeof b.type !== "string" || !(ASSIST_GROUP_TYPES as readonly string[]).includes(b.type)) return fail(422, "invalid_type", "群組種類不正確");
      if (b.action !== "merge" && b.action !== "split") return fail(422, "invalid_action", "動作不正確");
      if (!Array.isArray(b.from) || b.from.length > 50 || b.from.some((x) => typeof x !== "string" || !x.trim() || x.length > 50)) return fail(422, "invalid_field", "寫法清單格式不正確");
      if (b.to !== undefined && (typeof b.to !== "string" || b.to.length > 50)) return fail(422, "invalid_field", "群組名稱格式不正確");
      const body = { type: b.type, action: b.action, from: (b.from as string[]).map((x) => x.trim()), ...(typeof b.to === "string" && b.to.trim() ? { to: b.to.trim() } : {}) };
      const r = await assistCall(s.token, "assist/groups/alias", { method: "PUT", body: JSON.stringify(body) });
      if (r.status !== 200) return deny(r, "只有超級管理員可以管理協助窗口");
      // 審核人員規則的寫法對照跟著更新（杜杜龍 2026-12-13 選 C）
      await noteAliasChange(ctx.db, body.type, body.action as "merge" | "split", body.from, "to" in body ? body.to : undefined).catch(() => undefined);
      let rewrite: RewriteResult | null = null;
      if (body.action === "merge" && "to" in body && body.to) rewrite = await rewriteMemberValues(s.token, s.sub, body.type, body.from, body.to).catch((e: Error) => ({ changed: 0, failed: -1, failedNames: [e.message] }));
      return { ok: true, changed: typeof r.body?.changed === "number" ? r.body.changed : 0, rewritten: rewrite?.changed ?? 0, rewriteFailed: rewrite?.failed ?? 0, rewriteFailedNames: rewrite?.failedNames ?? [] };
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
  // ---------- 夫妻管理（杜杜龍 2026-12-11；串接指令 2026-12-11.2，三、21）：只限超級管理員，用他的會員 Token 轉給中央 ----------
  [
    "GET",
    /^\/assist\/couples$/,
    async (ctx): Promise<CouplesPage> => {
      const s = central(ctx);
      const sp = ctx.url.searchParams;
      const qs = new URLSearchParams({ limit: "50" });
      const q = clip(sp.get("q"), 50);
      if (q) qs.set("q", q);
      const cursor = clip(sp.get("cursor"), 300);
      if (cursor) qs.set("cursor", cursor);
      const [r, ranks] = await Promise.all([assistCall(s.token, `assist/couples?${qs}`), rankOptionList(s.token).catch(() => [])]);
      if (r.status !== 200 || !r.body) return coupleDeny(r);
      const rows = Array.isArray(r.body.items) ? (r.body.items as Record<string, unknown>[]) : [];
      return { items: rows.map(toCouple).filter((x): x is Couple => !!x), next: typeof r.body.next_cursor === "string" && r.body.next_cursor ? r.body.next_cursor : null, rankOptions: ranks.filter((o) => o.value !== "none") };
    },
  ],
  [
    "GET",
    /^\/assist\/couples\/people$/,
    async (ctx): Promise<{ items: CouplePeopleItem[] }> => {
      // 夫妻名字關聯詞（串接指令 2026-12-11.4）：超級管理員本人的 Token 轉給中央；不保存、不寫日誌。
      const s = central(ctx);
      const q = clip(ctx.url.searchParams.get("q"), 30);
      const r = await assistCall(s.token, `assist/couples/people${q ? `?q=${encodeURIComponent(q)}` : ""}`);
      if (r.status === 429) return fail(429, "rate_limited", "查得太快了，請稍等幾秒再打字");
      if (r.status !== 200 || !r.body) return coupleDeny(r);
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      const coupleText = (v: unknown): string | null => {
        if (!v) return null;
        if (typeof v === "string") return v;
        const o = v as { display?: unknown; partner?: unknown; partner_name?: unknown; name?: unknown };
        return str(o.display) || str(o.partner_name) || str(o.partner) || str(o.name) || "另一位";
      };
      let raw = Array.isArray(r.body.items) ? (r.body.items as Record<string, unknown>[]) : [];
      // 同音字／錯字（杜杜龍 2026-12-15 方案 A，不用 AI）：符合的少於 5 個時，用打的每一個字（最多 3 個）再問，挑讀音全同或 3 字以上只錯 1 字的人。
      const chars = [...new Set(q.normalize("NFKC").match(/[\u3400-\u9fff]/g) ?? [])].slice(0, 3);
      const { nameRelated, nameTypoMatch } = await import("../phonetic-search.ts");
      // 全站人名關聯規則（杜杜龍 2026-12-15）：只留名字裡有打的字、或同音字／錯字的人（會員中心回來的寬鬆結果不列）。
      if (q) raw = raw.filter((o) => typeof o.name === "string" && nameRelated(q, o.name));
      if (raw.length < 5 && chars.length >= 2) {
        const more = await Promise.all(chars.map((c) => assistCall(s.token, `assist/couples/people?q=${encodeURIComponent(c)}`).then((x) => (x.status === 200 && Array.isArray(x.body?.items) ? (x.body.items as Record<string, unknown>[]) : []), () => [])));
        const key = (o: Record<string, unknown>) => `${o.member_id ?? ""}|${o.person_id ?? ""}|${o.name ?? ""}`;
        const have = new Set(raw.map(key));
        for (const o of more.flat()) if (typeof o.name === "string" && nameTypoMatch(q, o.name) && !have.has(key(o))) (have.add(key(o)), raw = [...raw, o]);
      }
      const items = raw
        .map((o): CouplePeopleItem => {
          const a = str(o.avatar_url);
          return {
            name: str(o.name).slice(0, 50),
            memberId: str(o.member_id) || null,
            personId: o.kind === "member" && str(o.member_id) ? null : str(o.person_id) || null,
            kind: o.kind === "member" && str(o.member_id) ? "member" : "guest",
            source: str(o.source),
            sourceLabel: str(o.source_label),
            rankLabel: str(o.rank_label),
            center: str(o.center),
            avatarUrl: a.startsWith("/") ? `${CENTRAL}${a}` : /^https:\/\//.test(a) ? a : null,
            note: str(o.note).slice(0, 30),
            couple: coupleText(o.couple),
          };
        })
        .filter((x) => x.name);
      return { items };
    },
  ],
  [
    "POST",
    /^\/assist\/couples$/,
    async (ctx) => {
      const s = central(ctx);
      const b = await readJson<{ a?: unknown; b?: unknown; first?: unknown; rankMode?: unknown; award?: unknown }>(ctx.req);
      const person = (x: unknown, who: string) => {
        const o = (x ?? {}) as { name?: unknown; memberId?: unknown; personId?: unknown; short?: unknown; rank?: unknown };
        const name = typeof o.name === "string" ? o.name.trim() : "";
        const memberId = typeof o.memberId === "string" && o.memberId.trim() ? o.memberId.trim() : undefined;
        // 選到人名簿上的人（2026-12-11.7）：帶 person_id；不和 member_id 一起送。
        const personId = !memberId && typeof o.personId === "string" && /^[\w.-]{1,80}$/.test(o.personId) ? o.personId : undefined;
        if (!name && !memberId) return fail(422, "invalid_field", `請填寫${who}的名字`);
        if ([...name].length > 50) return fail(422, "invalid_field", `${who}的名字最多 50 個字`);
        const short = typeof o.short === "string" ? o.short.trim() : "";
        if ([...short].length > 50) return fail(422, "invalid_field", `${who}的顯示名稱最多 50 個字`);
        // 各自維持獎銜時才帶 rank（獎銜代碼；null＝沒有）；共用時一律不送（中央會回 shared_mode）。
        const rank = b.rankMode === "separate" && (o.rank === null || (typeof o.rank === "string" && /^[\w.-]{1,40}$/.test(o.rank))) ? { rank: o.rank } : {};
        return { ...(name ? { name } : {}), ...(memberId ? { member_id: memberId } : {}), ...(personId ? { person_id: personId } : {}), ...(short ? { short } : {}), ...rank };
      };
      // 2026-12-11.5 起兩人各自的顯示名稱（a.short／b.short），不再送整對的簡稱；2026-12-11.6 新增時一定要選共用或各自維持獎銜。
      if (b.rankMode !== "shared" && b.rankMode !== "separate") return fail(422, "rank_mode_required", "請先選「共用獎銜」或「各自維持獎銜」");
      const body = { a: person(b.a, "第一位"), b: person(b.b, "第二位"), first: b.first === "b" ? "b" : "a", rank_mode: b.rankMode, ...(b.rankMode === "shared" ? awardOf(b.award) : {}) };
      const r = await assistCall(s.token, "assist/couples", { method: "POST", body: JSON.stringify(body) });
      const mm = awardMismatch(r);
      if (mm) return mm;
      if (r.status !== 200 && r.status !== 201) return coupleDeny(r);
      forgetUpdated(r.body?.updated_members);
      return { ok: true, couple: toCouple(r.body ?? {}) } satisfies CoupleSaveResult;
    },
  ],
  [
    "PATCH",
    /^\/assist\/couples\/([^/]+)$/,
    async (ctx, m) => {
      const s = central(ctx);
      const b = await readJson<{ first?: unknown; aName?: unknown; bName?: unknown; aShort?: unknown; bShort?: unknown; aRank?: unknown; bRank?: unknown; aMemberId?: unknown; bMemberId?: unknown; aPersonId?: unknown; bPersonId?: unknown; rankMode?: unknown; award?: unknown }>(ctx.req);
      const out: Record<string, unknown> = {};
      if (b.first === "a" || b.first === "b") out.first = b.first;
      // 舊的整對「簡稱」不再使用（2026-12-11.5）：儲存時一律送 null，改用兩人各自的顯示名稱。
      out.short_name = null;
      if (b.rankMode === "shared" || b.rankMode === "separate") out.rank_mode = b.rankMode;
      for (const [k, v] of [["a", b.aName], ["b", b.bName]] as const)
        if (typeof v === "string") {
          if (!v.trim() || [...v.trim()].length > 50) return fail(422, "invalid_field", "名字不可空白，最多 50 個字");
          out[k] = { name: v.trim() };
        }
      // 兩人各自的顯示名稱（null 或空白＝改回名字）與各自維持時的獎銜（只送改過的；null＝沒有獎銜）。
      for (const [k, v] of [["a", b.aShort], ["b", b.bShort]] as const)
        if (v === null || typeof v === "string") {
          const sv = typeof v === "string" ? v.trim() : "";
          if ([...sv].length > 50) return fail(422, "invalid_field", "顯示名稱最多 50 個字");
          out[k] = { ...((out[k] as object) ?? {}), short: sv || null };
        }
      for (const [k, v] of [["a", b.aRank], ["b", b.bRank]] as const)
        if (v === null || (typeof v === "string" && /^[\w.-]{1,40}$/.test(v))) out[k] = { ...((out[k] as object) ?? {}), rank: v };
      // 配偶之後才註冊（2026-12-11.3）：把會員連結到還沒有帳號的那一方；名字沒給就用會員的顯示名稱。
      for (const [k, v] of [["a", b.aMemberId], ["b", b.bMemberId]] as const)
        if (typeof v === "string" && /^[\w.-]{1,80}$/.test(v)) out[k] = { ...((out[k] as object) ?? {}), member_id: v };
      // 還沒註冊的那一位連到人名簿上的人（2026-12-11.7）：帶 person_id（同一位已經帶 member_id 就不送）。
      for (const [k, v] of [["a", b.aPersonId], ["b", b.bPersonId]] as const)
        if (typeof v === "string" && /^[\w.-]{1,80}$/.test(v) && !(out[k] as { member_id?: unknown } | undefined)?.member_id) out[k] = { ...((out[k] as object) ?? {}), person_id: v };
      if (!Object.keys(out).length) return fail(422, "nothing_to_save", "沒有要修改的內容");
      Object.assign(out, awardOf(b.award));
      const r = await assistCall(s.token, `assist/couples/${coupleIdOf(m)}`, { method: "PATCH", body: JSON.stringify(out) });
      const mm = awardMismatch(r);
      if (mm) return mm;
      if (r.status !== 200) return coupleDeny(r);
      forgetUpdated(r.body?.updated_members);
      return { ok: true, couple: toCouple(r.body ?? {}) } satisfies CoupleSaveResult;
    },
  ],
  [
    "DELETE",
    /^\/assist\/couples\/([^/]+)$/,
    async (ctx, m) => {
      const s = central(ctx);
      const r = await assistCall(s.token, `assist/couples/${coupleIdOf(m)}`, { method: "DELETE" });
      if (r.status !== 200 && r.status !== 204) return coupleDeny(r);
      return { ok: true, unbound: r.body?.unbound === true };
    },
  ],
  // ---------- 夫妻自動配對建議（杜杜龍 2026-12-13）：只掃 /Award（系列「安麗表揚大會」）的上台者名單，相鄰 1+2、3+4 列入可能配對，一對一審核 ----------
  [
    "GET",
    /^\/assist\/name-suggestions$/,
    async (ctx): Promise<NameMergePage> => {
      // 可能是同一個人（杜杜龍 2026-12-13 選 C）：讀會員中心這個種類的全部群組（含已合併的寫法），找出只差一個字／空白／全形半形的兩組。
      // 讀到的群組順便整份更新寫法對照（審核人員規則用）。只有超級管理員。
      const s = central(ctx);
      requireSuperAdmin(ctx);
      const type = ctx.url.searchParams.get("type") ?? "";
      if (!isMergeType(type)) return fail(400, "invalid_type", "群組種類不正確");
      const groups: { name: string; aliases: string[]; memberCount: number }[] = [];
      let cursor = "";
      for (let i = 0; i < 20; i++) {
        const qs = new URLSearchParams({ type, limit: "50" });
        if (cursor) qs.set("cursor", cursor);
        const r = await assistCall(s.token, `assist/groups?${qs}`);
        if (r.status !== 200 || !r.body) return deny(r, "只有超級管理員可以使用");
        for (const g of Array.isArray(r.body.groups) ? (r.body.groups as Record<string, unknown>[]) : []) {
          if (typeof g.name === "string" && g.name) groups.push({ name: g.name, aliases: Array.isArray(g.aliases) ? g.aliases.filter((x): x is string => typeof x === "string") : [], memberCount: typeof g.member_count === "number" ? g.member_count : 0 });
        }
        cursor = typeof r.body.next_cursor === "string" ? r.body.next_cursor : "";
        if (!cursor) break;
      }
      await syncAliases(ctx.db, type, groups).catch(() => undefined);
      const rej = (await ctx.db.prepare("SELECT pair_key, a_name, b_name, created_at FROM name_merge_rejects WHERE type = ? ORDER BY created_at DESC").bind(type).all<{ pair_key: string; a_name: string; b_name: string; created_at: string }>()).results;
      return { items: findMergePairs(type, groups, new Set(rej.map((r) => r.pair_key))), rejected: rej.map((r) => ({ key: r.pair_key, a: r.a_name, b: r.b_name, at: r.created_at })) };
    },
  ],
  [
    "POST",
    /^\/assist\/name-suggestions\/reject$/,
    async (ctx) => {
      // 「不是同一人」：記下這兩個寫法，之後不再建議。
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ type?: unknown; a?: unknown; b?: unknown }>(ctx.req);
      if (!isMergeType(b.type)) return fail(422, "invalid_type", "群組種類不正確");
      const a = String(b.a ?? "").trim().slice(0, 50);
      const bb = String(b.b ?? "").trim().slice(0, 50);
      if (!a || !bb) return fail(400, "invalid_input", "兩個寫法都要有");
      await ctx.db.prepare("INSERT OR REPLACE INTO name_merge_rejects (pair_key, type, a_name, b_name, created_by) VALUES (?, ?, ?, ?, ?)").bind(mergePairKey(b.type, a, bb), b.type, a, bb, s.sub).run();
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/assist\/name-suggestions\/reject$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const key = clip(ctx.url.searchParams.get("key"), 200);
      if (!key) return fail(400, "invalid_input", "缺少要恢復的建議");
      await ctx.db.prepare("DELETE FROM name_merge_rejects WHERE pair_key = ?").bind(key).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/assist\/couple-suggestions$/,
    async (ctx): Promise<CoupleSuggestionsPage> => {
      const s = central(ctx);
      requireSuperAdmin(ctx);
      return coupleSuggestions(ctx, s.token);
    },
  ],
  [
    "POST",
    /^\/assist\/couple-suggestions\/reject$/,
    async (ctx) => {
      // 「不是夫妻」：記下這一對，之後跳過前一位、往後繼續配對。
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ a?: unknown; b?: unknown }>(ctx.req);
      const a = String(b.a ?? "").trim().slice(0, 40);
      const bb = String(b.b ?? "").trim().slice(0, 40);
      if (!a || !bb || nameKey(a) === nameKey(bb)) fail(400, "invalid_input", "兩位的名字都要有");
      await ctx.db.prepare("INSERT OR REPLACE INTO couple_rejects (pair_key, a_name, b_name, created_by) VALUES (?, ?, ?, ?)").bind(pairKeyOf(a, bb), a, bb, s.sub).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/assist\/couple-suggestions\/single$/,
    async (ctx) => {
      // 「單身」（杜杜龍 2026-12-13）：這個人以後不再列入配對建議。只存在行動大學、只有超級管理員看得到，不寫入中央。
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ name?: unknown }>(ctx.req);
      const n = String(b.name ?? "").trim().slice(0, 40);
      if (!n) fail(400, "invalid_input", "缺少名字");
      await ctx.db.prepare("INSERT OR REPLACE INTO couple_singles (name_key, name, created_by) VALUES (?, ?, ?)").bind(nameKey(n), n, s.sub).run();
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/assist\/couple-suggestions\/single$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const key = clip(ctx.url.searchParams.get("key"), 100);
      if (!key) fail(400, "invalid_input", "缺少要恢復的人");
      await ctx.db.prepare("DELETE FROM couple_singles WHERE name_key = ?").bind(key).run();
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/assist\/couple-suggestions\/reject$/,
    async (ctx) => {
      // 恢復被排除的配對（「看已排除的配對」）。
      requireSuperAdmin(ctx);
      const key = clip(ctx.url.searchParams.get("key"), 100);
      if (!key) fail(400, "invalid_input", "缺少要恢復的配對");
      await ctx.db.prepare("DELETE FROM couple_rejects WHERE pair_key = ?").bind(key).run();
      return { ok: true };
    },
  ],
];

/**
 * 職稱被拆成單字的防呆（杜杜龍 2026-12-13：「劉愛梅」的職稱變成「劉、愛、梅」）：兩個以上、而且每一個都只有一個字＝輸入框出錯，不寫進會員中心。
 */
export const choppedTitles = (list: string[]) => list.length >= 2 && list.every((t) => [...t.trim()].length === 1);

/** 一對名字的鍵：兩人名字鍵排序後用「|」相連（A+B 與 B+A 同一對）。 */
export const pairKeyOf = (a: string, b: string) => [nameKey(a), nameKey(b)].sort().join("|");

/**
 * 相鄰配對規則（杜杜龍 2026-12-13）：上台者名單（第 1 位＋其他上台者）依序看第 i、i+1 位：
 * 任一位已經在夫妻名單裡、或這一對被按過「不是夫妻」→ 第 i 位當單身跳過，從 i+1 繼續；否則列入可能配對，跳到 i+2。
 */
export function adjacentPairs(names: string[], inCouple: (n: string) => boolean, rejected: (a: string, b: string) => boolean): [string, string][] {
  const seen = new Set<string>();
  const list = names.map((n) => n.trim()).filter((n) => n && !seen.has(nameKey(n)) && (seen.add(nameKey(n)), true));
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < list.length; ) {
    const a = list[i]!;
    const b = list[i + 1]!;
    if (inCouple(a) || inCouple(b) || rejected(a, b)) i++;
    else {
      out.push([a, b]);
      i += 2;
    }
  }
  return out;
}

async function coupleSuggestions(ctx: Ctx, token: string): Promise<CoupleSuggestionsPage> {
  // /Award 短網址指到哪個系列（讀不到就用預設的「安麗表揚大會」）。
  const link = await ctx.db.prepare("SELECT value FROM short_links WHERE slug = 'Award' AND kind = 'series'").first<{ value: string }>().catch(() => null);
  const series = link?.value || "安麗表揚大會";
  const [lessons, rejects, links, singleRows] = await Promise.all([
    ctx.db
      .prepare("SELECT l.id, l.title, l.sharer, l.extra_sharers, c.id AS course_id, c.title AS course_title FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.series = ? AND (l.sharer <> '' OR l.extra_sharers <> '[]') ORDER BY c.series_order, c.id, l.position")
      .bind(series)
      .all<{ id: string; title: string; sharer: string; extra_sharers: string; course_id: string; course_title: string }>(),
    ctx.db.prepare("SELECT pair_key, a_name, b_name, created_at FROM couple_rejects ORDER BY created_at DESC").all<{ pair_key: string; a_name: string; b_name: string; created_at: string }>(),
    ctx.db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>(),
    ctx.db.prepare("SELECT name_key, name, created_at FROM couple_singles ORDER BY created_at DESC").all<{ name_key: string; name: string; created_at: string }>(),
  ]);
  const single = new Set(singleRows.results.map((r) => r.name_key));
  // 已經在夫妻名單裡的人（中央；一頁 50 對，最多讀 20 頁）。
  const coupled = new Set<string>();
  let cursor = "";
  for (let p = 0; p < 20; p++) {
    const r = await assistCall(token, `assist/couples?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    if (r.status !== 200 || !r.body) return coupleDeny(r);
    for (const row of Array.isArray(r.body.items) ? (r.body.items as Record<string, unknown>[]) : []) {
      const c = toCouple(row);
      if (c) for (const x of [c.a.name, c.a.short, c.b.name, c.b.short]) if (x) coupled.add(nameKey(x));
    }
    cursor = typeof r.body.next_cursor === "string" ? r.body.next_cursor : "";
    if (!cursor) break;
  }
  const rejected = new Set(rejects.results.map((r) => r.pair_key));
  const found = new Map<string, { a: string; b: string; lessons: number; courseId: string; courseTitle: string; lessonTitle: string }>();
  for (const l of lessons.results) {
    const names = [l.sharer, ...parseExtraSharers(l.extra_sharers).map((x) => x.name)];
    // 單身的人和已經是夫妻的人一樣：跳過他，往後繼續配對。
    for (const [a, b] of adjacentPairs(names, (n) => coupled.has(nameKey(n)) || single.has(nameKey(n)), (x, y) => rejected.has(pairKeyOf(x, y)))) {
      const k = pairKeyOf(a, b);
      const e = found.get(k);
      if (e) e.lessons++;
      else found.set(k, { a, b, lessons: 1, courseId: l.course_id, courseTitle: l.course_title, lessonTitle: l.title });
    }
  }
  // 誰已經綁定會員（帶 member_id）、誰在人名簿（帶 person_id），確認時直接帶進編輯面板。
  const memberOf = new Map(links.results.map((r) => [r.name_key, r.member_sub]));
  const items = [...found.entries()];
  const unbound = [...new Set(items.flatMap(([, x]) => [x.a, x.b]).filter((n) => !memberOf.has(nameKey(n))))];
  const people = unbound.length ? await lookupPeople(ctx.env.CENTRAL_SERVICE_SECRET, unbound.slice(0, 200)).catch(() => new Map<string, Person>()) : new Map<string, Person>();
  const side = (n: string): CoupleSuggestionSide => ({ name: n, memberId: memberOf.get(nameKey(n)) ?? null, personId: memberOf.has(nameKey(n)) ? null : people.get(personKey(n))?.personId ?? null });
  return {
    series,
    items: items.map(([key, x]) => ({ key, a: side(x.a), b: side(x.b), lessons: x.lessons, courseId: x.courseId, courseTitle: x.courseTitle, lessonTitle: x.lessonTitle })),
    // 已排除的配對只列「落單的人」（杜杜龍 2026-12-13）：其中一位後來已經確認綁定成別對夫妻，就不顯示他的名字；兩位都已經是夫妻的那一筆整筆不列。
    rejected: rejects.results
      .map((r) => ({ key: r.pair_key, a: r.a_name, b: r.b_name, at: r.created_at, singles: [r.a_name, r.b_name].filter((n) => !coupled.has(nameKey(n)) && !single.has(nameKey(n))) }))
      .filter((r) => r.singles.length),
    // 標成單身的人（只有超級管理員看得到）。
    singleList: singleRows.results.map((r) => ({ key: r.name_key, name: r.name, at: r.created_at })),
  };
}

/** 中央夫妻資料 → 前端格式（缺必要欄位回 null）。 */
function toCouple(x: Record<string, unknown>): Couple | null {
  const t = (v: unknown) => (typeof v === "string" && v ? v : null);
  const p = (v: unknown): CouplePerson => {
    const o = (v ?? {}) as { name?: unknown; member_id?: unknown; person_id?: unknown; short?: unknown; rank?: unknown; rank_label?: unknown };
    return { name: typeof o.name === "string" ? o.name : "", memberId: t(o.member_id), personId: t(o.member_id) ? null : t(o.person_id), short: t(o.short), rank: t(o.rank), rankLabel: t(o.rank_label) ?? t(o.rank) };
  };
  if (typeof x.couple_id !== "string" || typeof x.display !== "string") return null;
  return { id: x.couple_id, a: p(x.a), b: p(x.b), first: x.first === "b" ? "b" : "a", shortName: typeof x.short_name === "string" && x.short_name ? x.short_name : null, display: x.display, source: x.source === "member_number" ? "member_number" : "manual", updatedAt: typeof x.updated_at === "string" ? x.updated_at : null, rank: t(x.rank), rankLabel: t(x.rank_label) ?? t(x.rank), rankMode: x.rank_mode === "separate" ? "separate" : "shared", label: t(x.label) ?? x.display };
}
/** 兩人獎銜不同（409 award_mismatch，串接指令 2026-12-11.3）：轉成畫面要的格式，讓超級管理員選一個再帶 award 重送。 */
function awardMismatch(r: AssistResult): CoupleSaveResult | null {
  if (r.status !== 409 || assistError(r).code !== "award_mismatch") return null;
  const d = ((r.body?.error ?? {}) as { details?: { members?: unknown; couple_rank?: unknown; couple_rank_label?: unknown } }).details ?? {};
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  const members = (Array.isArray(d.members) ? d.members : []).map((m) => { const o = (m ?? {}) as Record<string, unknown>; return { memberId: s(o.member_id) ?? "", rank: s(o.rank), rankLabel: s(o.rank_label) ?? s(o.rank) ?? "（沒有獎銜）" }; });
  return { ok: false, awardMismatch: { members, coupleRank: s(d.couple_rank), coupleRankLabel: s(d.couple_rank_label) ?? s(d.couple_rank) } };
}
const awardOf = (v: unknown) => (typeof v === "string" && /^[\w.-]{1,40}$/.test(v) ? { award: v } : {});
/**
 * 網址裡的夫妻編號（杜杜龍 2026-12-11 回報「修改夫妻」出現「找不到這一對夫妻」）：總路由表傳進來的 m 只有括號裡抓到的部分（m[0]＝編號），
 * 以前誤用 m[1]（＝undefined），送給中央的網址變成 .../couples/undefined，修改與解除都會 404。網址上的編號先解碼再重新編碼，避免重複編碼。
 */
export function coupleIdOf(m: string[] | undefined): string {
  const raw = m?.[0] ?? "";
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {
    /* 編碼不完整就照原樣 */
  }
  if (!id || id === "undefined") return fail(404, "not_found", "找不到這一對夫妻（可能已經被解除）");
  return encodeURIComponent(id);
}
/** 夫妻管理的錯誤：中央的代碼換成杜杜龍看得懂的中文。 */
function coupleDeny(r: AssistResult): never {
  const e = assistError(r);
  const d = ((r.body?.error ?? {}) as { details?: { who?: unknown; field_key?: unknown } }).details ?? {};
  const who = d.who === "b" ? "第二位" : d.who === "a" ? "第一位" : "這個人";
  if (r.status === 409 && e.code === "already_in_couple") return fail(409, "already_in_couple", `${who}已經在另一對夫妻裡，請先到那一對解除`);
  if (r.status === 409 && e.code === "duplicate_display") return fail(409, "duplicate_display", "顯示文字和另一對夫妻相同，請改簡稱或名字");
  if (r.status === 422) {
    if (e.reason === "display_too_long") return fail(422, "display_too_long", "兩人的顯示名稱合起來超過 50 個字，請把其中一位的「顯示名稱」改短");
    if (e.code === "already_linked" || e.reason === "already_linked") return fail(422, "already_linked", "這一方已經連結會員");
    if (d.field_key === "award") return fail(422, "invalid_field", "選的獎銜不在會員中心的清單內，請重新選擇");
    if (e.code === "shared_mode" || e.reason === "shared_mode") return fail(422, "shared_mode", "夫妻共用獎銜時，請用「共同獎銜」設定，不能各自設定");
    if (d.field_key === "a.short" || d.field_key === "b.short") return fail(422, "invalid_field", `${d.field_key === "a.short" ? "第一位" : "第二位"}的顯示名稱不正確（最多 50 個字）`);
    if (d.field_key === "a.rank" || d.field_key === "b.rank") return fail(422, "invalid_field", `${d.field_key === "a.rank" ? "第一位" : "第二位"}的獎銜不在會員中心的清單內`);
    if (e.reason === "same_person") return fail(422, "same_person", "兩位是同一個人，請重新選擇");
    const fk = typeof d.field_key === "string" ? d.field_key : "";
    return fail(422, "invalid_field", fk.startsWith("a.") ? "第一位的名字不正確（不可空白，最多 50 個字）" : fk.startsWith("b.") ? "第二位的名字不正確（不可空白，最多 50 個字）" : e.message || "會員中心不接受這些內容");
  }
  if (r.status === 404) return fail(404, "not_found", "找不到這一對夫妻（可能已經被解除）");
  return deny(r, "只有超級管理員可以管理夫妻名單");
}
