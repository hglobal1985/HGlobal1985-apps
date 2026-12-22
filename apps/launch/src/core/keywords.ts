/** 行動大學 API 共用核心：關鍵字、審核群組、課程留言板、路由輔助（杜杜龍 2026-11-27 從 api-core.ts 依功能拆出；api-core.ts 會全部轉出，舊的 import 不用改）。 */
import { currentRankCode } from "../rank-codes.ts";
import { UNCATEGORIZED, type CourseComment, type Duty, type ReviewGroup, type GroupPayInfo, type CourseDetail } from "../contract.ts";
import { ListError, quotaOf } from "../my-lists.ts";
import { memberNumberOf, centerKey } from "../central.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { AI_EXTRA_JOBS, AI_JOBS, AI_MODELS, CLAUDE_MODEL, keyStatuses, loadSelection, loadStoredSelection, usageSummary } from "../ai-models.ts";
import { loadConfig } from "../ui-config.ts";
import { type Ctx, type Session, audit, fail, iso, readJson, requireMember } from "./base.ts";
export { splitBrandIds } from "./base.ts";
import { SUMMARY_TITLE, courseDetail, courseRightsFor, ensureCourseUrl, hostCenterOf, notifyEnrolled, notifyNewCourse, pubUrl, rightsOf } from "./course-admin.ts";
import { type MediaType, forceSeriesHost, youtubeId } from "./series.ts";
import { randomId } from "./media.ts";
import { syncAutoShorts } from "./short-rules.ts";
import { CAT_SEP, assertCentralRank, checkGuidanceGroup, checkPublicFree, courseFields, dayOrNull, deriveIsPublic, joinCats, noteJobTitle, parseExtraSharers, splitCats, text } from "./course-fields.ts";
import { nameKey as sharerKey } from "./sharers.ts";
import { type AuthorInfo, authorInfo, canModerateCourse, isGuestSub, parseMentions, sharerNamesOf, viewerSub } from "./comments.ts";

// ---------- 關鍵字（分類、系列、場地）：超級管理員集中管理 ----------
export const KEYWORD_COLUMN = { category: "category", series: "series", location: "location" } as const;
export type KeywordKind = keyof typeof KEYWORD_COLUMN;
export const keywordKind = (v: unknown): KeywordKind => (v === "category" || v === "series" || v === "location" ? v : fail(400, "invalid_kind", "關鍵字類型不正確"));
export const keywordText = (v: unknown): string => {
  const t = typeof v === "string" ? v.trim().slice(0, 60) : "";
  return t || fail(400, "invalid_keyword", "請輸入關鍵字");
};

/** 課程編輯頁「已有的…」選項：課程已經用過的值＋超級管理員預先建立的（centerKey 不為 null 時，已用過的只算自己中心的課程）。 */
export async function keywordChoices(ctx: Ctx, kind: KeywordKind, centerKey: string | null): Promise<string[]> {
  const col = KEYWORD_COLUMN[kind];
  const used = await ctx.db
    .prepare(`SELECT DISTINCT ${col} AS v FROM courses WHERE ${col} <> ''${centerKey !== null ? " AND host_center_key = ?" : ""}`)
    .bind(...(centerKey !== null ? [centerKey] : []))
    .all<{ v: string }>();
  const preset = await ctx.db.prepare("SELECT value AS v FROM keywords WHERE kind = ?").bind(kind).all<{ v: string }>();
  const usedValues = kind === "category" ? used.results.flatMap((r) => splitCats(r.v)) : used.results.map((r) => r.v);
  return [...new Set([...usedValues, ...preset.results.map((r) => r.v)])].sort((a, b) => a.localeCompare(b, "zh-Hant"));
}

/** 把每門課的分類清單用 fn 改寫（改名、刪除用），只產生真的有變動的更新。 */
export async function rewriteCategories(ctx: Ctx, fn: (list: string[]) => string): Promise<D1PreparedStatement[]> {
  const { results } = await ctx.db.prepare("SELECT id, category FROM courses WHERE category <> ''").all<{ id: string; category: string }>();
  return results.flatMap((r) => {
    const next = fn(splitCats(r.category));
    return next === r.category ? [] : [ctx.db.prepare("UPDATE courses SET category = ? WHERE id = ?").bind(next, r.id)];
  });
}

export type ShortLinkItem = { kind: "category" | "series" | "center"; value: string; slug: string | null };
/** 短網址設定清單：所有分類與系列（含還沒設定縮寫的），各帶目前的縮寫。 */
export async function aiModelsView(ctx: Ctx) {
  // selection＝杜杜龍選的 Cloudflare 模型；effective＝現在實際在用的（Claude 模式時能用 Claude 的工作是 Sonnet）
  const { loadCoverAi } = await import("./cover-pick.ts");
  const { loadMediaTr } = await import("./media-tr.ts");
  const [tr, selection, effective, usage, cover, cfg] = await Promise.all([loadMediaTr(ctx.db), loadStoredSelection(ctx.db), loadSelection(ctx.db), usageSummary(ctx.db), loadCoverAi(ctx.db), loadConfig(ctx.db)]);
  const claude = usage.mode === "claude";
  const name = (id: string) => AI_MODELS.find((m) => m.id === id)?.name ?? id;
  // 每一項現在實際的狀況：model＝用哪個模型、on＝有沒有在做、note＝沒在做的原因
  const now: Record<string, { engine: "Claude" | "Cloudflare"; model: string; on: boolean; note: string }> = {
    polish: { engine: "Claude", model: name(CLAUDE_MODEL), on: claude && cfg.app.transcribePolish, note: !cfg.app.transcribePolish ? "目前已關閉" : claude ? "" : "目前是 Cloudflare 模式，暫停" },
    tr_review: { engine: "Claude", model: name(CLAUDE_MODEL), on: claude && tr.review, note: !claude ? "目前是 Cloudflare 模式，暫停" : tr.review ? "" : "自動校稿還沒打開，可以在逐字稿批次一支一支按" },
    cover_pick: { engine: claude ? "Claude" : "Cloudflare", model: name(claude ? CLAUDE_MODEL : cover.model), on: cover.enabled, note: cover.enabled ? "" : "目前已關閉" },
    cover_person: { engine: "Cloudflare", model: "DETR ResNet-50", on: cover.enabled && cover.personDetect, note: cover.enabled && cover.personDetect ? "" : "目前已關閉" },
  };
  const pub = <T extends { files: string[] }>({ files: _files, ...j }: T) => j;
  return { jobs: AI_JOBS.map(pub), extra: AI_EXTRA_JOBS.map((j) => ({ ...pub(j), ...now[j.key]! })), models: AI_MODELS, selection, effective, usage, keys: keyStatuses(ctx.env) };
}

/** 縮寫 → 它指向的分類／系列／中心；現在的縮寫優先，找不到再看「改名前的舊縮寫」（舊網址永遠有效）。 */
export async function slugTarget(db: D1Database, slug: string, kind?: string): Promise<{ kind: string; value: string } | null> {
  const cond = kind ? " AND kind = ?" : "";
  const bind = kind ? [slug, kind] : [slug];
  return (
    (await db.prepare(`SELECT kind, value FROM short_links WHERE slug = ? COLLATE NOCASE${cond}`).bind(...bind).first<{ kind: string; value: string }>()) ??
    (await db.prepare(`SELECT kind, value FROM short_link_aliases WHERE slug = ? COLLATE NOCASE${cond}`).bind(...bind).first<{ kind: string; value: string }>())
  );
}

export async function listShortLinks(ctx: Ctx): Promise<ShortLinkItem[]> {
  const [kw, links] = await Promise.all([listKeywords(ctx), ctx.db.prepare("SELECT slug, kind, value FROM short_links").all<{ slug: string; kind: string; value: string }>()]);
  const slugOf = new Map(links.results.map((r) => [`${r.kind}:${r.value}`, r.slug]));
  const out: ShortLinkItem[] = [];
  for (const kind of ["category", "series"] as const) for (const k of kw[kind]) out.push({ kind, value: k.value, slug: slugOf.get(`${kind}:${k.value}`) ?? null });
  // 中心：課程的主辦中心（名稱在寫入時已確認是會員中心清單內的）＋已上傳 EDM 或已設定短網址的中心。
  const hosts = await ctx.db.prepare("SELECT DISTINCT host_unit AS v FROM courses WHERE host_center_key IS NOT NULL").all<{ v: string }>();
  const arts = await ctx.db.prepare("SELECT center_label AS v FROM center_art").all<{ v: string }>();
  const centers = new Set([...hosts.results.map((r) => hostCenterOf(r.v)), ...arts.results.map((r) => r.v), ...links.results.filter((r) => r.kind === "center").map((r) => r.value)].filter(Boolean));
  for (const v of [...centers].sort((a, b) => a.localeCompare(b, "zh-Hant"))) out.push({ kind: "center", value: v, slug: slugOf.get(`center:${v}`) ?? null });
  return out;
}

export type KeywordItem = { value: string; count: number; preset: boolean; edmUrl?: string | null };
export async function listKeywords(ctx: Ctx): Promise<Record<KeywordKind, KeywordItem[]>> {
  const out = {} as Record<KeywordKind, KeywordItem[]>;
  for (const kind of Object.keys(KEYWORD_COLUMN) as KeywordKind[]) {
    const col = KEYWORD_COLUMN[kind];
    const [used, preset] = await Promise.all([
      ctx.db.prepare(`SELECT ${col} AS v, COUNT(*) AS n FROM courses WHERE ${col} <> '' GROUP BY ${col}`).all<{ v: string; n: number }>(),
      ctx.db.prepare("SELECT value AS v FROM keywords WHERE kind = ?").bind(kind).all<{ v: string }>(),
    ]);
    const map = new Map<string, KeywordItem>();
    for (const r of used.results) {
      for (const v of kind === "category" ? splitCats(r.v) : [r.v]) map.set(v, { value: v, count: (map.get(v)?.count ?? 0) + r.n, preset: false });
    }
    for (const r of preset.results) map.set(r.v, { value: r.v, count: map.get(r.v)?.count ?? 0, preset: true });
    if (kind === "series") {
      const art = await ctx.db.prepare("SELECT series, edm_key, art_version FROM series_art").all<{ series: string; edm_key: string; art_version: number }>();
      for (const a of art.results) {
        const it = map.get(a.series) ?? { value: a.series, count: 0, preset: true };
        map.set(a.series, { ...it, edmUrl: pubUrl(a.edm_key, a.art_version) });
      }
    }
    out[kind] = [...map.values()].sort((a, b) => a.value.localeCompare(b.value, "zh-Hant"));
  }
  return out;
}

/** 複製這門課，建立下一梯：基本資料、章節架構照搬；活動日期、早鳥與限時免費、EDM／封面、附件、音檔不帶（避免共用同一份檔案）。新課程是草稿。 */
export async function duplicateCourse(ctx: Ctx, id: string, admin: Session) {
  const row = await ctx.db.prepare("SELECT * FROM courses WHERE id = ?").bind(id).first<Record<string, unknown>>();
  if (!row) return fail(404, "not_found", "找不到這門課程");
  const { results: lessons } = await ctx.db
    .prepare("SELECT title, sharer, sharer_rank, sharer_title, position, duration_minutes, media_type, media_ref, start_seconds, end_seconds, kind, is_full, is_short, short_manual FROM lessons WHERE course_id = ? ORDER BY position")
    .bind(id)
    .all<{ title: string; sharer: string; sharer_rank: string; sharer_title: string; position: number; duration_minutes: number; media_type: MediaType; media_ref: string | null; start_seconds: number | null; end_seconds: number | null; kind: string; is_full: number; is_short: number; short_manual: number }>();
  const newId = `c${randomId(7)}`;
  const series = String(row.series || "").trim() || String(row.title ?? "").slice(0, 60);
  const max = await ctx.db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM courses").first<{ m: number }>();
  const keep = ["zone", "view_scope", "subtitle", "is_package", "category", "price_twd", "min_rank_code", "theme", "description", "guidance_unit", "host_unit", "host_center_key", "review_group_id", "allow_president", "is_public", "price_tba", "hide_home", "brand_id", "brand_ids", "diamond_free", "location", "location_none", "show_lesson_dates", "is_online", "chapter_covers", "auto_cover", "center_course", "list_type"];
  const cols = ["id", "sort_order", "status", "title", "series", "created_by_sub", "edited_by_name", "edited_at", ...keep];
  const vals = [newId, (max?.m ?? 0) + 1, "draft", `${String(row.title ?? "")}（複製）`.slice(0, 120), series, admin.sub, admin.name.slice(0, 60), iso(), ...keep.map((k) => row[k] ?? null)];
  const stmts: D1PreparedStatement[] = [
    ctx.db.prepare(`INSERT INTO courses (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).bind(...vals),
    ...lessons.map((l) => {
      const audio = l.media_type === "audio"; // 音檔是這門課自己的檔案，不共用
      return ctx.db
        .prepare("INSERT INTO lessons (id, course_id, position, title, sharer, sharer_rank, sharer_title, duration_minutes, media_type, media_ref, start_seconds, end_seconds, kind, is_full, is_short, short_manual) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(`${newId}-${randomId(6)}`, newId, l.position, l.title, l.sharer, l.sharer_rank, l.sharer_title, audio ? 0 : l.duration_minutes, audio ? "demo" : l.media_type, audio ? null : l.media_ref, audio ? null : l.start_seconds, audio ? null : l.end_seconds, l.kind, l.is_full, audio ? 0 : l.is_short, audio ? 0 : l.short_manual);
    }),
    audit(ctx.db, admin.sub, "course.duplicate", "course", newId, id),
  ];
  if (!String(row.series || "").trim()) stmts.push(ctx.db.prepare("UPDATE courses SET series = ? WHERE id = ?").bind(series, id));
  await ctx.db.batch(stmts);
  return courseDetail(ctx, newId);
}

export async function updateCourse(ctx: Ctx, id: string) {
  return updateCourseWith(ctx, id, await readJson<Record<string, unknown>>(ctx.req));
}
/** 儲存課程設定的核心（單一課程儲存與「套用到全系列課程」共用）；light＝不重建整份課程資料（批次套用用）。 */
export async function updateCourseWith(ctx: Ctx, id: string, body: Record<string, unknown>, light = false) {
  const { s: admin, can } = await courseRightsFor(ctx, id);
  const cur = await ctx.db.prepare("SELECT invite_only, status, view_scope, url_name, series, mat_url, host_center_key, guidance_unit, review_group_id, price_twd, is_public, price_tba, min_rank_code, updated_at, edited_by_name, event_start, event_end, location, title, is_list, zone FROM courses WHERE id = ?").bind(id).first<{ invite_only: number; zone: string | null; event_start: string | null; event_end: string | null; location: string | null; title: string; is_list: number; status: string; view_scope: string; url_name: string | null; series: string; mat_url: string | null; host_center_key: string | null; guidance_unit: string; review_group_id: string | null; price_twd: number; is_public: number; min_rank_code: string; price_tba: number; updated_at: string; edited_by_name: string }>();
  if (!cur) return fail(404, "not_found", "找不到這門課程");
  // 狀態：下架封存要「刪除」權限；從封存還原只有總部、會長、音控；其餘修改要「修改」權限。
  const onlyStatus = Object.keys(body).every((k) => k === "status" || k === "ifUpdatedAt" || k === "force");
  if (body.status === "archived" && cur.status !== "archived") {
    if (!can.remove) fail(403, "forbidden", "沒有下架封存這門課程的權限");
  } else if (cur.status === "archived" && body.status !== undefined && body.status !== "archived") {
    if (!can.restore) fail(403, "forbidden", "還原封存的課程只有總部、會長與音控可以做");
  } else if (!can.edit) fail(403, "forbidden", "沒有修改這門課程的權限");
  if (!onlyStatus && !can.edit) fail(403, "forbidden", "沒有修改這門課程的權限");
  // 別人剛改過：帶 ifUpdatedAt 的儲存，若資料已被改過就先提醒（force 仍要覆蓋）。
  if (typeof body.ifUpdatedAt === "string" && body.ifUpdatedAt !== cur.updated_at && body.force !== true)
    fail(409, "edit_conflict", `這門課程剛被${cur.edited_by_name || "其他管理者"}修改過，請重新載入後再改，或選擇仍要覆蓋`);
  await forceSeriesHost(ctx, body, cur.series); // 系列設了主辦單位：教材卡改不掉（杜杜龍 2026-12-08）
  const sets = await courseFields(ctx, body, false, admin);
  if (!sets.length) fail(400, "nothing_to_update", "沒有要更新的欄位");
  // 換了主辦中心：專屬網址在新中心底下重新產生（主辦中心沒變就維持原網址）。
  const newHost = sets.find(([c]) => c === "host_center_key");
  const aliasStmts: D1PreparedStatement[] = [];
  const keepOld = (reason: string) => {
    // 舊網址存成別名：之前分享出去的連結照樣打得開（開啟後網址列會自動換成新的）。
    if (cur.url_name) aliasStmts.push(ctx.db.prepare("INSERT OR REPLACE INTO course_url_aliases (scope, url_name, course_id) VALUES (?, ?, ?)").bind(cur.host_center_key ? centerKey(cur.host_center_key) : "", cur.url_name, id));
    sets.push(["url_name", null]);
    void reason;
  };
  if (newHost && newHost[1] !== cur.host_center_key) keepOld("host");

  const pick = (col: string, old: unknown) => (sets.find(([c]) => c === col) ?? [col, old])[1];
  // 付費課程的邀請碼：目前只有超級管理員能設定（杜杜龍 2026-11-20）；免費課程由有編輯權的人設定。
  if (sets.some(([c]) => c === "invite_code") && (Number(pick("price_twd", cur.price_twd)) > 0 || pick("price_tba", cur.price_tba) === 1) && !admin.roles.includes("super_admin")) fail(403, "invite_code_super_admin", "付費課程的邀請碼只有超級管理員可以設定");
  const legacyPublic = body.isPublic !== undefined && body.viewScope === undefined;
  if (legacyPublic) {
    // 舊寫法：isPublic true＝所有人；false 只在原本是「所有人」時改成「所有會員」。
    checkPublicFree(Number(pick("price_twd", cur.price_twd)), body.isPublic === true, pick("price_tba", cur.price_tba) === 1);
    if (body.isPublic === true) sets.push(["view_scope", "all"]);
    else if (cur.view_scope === "all") sets.push(["view_scope", "members"]);
  }
  deriveIsPublic(sets, cur);
  const serSet = sets.find(([c]) => c === "series");
  if (serSet && !String(serSet[1] ?? "").trim() && cur.zone !== "amway_brand") serSet[1] = UNCATEGORIZED; // 清掉系列＝回到「未分類」（品牌卡不受影響，它們本來就沒有系列）
  // 清單網址：同一個系列內不可重複（也不能撞到別份素材改名前的舊網址）；改名後舊網址記進別名永遠有效。
  const matSet = sets.find(([c]) => c === "mat_url");
  const matAlias: D1PreparedStatement[] = [];
  if (matSet) {
    const newName = matSet[1] as string | null;
    const ser = String(pick("series", cur.series) ?? "");
    if (newName) {
      const clash = await ctx.db.prepare("SELECT id FROM courses WHERE series = ? AND mat_url = ? COLLATE NOCASE AND id <> ? UNION SELECT course_id FROM material_url_aliases WHERE series = ? AND name = ? COLLATE NOCASE AND course_id <> ?").bind(ser, newName, id, ser, newName, id).first();
      if (clash) fail(400, "mat_url_taken", "這個清單網址已被這個系列的其他清單卡使用，請換一個");
    }
    if (cur.mat_url && cur.mat_url !== newName) matAlias.push(ctx.db.prepare("INSERT OR IGNORE INTO material_url_aliases (series, name, course_id) VALUES (?, ?, ?)").bind(cur.series, cur.mat_url, id));
  }
  await checkGuidanceGroup(ctx, pick("guidance_unit", cur.guidance_unit), pick("review_group_id", cur.review_group_id));
  const batchRes = await ctx.db.batch([
    ...matAlias,
    ...aliasStmts,
    ctx.db.prepare(`UPDATE courses SET ${sets.map(([c]) => `${c} = ?`).join(", ")}, updated_at = ?, edited_by_name = ?, edited_at = ? WHERE id = ?`).bind(...sets.map(([, v]) => v), iso(), admin.name.slice(0, 60), iso(), id),
    // 主講人章節的名稱、分享者、獎銜、職稱永遠等於課程基本資料：課程改了就一起同步。
    audit(ctx.db, admin.sub, "course.update", "course", id, sets.map(([c]) => c).join(",")),
  ]);
  const res = batchRes[matAlias.length + aliasStmts.length]!;
  if (res.meta?.changes === 0) fail(404, "not_found", "找不到這門課程");
  // 專區跟著「系列」走：同一個系列的課程一起換專區，避免同一張卡拆在兩個專區。
  const zoneSet = sets.find(([c]) => c === "zone");
  const serNow = String(pick("series", cur.series) ?? "");
  if (zoneSet && serNow && serNow !== UNCATEGORIZED) await ctx.db.prepare("UPDATE courses SET zone = ? WHERE series = ?").bind(zoneSet[1], serNow).run();
  await ensureCourseUrl(ctx, id);
  if (pick("status", cur.status) === "published" && cur.status !== "published") await notifyNewCourse(ctx, id);
  // 上課日期或地點改了：已報名的學員收到更新通知（報名＝訂閱，杜杜龍 2026-11-18）。
  const changed = (col: "event_start" | "event_end" | "location") => sets.some(([c, v]) => c === col && v !== cur[col]);
  if (cur.is_list !== 1 && cur.status === "published" && (changed("event_start") || changed("event_end") || changed("location"))) {
    await notifyEnrolled(ctx.db, id, "course_update", `${cur.title.slice(0, 40)}時間或地點有更新`, "請打開課程頁確認最新的日期與地點", `/course/${id}`, admin.sub).catch(() => undefined);
  }
  return light ? ({ ok: true } as unknown as CourseDetail) : courseDetail(ctx, id);
}

export async function renumber(db: D1Database, courseId: string) {
  const { results } = await db.prepare("SELECT id FROM lessons WHERE course_id = ? ORDER BY position").bind(courseId).all<{ id: string }>();
  await db.batch([
    db.prepare("UPDATE lessons SET position = -position WHERE course_id = ?").bind(courseId),
    ...results.map((r, i) => db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(i + 1, r.id)),
  ]);
}

export const seconds = (v: unknown): number | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  // 可以定位到「格」（杜杜龍 2026-12-13）：接受小數秒，存到毫秒（欄位是 INTEGER 親和性，SQLite 照樣存小數）。
  if (!Number.isFinite(n) || n < 0 || n > 24 * 3600) fail(400, "invalid_time", "時間格式不正確");
  return Math.round(n * 1000) / 1000;
};

/** 修改章節：名稱、影片來源（示範／YouTube／Mux）、時間軸區間。音檔由上傳流程設定。 */
/** 區塊的分類（可複選）。 */
/** 品牌（可複選，杜杜龍 2026-12-07）：存 brand_ids（逗號分隔，依勾選順序）＋brand_id（第一個，封面 logo 等照舊用它）。 */
/** 讀請求裡的品牌：brandIds（陣列）優先，舊 App 的 brandId（單一）也接受；都沒帶回傳 undefined。每個都要是存在的品牌。 */
export async function brandIdsFrom(ctx: Ctx, body: { brandIds?: unknown; brandId?: unknown }): Promise<string[] | undefined> {
  const raw = body.brandIds !== undefined ? (Array.isArray(body.brandIds) ? body.brandIds : []) : body.brandId !== undefined ? [body.brandId] : undefined;
  if (raw === undefined) return undefined;
  const ids = [...new Set(raw.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)))].slice(0, 30);
  if (ids.length) {
    const { results } = await ctx.db.prepare(`SELECT id FROM brand_logos WHERE id IN (${ids.map(() => "?").join(", ")})`).bind(...ids).all<{ id: string }>();
    if (results.length !== ids.length) fail(400, "invalid_brand", "找不到這個品牌");
  }
  return ids;
}
/** 要寫入的兩個欄位。 */
export const brandSets = (ids: string[]): [string, string | null][] => [["brand_ids", ids.join(",")], ["brand_id", ids[0] ?? null]];
export const blockCats = (v: unknown): string => (Array.isArray(v) ? joinCats(splitCats(v.filter((x): x is string => typeof x === "string").join(CAT_SEP))) : typeof v === "string" ? joinCats(splitCats(v)) : "").slice(0, 120);
/** 「主題」（原主講人標記）：每個區塊（或最前面還沒歸區塊的教材）只能有一個，勾新的時原本那個自動取消。
 * 杜杜龍 2026-12-10：影片教材（章節）也改成「同一個區塊只能一個」（原本整門課一個；一張卡可能有多個區塊），章節與其他教材各自算。 */
export function clearThemeInBlock(db: D1Database, courseId: string, id: string): D1PreparedStatement {
  return db
    .prepare(
      "UPDATE lessons SET is_speaker = 0 WHERE course_id = ?1 AND kind = (SELECT kind FROM lessons WHERE id = ?2) AND is_speaker = 1 AND id <> ?2 AND position > COALESCE((SELECT MAX(position) FROM lessons WHERE course_id = ?1 AND kind = 'section' AND position < (SELECT position FROM lessons WHERE id = ?2)), -1) AND position < COALESCE((SELECT MIN(position) FROM lessons WHERE course_id = ?1 AND kind = 'section' AND position > (SELECT position FROM lessons WHERE id = ?2)), 1000000000)",
    )
    .bind(courseId, id);
}
/** 教材的「總結」（杜杜龍 2026-12-04：教材也可勾總結，與主題同樣每個區塊只能一個）：取消同一區塊其他教材的總結。 */
export function clearSummaryInBlock(db: D1Database, courseId: string, id: string): D1PreparedStatement {
  return db
    .prepare(
      "UPDATE lessons SET is_summary = 0 WHERE course_id = ?1 AND kind <> 'section' AND is_summary = 1 AND id <> ?2 AND position > COALESCE((SELECT MAX(position) FROM lessons WHERE course_id = ?1 AND kind = 'section' AND position < (SELECT position FROM lessons WHERE id = ?2)), -1) AND position < COALESCE((SELECT MIN(position) FROM lessons WHERE course_id = ?1 AND kind = 'section' AND position > (SELECT position FROM lessons WHERE id = ?2)), 1000000000)",
    )
    .bind(courseId, id);
}
/**
 * 分享者改名的轉址紀錄（杜杜龍 2026-12-07）：第 1 位分享者、或「其他分享者」同一個位置的名字從 A 改成 B，就記下 A→B（sharer_key_moves）。
 * /speaker 臨時網址開到 A、而 A 已經沒有教材也沒綁定會員時，沿著紀錄轉到 B（見 routes/sharers.ts 的 followMoves）。
 */
function sharerMoves(db: D1Database, cur: { sharer: string; extra_sharers: string }, sets: [string, unknown][]): D1PreparedStatement[] {
  const pairs: [string, string][] = [];
  const s = sets.find(([c]) => c === "sharer");
  if (s) pairs.push([cur.sharer ?? "", String(s[1] ?? "")]);
  const e = sets.find(([c]) => c === "extra_sharers");
  if (e) {
    const before = parseExtraSharers(cur.extra_sharers);
    const after = parseExtraSharers(String(e[1] ?? "[]"));
    before.forEach((x, i) => after[i] && pairs.push([x.name, after[i]!.name]));
  }
  return pairs
    .map(([a, b]) => [sharerKey(a), sharerKey(b)] as const)
    .filter(([a, b]) => a && b && a !== b)
    .map(([a, b]) => db.prepare("INSERT INTO sharer_key_moves (old_key, new_key) VALUES (?1, ?2) ON CONFLICT(old_key) DO UPDATE SET new_key = ?2, moved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(a, b));
}
export async function updateLesson(ctx: Ctx, id: string, admin: Session) {
  const body = await readJson<{ isSpeaker?: unknown; isSummary?: unknown; eventDate?: unknown; title?: unknown; sharer?: unknown; sharerRank?: unknown; sharerTitle?: unknown; sharerHost?: unknown; extraSharers?: unknown; isLead?: unknown; mediaType?: unknown; mediaRef?: unknown; minutes?: unknown; startSeconds?: unknown; endSeconds?: unknown; inSheet?: unknown; brandId?: unknown; brandIds?: unknown; categories?: unknown; openNew?: unknown; isShort?: unknown; fullMark?: unknown; sharerProfiles?: unknown; sharerRanks?: unknown }>(ctx.req);
  if (body.mediaType === "mux" && !admin.roles.includes("super_admin")) fail(403, "forbidden", "Mux 影片只有超級管理員可以設定，請改用 YouTube 或音檔");
  const cur = await ctx.db
    .prepare("SELECT course_id, kind, is_speaker, is_summary, media_type, media_ref, start_seconds, end_seconds, sharer, extra_sharers FROM lessons WHERE id = ?")
    .bind(id)
    .first<{ course_id: string; kind: string; is_speaker: number; is_summary: number; media_type: MediaType; media_ref: string | null; start_seconds: number | null; end_seconds: number | null; sharer: string; extra_sharers: string }>();
  if (!cur) return fail(404, "not_found", "找不到這個章節");
  // 上台者框裡改的職稱＝直接改這個人的資料（杜杜龍 2026-12-13，core/title-sync.ts setSharerProfileTitle）；先寫，失敗就整個不存。
  // 寫成功的名字：這則教材上這些人手動填的職稱一律清空（前台改看他資料上的職稱）。前端不再先清（杜杜龍 2026-12-13 陳禎芬職稱遺失：
  // 前端先清、後端沒寫成，職稱就不見了）；改成這裡確定寫進中央之後才清，沒寫成就原樣保留。
  const profiled = new Set<string>();
  if (Array.isArray(body.sharerProfiles)) {
    const { setSharerProfileTitle } = await import("./title-sync.ts");
    for (const x of (body.sharerProfiles as { name?: unknown; title?: unknown }[]).slice(0, 20)) {
      if (typeof x?.name !== "string" || typeof x?.title !== "string") continue;
      const r = await setSharerProfileTitle(ctx, x.name, x.title);
      if (!r.ok) return fail(r.status, "sharer_title_failed", `「${x.name.trim()}」的職稱沒有存成功：${r.message}`);
      profiled.add(sharerKey(x.name));
    }
  }
  // 勾「同步更新獎銜」的上台者：把這堂選的獎銜寫進這個人的資料（杜杜龍 2026-12-13）；比他目前的低就擋下、整個不存。
  if (Array.isArray(body.sharerRanks)) {
    const { setSharerProfileRank } = await import("./title-sync.ts");
    for (const x of (body.sharerRanks as { name?: unknown; rank?: unknown }[]).slice(0, 20)) {
      if (typeof x?.name !== "string" || typeof x?.rank !== "string" || !x.rank) continue;
      const r = await setSharerProfileRank(ctx, x.name, x.rank);
      if (!r.ok) return fail(r.status, "sharer_rank_failed", `「${x.name.trim()}」的獎銜沒有同步：${r.message}`);
    }
  }
  const sets: [string, unknown][] = [];
  // 主講人：同一門課只能有一堂；勾新的這堂時，原本那堂自動取消（轉移）。教材不能當主講人。
  const clearSpeaker: D1PreparedStatement[] = [];
  if (body.isSpeaker !== undefined) {
    if (body.isSpeaker === true && cur.kind === "section") fail(400, "speaker_chapter_only", "區塊不能設為主題");
    if (body.isSpeaker === true) {
      clearSpeaker.push(clearThemeInBlock(ctx.db, cur.course_id, id)); // 章節、教材都是同一個區塊只能一個
    }
    sets.push(["is_speaker", body.isSpeaker === true ? 1 : 0]);
    if (body.isSpeaker === true && body.isSummary === undefined && cur.kind !== "section") sets.push(["is_summary", 0]); // 與「總結」互斥
  }
  // 「主講」（杜杜龍 2026-12-09）：同一門課只能勾一堂，勾新的自動取消原本那堂；課程顯示的主講人＝這一堂的分享者。
  if (body.isLead === true || body.isLead === false) {
    if (body.isLead === true) clearSpeaker.push(ctx.db.prepare("UPDATE lessons SET is_lead = 0 WHERE course_id = ? AND is_lead = 1 AND id <> ?").bind(cur.course_id, id));
    sets.push(["is_lead", body.isLead ? 1 : 0]);
  }
  // 總結與銷售課程：同一門課只能有一堂（勾新的，原本那堂轉移）；與主講人互斥；只有章節可以勾。
  const clearSummary: D1PreparedStatement[] = [];
  if (body.isSummary !== undefined) {
    if (body.isSummary === true && body.isSpeaker === true) fail(400, "summary_speaker_exclusive", "主講人與總結與銷售課程不能同時勾選");
    if (body.isSummary === true && cur.kind === "section") fail(400, "summary_chapter_only", "區塊不能設為總結");
    if (body.isSummary === true) {
      // 每個區塊一個（與主題相同；章節與教材已統一，杜杜龍 2026-12-11）。
      clearSummary.push(clearSummaryInBlock(ctx.db, cur.course_id, id));
      if (body.isSpeaker === undefined) sets.push(["is_speaker", 0]);
    }
    sets.push(["is_summary", body.isSummary === true ? 1 : 0]);
  }
  if (typeof body.openNew === "boolean") sets.push(["open_new", body.openNew ? 1 : 0]);
  if (typeof body.fullMark === "boolean") sets.push(["full_mark", body.fullMark ? 1 : 0]); // 教材的「完整版影片」標記（杜杜龍 2026-12-13）
  const title = text(body.title, 120);
  if (title !== undefined) {
    if (!title && cur.kind !== "section") fail(400, "title_required", "請輸入標題"); // 區塊名稱可以空白＝不顯示標題（杜杜龍 2026-12-11）
    sets.push(["title", title]);
  }
  if (cur.kind === "section") {
    if (body.inSheet !== undefined) sets.push(["in_sheet", body.inSheet === false ? 0 : 1]);
    const brands = await brandIdsFrom(ctx, body); // 區塊品牌也可複選（杜杜龍 2026-12-07）
    if (brands) sets.push(...brandSets(brands));
    if (body.categories !== undefined) sets.push(["categories", blockCats(body.categories)]);
  }
  const sharer = text(body.sharer, 60);
  if (sharer !== undefined) sets.push(["sharer", sharer]);
  const sharerTitle = ((t) => (t !== undefined && profiled.has(sharerKey(text(body.sharer, 60) ?? cur.sharer)) ? "" : t))(text(body.sharerTitle, 50));
  if (sharerTitle !== undefined) sets.push(["sharer_title", sharerTitle]);
  if (sharerTitle) await noteJobTitle(ctx, sharerTitle);
  const sharerRank = ((r) => (r === undefined ? r : currentRankCode(r)))(text(body.sharerRank, 40)); // 舊代碼自動換成新代碼（2026-12-09.11）
  if (sharerRank !== undefined) {
    await assertCentralRank(ctx, sharerRank);
    sets.push(["sharer_rank", sharerRank]);
  }
  // 主持人（杜杜龍 2026-12-21）：每位上台者都可以勾；第 1 位記在 sharer_role，其他位記在 extra_sharers 的 host。
  if (body.sharerHost !== undefined) sets.push(["sharer_role", body.sharerHost === true ? "host" : ""]);
  if (body.extraSharers !== undefined) {
    // 其他分享者（最多 4 位，加上第 1 位共 5 位）：每位姓名、獎銜、職稱一組；沒填姓名的整組略過。
    const list = Array.isArray(body.extraSharers) ? body.extraSharers : [];
    const out: { name: string; rank: string; title: string; host?: boolean }[] = [];
    for (const x of list as { name?: unknown; rank?: unknown; title?: unknown; host?: unknown }[]) {
      const name = text(x?.name, 60) ?? "";
      if (!name) continue;
      const rank = currentRankCode(text(x?.rank, 40) ?? "");
      const title = profiled.has(sharerKey(name)) ? "" : (text(x?.title, 50) ?? "");
      await assertCentralRank(ctx, rank);
      if (title) await noteJobTitle(ctx, title);
      out.push({ name, rank, title, ...(x?.host === true ? { host: true } : {}) });
    }
    sets.push(["extra_sharers", JSON.stringify(out)]);
  }
  if (body.eventDate !== undefined) sets.push(["event_date", dayOrNull(body.eventDate)]);
  let type = cur.media_type;
  if (body.mediaType !== undefined) {
    const t = body.mediaType;
    const ref = typeof body.mediaRef === "string" ? body.mediaRef.trim() : "";
    if (t !== "demo" && t !== "youtube" && t !== "mux") fail(400, "invalid_media", "影片來源不正確");
    let mediaRef: string | null = null;
    if (t === "youtube") mediaRef = youtubeId(ref) ?? fail(400, "invalid_youtube", "請貼上 YouTube 影片網址或 11 碼影片 ID");
    else if (t === "mux") {
      if (!/^[A-Za-z0-9]{10,80}$/.test(ref)) fail(400, "invalid_mux", "請從 Mux 選擇影片");
      mediaRef = ref;
    }
    type = t as MediaType;
    sets.push(["media_type", t], ["media_ref", mediaRef], ["yt_checked_at", null]);
  }
  const start = seconds(body.startSeconds);
  const end = seconds(body.endSeconds);
  const finalStart = start === undefined ? cur.start_seconds : start;
  const finalEnd = end === undefined ? cur.end_seconds : end;
  if (finalStart != null && finalEnd != null && finalEnd <= finalStart) fail(400, "invalid_range", "結束時間必須晚於開始時間");
  if (start !== undefined) sets.push(["start_seconds", start]);
  if (end !== undefined) sets.push(["end_seconds", end]);
  const minutes = body.minutes === undefined ? undefined : Number(body.minutes);
  if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 0 || minutes > 1000)) fail(400, "invalid_minutes", "影片長度不正確");
  // 有設定區間時，章節長度＝區間長度（分鐘，無條件進位）。
  if (finalEnd != null && (start !== undefined || end !== undefined)) sets.push(["duration_minutes", Math.max(1, Math.ceil((finalEnd - (finalStart ?? 0)) / 60))]);
  else if (minutes !== undefined) sets.push(["duration_minutes", minutes]);
  // 短片（杜杜龍 2026-12-07）：true／false＝管理員手動勾或取消（自動規則不再改它）；null＝恢復自動判斷。
  if (body.isShort === true || body.isShort === false) sets.push(["is_short", body.isShort ? 1 : 0], ["short_manual", 1]);
  else if (body.isShort === null) sets.push(["short_manual", 0]);
  if (!sets.length) fail(400, "nothing_to_update", "沒有要更新的欄位");
  // 主講人章節的名稱、分享者、獎銜、職稱一律等於課程基本資料（不接受另外填的值）。
  // 「總結」的名稱可以自訂（杜杜龍 2026-12-09，取代 2026-11-16「固定就是總結」）：只有勾選總結時名稱是空的，才自動填「總結」。
  const nowSummary = body.isSummary === true;
  const emptyTitle = !sets.some(([c, v]) => c === "title" && typeof v === "string" && v.trim());
  const finalSets: [string, unknown][] = nowSummary && emptyTitle && sets.some(([c]) => c === "title") ? [...sets.filter(([c]) => c !== "title"), ["title", SUMMARY_TITLE]] : sets;
  await ctx.db.batch([
    ...clearSpeaker,
    ...clearSummary,
    ...(finalSets.length ? [ctx.db.prepare(`UPDATE lessons SET ${finalSets.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`).bind(...finalSets.map(([, v]) => v), id)] : []),
    audit(ctx.db, admin.sub, "lesson.update", "lesson", id, sets.map(([c]) => c).join(",")),
    ...sharerMoves(ctx.db, cur, finalSets),
  ]);
  if (cur.media_type === "audio" && type !== "audio" && cur.media_ref) await ctx.env.MEDIA?.delete(cur.media_ref).catch(() => undefined);
  // 換影片、改片長或裁切後，這門課的自動短片判斷立刻重算（手動改過的不動）。
  await syncAutoShorts(ctx.db, cur.course_id).catch(() => undefined);
  // 換了影片、開始或結束時間：影片固定縮圖馬上在背景重新擷取（lesson-frames.ts；自動抓「開始＋20 秒」，區間太短取中間，杜杜龍 2026-12-10）。
  if (ctx.defer && finalSets.some(([c]) => c === "media_type" || c === "media_ref" || c === "start_seconds" || c === "end_seconds")) ctx.defer(import("../lesson-frames.ts").then((m) => m.refreshFrames(ctx.env, { ids: [id] })).catch(() => undefined));
  // 手動填的職稱同步彙整到上台者的會員基本資料（杜杜龍 2026-12-10，core/title-sync.ts）：只加不刪；背景做，失敗不影響存檔。
  if (sharerTitle || (body.extraSharers !== undefined && Array.isArray(body.extraSharers))) {
    const names = [sharer ?? cur.sharer, ...(Array.isArray(body.extraSharers) ? (body.extraSharers as { name?: unknown }[]).map((x) => (typeof x?.name === "string" ? x.name : "")) : [])].filter(Boolean);
    const job = import("./title-sync.ts").then((m) => m.syncSharerTitles(ctx, names)).catch(() => undefined);
    if (ctx.defer) ctx.defer(job);
    else await job;
  }
  // 獎銜沒填：存檔當下寫入分享者目前的獎銜，之後升階也不再變（杜杜龍 2026-12-11，core/sharers.ts fillLessonRanks）。失敗不影響存檔。
  if (cur.kind !== "section") await import("./sharers.ts").then((m) => m.fillLessonRanks(ctx.db, ctx.env, [id])).catch(() => 0);
  const row = await ctx.db.prepare("SELECT media_type, media_ref FROM lessons WHERE id = ?").bind(id).first<{ media_type: string; media_ref: string | null }>();
  return { ok: true, mediaType: row?.media_type, mediaRef: row?.media_ref };
}

// ---------- 審核群組、通知範圍 ----------

/** 這位登入者看得到的通知：只有寄給自己的（杜杜龍 2026-12-06 起不再有總部／會長共用的角色通知）；「有新待辦」的推播用通知（type = task）不列出。 */
export function noticeScope(s: Session): { sql: string; args: unknown[] } {
  return { sql: "(recipient_sub = ? AND type <> 'task')", args: [s.sub] };
}

/** 中心自辦群組：該中心的會長、音控可管理。 */
export const canManageCenter = (s: Session, key: string) => !!s.center && s.center.key === key && (s.roles.includes("president") || s.roles.includes("sound"));

export async function requireGroupManager(ctx: Ctx, groupId: string): Promise<Session> {
  const s = requireMember(ctx);
  const g = await ctx.db.prepare("SELECT owner_center_key FROM review_groups WHERE id = ?").bind(groupId).first<{ owner_center_key: string | null }>();
  if (!g) return fail(404, "not_found", "找不到這個審核群組");
  // 總部群組（owner_center_key 為 NULL）只有秘書與超級管理員可以指派。
  if (s.role !== "admin" && !(g.owner_center_key && canManageCenter(s, g.owner_center_key))) fail(403, "forbidden", "沒有管理這個群組的權限");
  return s;
}

export async function listGroups(ctx: Ctx): Promise<ReviewGroup[]> {
  const s = requireMember(ctx);
  const manager = s.role === "admin" || s.roles.includes("president") || s.roles.includes("sound");
  // 小編：只能「選用」自己中心的群組（課程設定用），不能管理群組。
  const rights = await rightsOf(ctx);
  if (!manager && !rights.any) fail(403, "forbidden", "沒有管理審核群組的權限");
  const [g, m, c, p] = await ctx.db.batch([
    ctx.db.prepare("SELECT id, name, owner_center_key, owner_center_label FROM review_groups ORDER BY created_at"),
    ctx.db.prepare("SELECT group_id, center_key, center_label, member_sub, member_name, duty FROM review_group_members ORDER BY center_label, created_at"),
    ctx.db.prepare("SELECT id, title, review_group_id FROM courses WHERE review_group_id IS NOT NULL"),
    ctx.db.prepare("SELECT group_id, center_key, center_label, bank, account, holder, note FROM review_group_pay ORDER BY center_key <> '', center_label"),
  ]);
  type G = { id: string; name: string; owner_center_key: string | null; owner_center_label: string };
  type M = { group_id: string; center_key: string; center_label: string; member_sub: string; member_name: string; duty: Duty };
  return (g.results as G[])
    .filter((x) => s.role === "admin" || (x.owner_center_key && (canManageCenter(s, x.owner_center_key) || rights.centerKeys.has(x.owner_center_key))))
    .map((x) => ({
      id: x.id,
      name: x.name,
      ownerCenter: x.owner_center_key ? x.owner_center_label : null,
      courses: (c.results as { id: string; title: string; review_group_id: string }[]).filter((k) => k.review_group_id === x.id).map((k) => ({ id: k.id, title: k.title })),
      members: (m.results as M[]).filter((k) => k.group_id === x.id).map((k) => ({ centerKey: k.center_key, centerLabel: k.center_label, memberSub: k.member_sub, memberName: k.member_name, duty: k.duty })),
      pay: (p.results as ({ group_id: string; center_key: string; center_label: string } & Omit<GroupPayInfo, "centerKey" | "centerLabel">)[]).filter((k) => k.group_id === x.id).map((k) => ({ centerKey: k.center_key, centerLabel: k.center_label, bank: k.bank, account: k.account, holder: k.holder, note: k.note })),
      canManage: s.role === "admin" || (!!x.owner_center_key && canManageCenter(s, x.owner_center_key)),
    }));
}

export const isoOrNull = (v: unknown): string | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) fail(400, "invalid_date", "日期格式不正確");
  return d.toISOString();
};

// ---------- 課程留言板 ----------

export type CommentRow = { id: string; course_id: string; member_sub: string; member_name: string; body: string; status: "visible" | "hidden"; created_at: string; reports?: number; course_title?: string; parent_id?: string | null; edited_at?: string | null; mentions?: string | null; avatar?: string | null; lesson_id?: string | null; lesson_title?: string | null; likes?: number; liked?: number };
export const toComment = (r: CommentRow, s: { sub: string }, extra?: { info?: AuthorInfo; moderator?: boolean; sharer?: string }): CourseComment => ({
  id: r.id,
  courseId: r.course_id,
  authorName: r.member_name,
  mine: !!s.sub && r.member_sub === s.sub,
  ...(isGuestSub(r.member_sub) ? { guest: true } : {}),
  body: r.body,
  hidden: r.status === "hidden",
  createdAt: r.created_at,
  ...(r.parent_id ? { parentId: r.parent_id } : {}),
  ...(r.edited_at ? { editedAt: r.edited_at } : {}),
  ...(r.mentions && r.mentions !== "[]" ? { mentions: parseMentions(r.mentions) } : {}),
  ...(r.avatar ? { authorAvatar: r.avatar } : {}),
  ...(r.member_sub && !isGuestSub(r.member_sub) ? { authorSub: r.member_sub } : {}),
  ...(r.lesson_id && r.lesson_title ? { lessonId: r.lesson_id, lessonTitle: r.lesson_title } : {}),
  ...(extra?.info?.rank ? { authorRank: extra.info.rank } : {}),
  ...(extra?.info?.center ? { authorCenter: extra.info.center } : {}),
  ...(extra?.info?.badge ? { authorBadge: extra.info.badge, authorBadgeArt: extra.info.badgeArt ?? null } : {}),
  ...(extra?.sharer ? { authorSharer: extra.sharer } : {}),
  ...(extra ? { canEdit: !!s.sub && r.member_sub === s.sub, canDelete: (!!s.sub && r.member_sub === s.sub) || !!extra.moderator } : {}),
  ...(r.reports !== undefined ? { reports: r.reports, courseTitle: r.course_title } : {}),
  ...(r.likes !== undefined ? { likes: r.likes, liked: !!r.liked } : {}), // 按讚數、我按過讚沒（杜杜龍 2026-12-10）
});

/** 留言板全面開放（杜杜龍 2026-12-10）：會員、訪客都可以看與留言；只檢查課程存在而且不是草稿（草稿只有超級管理員）。 */
export async function requireCourseForComments(ctx: Ctx, courseId: string): Promise<void> {
  const c = await ctx.db.prepare("SELECT status FROM courses WHERE id = ?").bind(courseId).first<{ status: string }>();
  // 未上架的課程不開放留言；下架封存的課程照常可以看與留言。
  if (!c || (c.status === "draft" && ctx.session?.role !== "admin")) fail(404, "not_found", "找不到這門課程");
}

export async function listComments(ctx: Ctx, courseId: string): Promise<CourseComment[]> {
  // 課程檢查與留言查詢同時送出（2026-12-14 健康檢查：少一趟資料庫）；課程不能看時照樣丟錯，查到的留言不會回傳。
  const gate = requireCourseForComments(ctx, courseId);
  const s = ctx.session;
  const me = viewerSub(ctx); // 會員或訪客編號（判斷「我的留言」）
  // 一般會員看不到被隱藏的留言與自己封鎖的人；管理員看得到全部。
  // 頭像＝本站記的最新頭像（member_profiles）；獎銜、中心向中央讀（只放記憶體）；刪除權限＝本人、這門課主辦中心的中心卡管理員、超級管理員（杜杜龍 2026-12-10）。
  const [, { results }, moderator] = await Promise.all([
    gate,
    ctx.db
      .prepare(
        `SELECT c.id, c.course_id, c.member_sub, c.member_name, c.body, c.status, c.created_at, c.parent_id, c.edited_at, c.mentions, p.avatar AS avatar, c.lesson_id, l.title AS lesson_title,
         (SELECT COUNT(*) FROM comment_likes k WHERE k.comment_id = c.id) AS likes, EXISTS (SELECT 1 FROM comment_likes k WHERE k.comment_id = c.id AND k.liker_sub = ?3) AS liked FROM course_comments c LEFT JOIN member_profiles p ON p.sub = c.member_sub LEFT JOIN lessons l ON l.id = c.lesson_id WHERE c.course_id = ?1
         AND (?2 = 'admin' OR (c.status = 'visible' AND NOT EXISTS (SELECT 1 FROM comment_blocks b WHERE b.member_sub = ?3 AND b.blocked_sub = c.member_sub)))
         ORDER BY c.created_at DESC LIMIT 300`,
      )
      .bind(courseId, s?.role ?? "guest", me)
      .all<CommentRow>(),
    canModerateCourse(ctx, courseId),
  ]);
  const subs = results.map((r) => r.member_sub);
  const [info, sharers] = await Promise.all([authorInfo(ctx, s, subs), sharerNamesOf(ctx.db, subs)]);
  // 留言附上的影片（杜杜龍 2026-12-10）：JOIN lessons 取現在的名稱；那一堂被刪掉就不顯示。
  // 自己的頭像用登入資料（剛換的頭像馬上看得到）。
  const myAvatar = s?.kind === "central" ? s.avatarUrl : null;
  return results.map((r) => toComment(r.member_sub === me && myAvatar ? { ...r, avatar: myAvatar } : r, { sub: me }, { info: info.get(r.member_sub), moderator, sharer: sharers.get(r.member_sub) }));
}

// ---------- router ----------


// ---------- 加入我的最愛（杜杜龍 2026-11-21；邏輯在 my-lists.ts） ----------
/** 清單網址編號：會員編號轉小寫，只留英數與短橫線；太短（少於 3 字）不能用（原本在已移除的「我的書櫃」library.ts，2026-12-15 搬來）。 */
export const memberUrlNumber = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  const n = raw.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, "");
  return /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(n) ? n : null;
};
/** 清單網址前綴＝安麗會員編號（取自會員中心）；模擬會員用代號。沒有編號就請會員先到會員中心填寫。 */
export async function listNumber(s: Session): Promise<string> {
  const raw = s.kind === "central" ? await memberNumberOf(s.sub, s.token) : `demo9${s.sub.replace(/[^a-z0-9]/gi, "")}`;
  return memberUrlNumber(raw) ?? fail(409, "no_member_number", "要先在會員中心填寫安麗會員編號，清單的分享網址才會建立");
}
export const listQuota = async (ctx: Ctx, sub: string) => {
  const app = (await loadConfig(ctx.db)).app;
  return quotaOf(ctx.db, sub, app.listBaseQuota, app.listUnlocks);
};
/** my-lists.ts 的錯誤轉成一般的 API 錯誤。 */
export async function listGuard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ListError) return fail(e.status, e.code, e.message);
    throw e;
  }
}

export type Handler = (ctx: Ctx, params: string[]) => Promise<unknown>;
