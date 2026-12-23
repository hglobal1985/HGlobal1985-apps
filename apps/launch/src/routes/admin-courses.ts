/** 行動大學 API 路由：管理：課程、章節、系列、關鍵字、品牌標誌（杜杜龍 2026-11-27 從 api.ts 拆出；順序會影響比對，同一檔內照原本順序）。 */
import { rankOptionList } from "../central.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { TranscribeError, transcribeNext, transcriptView } from "../transcribe.ts";
import { DEFAULT_FIELDS, OTHER as EDM_OTHER, loadFields, normalizeFields, saveFields, structurePending, structureStats } from "../edm-structure.ts";
import { AI_MODELS, AiStopped, loadSelection } from "../ai-models.ts";
import { type CommentRow, type MediaType, SUMMARY_TITLE, assertCentralRank, attachmentKeys, audit, backfillCourseUrls, ensureMatUrl, brandIdsFrom, blockCats, clearThemeInBlock, clearSummaryInBlock, courseDeleteImpact, courseDetail, courseRightsFor, courseSubKey, createCourse, dayOrNull, deleteR2Files, duplicateCourse, fail, isListCourse, listCourses, noteJobTitle, notifyNewContent, randomId, ranks, readJson, registrationCount, requireAdmin, requireCourseCreator, requireCourseManager, requireCourseStaff, requireLessonManager, requireSuperAdmin, toComment, updateCourse } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { adminLessonRoutes } from "./admin-lessons.ts";
import { adminBrandSeriesRoutes } from "./admin-brands-series.ts";
import { adminKeywordRosterRoutes } from "./admin-keywords-roster.ts";

/**
 * 把這些教材的順位先移到負數（避開 UNIQUE(course_id, position)）。資料庫一道指令最多只能帶 100 個參數，
 * 教材多的課程（例如 215 個）一次全部放進 IN (…) 會出錯、整個移動失敗（杜杜龍 2026-12-12 回報無法移動教材區塊），所以每 90 個分一道。
 */
function negate(db: D1Database, ids: string[]): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    out.push(db.prepare(`UPDATE lessons SET position = -position WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part));
  }
  return out;
}

export const adminCoursesRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/admin\/courses\/([\w-]+)\/youtube-syncs$/,
    async (ctx, [courseId]) => {
      // 這張教材卡自己的同步清單（課程設定「YouTube 播放清單」用）。
      await requireCourseManager(ctx, courseId!);
      const { results } = await ctx.db
        .prepare("SELECT y.id, y.label, y.url, y.course_id AS courseId, c.title AS courseTitle, y.title_prefix AS titlePrefix, y.title_format AS titleFormat, y.strip_text AS stripText, y.include_text AS includeText, y.auto_sync AS autoSync, y.arabic_num AS arabicNum, y.sync_days AS syncDays, y.sort_mode AS sortMode, y.sort_locked AS sortLocked, y.use_app_player AS appPlayer, y.last_synced_at AS lastSyncedAt, y.last_imported AS lastImported, y.last_note AS lastNote, y.block_id AS blockId, COALESCE(b.title, '') AS blockTitle FROM youtube_syncs y JOIN courses c ON c.id = y.course_id LEFT JOIN lessons b ON b.id = y.block_id WHERE y.course_id = ? ORDER BY y.rowid DESC")
        .bind(courseId)
        .all<{ id: string; label: string; url: string; courseId: string; courseTitle: string; titlePrefix: string; titleFormat: string; stripText: string; includeText: string; autoSync: number; arabicNum: number; syncDays: number; blockId: string; blockTitle: string; sortMode: string; appPlayer: number; sortLocked: number; lastSyncedAt: string | null; lastImported: number; lastNote: string }>();
      const { defaultSyncFormat, SYNC_FORMAT_HELP, SYNC_SORT_LABEL } = await import("../imports.ts");
      return { syncs: results.map((r) => ({ ...r, titleFormat: r.titleFormat || defaultSyncFormat(r.titlePrefix) })), keyReady: !!ctx.env.YOUTUBE_API_KEY, formatHelp: SYNC_FORMAT_HELP, sortLabels: SYNC_SORT_LABEL };
    },
  ],
  [
    "GET",
    /^\/admin\/comments$/,
    async (ctx) => {
      const s = requireAdmin(ctx);
      const { results } = await ctx.db
        .prepare(
          `SELECT c.id, c.course_id, c.member_sub, c.member_name, c.body, c.status, c.created_at, k.title AS course_title,
           (SELECT COUNT(*) FROM comment_reports r WHERE r.comment_id = c.id) AS reports
           FROM course_comments c JOIN courses k ON k.id = c.course_id
           WHERE c.status = 'hidden' OR EXISTS (SELECT 1 FROM comment_reports r WHERE r.comment_id = c.id)
           ORDER BY c.created_at DESC LIMIT 200`,
        )
        .all<CommentRow>();
      return results.map((r) => toComment(r, s));
    },
  ],
  [
    "PATCH",
    /^\/admin\/comments\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = requireAdmin(ctx);
      const body = await readJson<{ hidden?: unknown; dismiss?: unknown }>(ctx.req);
      const statements = [audit(ctx.db, s.sub, body.dismiss === true ? "comment.dismiss_reports" : body.hidden === true ? "comment.hide" : "comment.show", "comment", id)];
      if (body.dismiss === true) statements.push(ctx.db.prepare("DELETE FROM comment_reports WHERE comment_id = ?").bind(id));
      else statements.push(ctx.db.prepare("UPDATE course_comments SET status = ?, hidden_by_sub = ? WHERE id = ?").bind(body.hidden === true ? "hidden" : "visible", body.hidden === true ? s.sub : null, id));
      await ctx.db.batch(statements);
      return { ok: true };
    },
  ],
  ...adminLessonRoutes,
  ["GET", /^\/admin\/courses$/, async (ctx) => listCourses(ctx, true)],
  ...adminBrandSeriesRoutes,
  ["POST", /^\/admin\/courses$/, async (ctx) => createCourse(ctx, await requireCourseCreator(ctx))],
  [
    "GET",
    /^\/admin\/edm-fields$/,
    async (ctx) => {
      // AI 文字辨識的欄位格式（杜杜龍 2026-11-24）：超級管理員自訂；EDM 辨識文字會照這個格式整理。
      requireSuperAdmin(ctx);
      const sel = await loadSelection(ctx.db);
      const model = AI_MODELS.find((m) => m.id === sel.edm_structure);
      return { fields: await loadFields(ctx.db), defaults: DEFAULT_FIELDS, other: EDM_OTHER, stats: await structureStats(ctx.db), model: model ? { id: model.id, name: model.name, cost: model.cost } : null };
    },
  ],
  [
    "PUT",
    /^\/admin\/edm-fields$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ fields?: unknown }>(ctx.req);
      if (!Array.isArray(body.fields) || !body.fields.length) fail(400, "invalid_fields", "至少要有一個欄位");
      const fields = normalizeFields(body.fields);
      await saveFields(ctx.db, fields);
      await audit(ctx.db, s.sub, "edm_fields.set", "ui_settings", "edm_fields", JSON.stringify(fields)).run();
      return { fields, stats: await structureStats(ctx.db) };
    },
  ],
  [
    "POST",
    /^\/admin\/edm-fields\/run$/,
    async (ctx) => {
      // 現在就整理幾張還沒套用目前格式的 EDM（一次 5 張，避免一次吃光每日免費額度）。
      requireSuperAdmin(ctx);
      const done = await structurePending(ctx.env, ctx.db, 5);
      return { done, stats: await structureStats(ctx.db) };
    },
  ],
  ["GET", /^\/admin\/lessons\/([\w-]+)\/transcript$/, async (ctx, [id]) => (await requireLessonManager(ctx, id!), transcriptView(ctx.db, id!))],
  [
    "POST",
    /^\/admin\/lessons\/([\w-]+)\/transcript\/next$/,
    async (ctx, [id]) => {
      // 轉下一段逐字稿（前端依序呼叫直到完成）。額度用完回 429，隔天可接著做。
      const admin = await requireLessonManager(ctx, id!);
      const body = await readJson<Record<string, unknown>>(ctx.req).catch(() => ({}) as Record<string, unknown>);
      try {
        const view = await transcribeNext(ctx.env, ctx.db, id!, { restart: body.restart === true });
        if (body.restart === true) await audit(ctx.db, admin.sub, "lesson.transcript_restart", "lesson", id!).run();
        return view;
      } catch (e) {
        if (e instanceof AiStopped) fail(429, "ai_stopped", e.message);
        if (e instanceof TranscribeError) fail(e.code === "not_found" ? 404 : e.code === "ai_failed" ? 502 : 409, e.code, e.message);
        throw e;
      }
    },
  ],
  [
    "POST",
    /^\/admin\/course-urls\/backfill$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const n = await backfillCourseUrls(ctx.db);
      await audit(ctx.db, s.sub, "course_url.backfill", "course", "all", String(n)).run();
      return { total: n };
    },
  ],
  [
    "GET",
    /^\/admin\/central-options$/,
    async (ctx) => {
      const s = await requireCourseStaff(ctx);
      // 獎銜選單與會員中心相同（正本）；測試帳號用本地階梯。
      if (s.kind === "central") {
        const list = await rankOptionList(s.token);
        if (list.length) return { ranks: list.filter((o) => o.value !== "none") };
      }
      return { ranks: [...(await ranks(ctx.db)).values()].filter((r) => r.code !== "none").map((r) => ({ value: r.code, label: r.name })) };
    },
  ],
  ...adminKeywordRosterRoutes,
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/duplicate$/,
    async (ctx, [id]) => {
      // 複製（建立下一梯）：要能新增課程，而且看得到（能修改）來源課程。
      const s = await requireCourseCreator(ctx);
      await requireCourseManager(ctx, id!);
      ctx.touched = undefined; // 複製不算修改來源課程
      return duplicateCourse(ctx, id!, s);
    },
  ],
  ["PATCH", /^\/admin\/courses\/([\w-]+)$/, async (ctx, [id]) => updateCourse(ctx, id)],
  [
    // 短網址面板「自動產生」：照系列的編號方式（數字或年份）補這門課網址最末端的編號（杜杜龍 2026-12-07）。
    "POST",
    /^\/admin\/courses\/([\w-]+)\/auto-url$/,
    async (ctx, [id]) => {
      requireSuperAdmin(ctx);
      await ensureMatUrl(ctx.db, id!);
      return courseDetail(ctx, id!);
    },
  ],
  [
    "GET",
    /^\/admin\/courses\/([\w-]+)\/delete-impact$/,
    async (ctx, [id]) => {
      const { can } = await courseRightsFor(ctx, id);
      if (!can.edit && !can.remove) fail(403, "forbidden", "沒有管理這門課程的權限");
      return courseDeleteImpact(ctx.db, id);
    },
  ],
  [
    "DELETE",
    /^\/admin\/courses\/([\w-]+)$/,
    async (ctx, [id]) => {
      const { s: admin, can } = await courseRightsFor(ctx, id);
      if (!can.remove) fail(403, "forbidden", "沒有刪除這門課程的權限");
      const impact = await courseDeleteImpact(ctx.db, id);
      // 杜杜龍規定：已有人報名（已開通、免費報名、待審核）的課程不能永久刪除，只能「下架封存」。完全沒人報名才真的刪除。
      const active = await registrationCount(ctx.db, id);
      if (active > 0) fail(409, "has_registrations", `這門課程已有 ${active} 筆報名，不能永久刪除；請改用「下架封存」`);
      const audio = await ctx.db.prepare("SELECT media_ref FROM lessons WHERE course_id = ? AND media_type = 'audio' AND media_ref IS NOT NULL").bind(id).all<{ media_ref: string }>();
      const files = await attachmentKeys(ctx.db, "course_id", id);
      const lessonArt = await ctx.db.prepare("SELECT cover_key, poster_key, photo_key, frame_key FROM lessons WHERE course_id = ?").bind(id).all<{ cover_key: string | null; poster_key: string | null; photo_key: string | null; frame_key: string | null }>();
      for (const r of lessonArt.results) files.push(...[r.cover_key, r.poster_key, r.photo_key, r.frame_key].filter((k): k is string => !!k));
      const art = await ctx.db.prepare("SELECT edm_key, cover_key FROM courses WHERE id = ?").bind(id).first<{ edm_key: string | null; cover_key: string | null }>(); // cover_key 是舊版封面（已不再使用，刪課程時順便清掉）
      // 只含這門課的報名紀錄整筆刪除；同時報名多門課的紀錄只移除這門課並扣掉金額。
      const onlyThis = "id IN (SELECT order_id FROM order_items WHERE course_id = ?1) AND NOT EXISTS (SELECT 1 FROM order_items x WHERE x.order_id = orders.id AND x.course_id <> ?1)";
      const [, , , , , , , res] = await ctx.db.batch([
        ctx.db.prepare("DELETE FROM lessons WHERE course_id = ?").bind(id), // 先刪教材：同一支影片別的地方還有時，留言與讚會先搬過去（0332 的觸發器），不會跟著課程不見
        ctx.db.prepare(`DELETE FROM notifications WHERE (link LIKE '/orders/%' AND substr(link, 9) IN (SELECT id FROM orders WHERE ${onlyThis})) OR (link LIKE '/admin/orders/%' AND substr(link, 15) IN (SELECT id FROM orders WHERE ${onlyThis}))`).bind(id),
        ctx.db.prepare("DELETE FROM enrollments WHERE course_id = ?").bind(id),
        ctx.db.prepare(`DELETE FROM orders WHERE ${onlyThis}`).bind(id),
        ctx.db.prepare("UPDATE orders SET total_twd = MAX(0, total_twd - (SELECT COALESCE(SUM(price_twd), 0) FROM order_items WHERE order_id = orders.id AND course_id = ?1)) WHERE id IN (SELECT order_id FROM order_items WHERE course_id = ?1)").bind(id),
        ctx.db.prepare("DELETE FROM order_items WHERE course_id = ?").bind(id),
        audit(ctx.db, admin.sub, "course.delete", "course", id, JSON.stringify({ title: impact.title, registrations: impact.registrations, students: impact.students, paidTwd: impact.paidTwd })),
        ctx.db.prepare("DELETE FROM courses WHERE id = ?").bind(id),
        ctx.db.prepare("DELETE FROM center_subscriptions WHERE center_key = ?").bind(courseSubKey(id)), // 這門課程自己的訂閱與點閱一併清掉
        ctx.db.prepare("DELETE FROM page_views WHERE kind = 'course' AND key = ?").bind(id),
      ]);
      if (res.meta?.changes === 0) fail(404, "not_found", "找不到這門課程");
      await deleteR2Files(ctx.env, [...files, art?.edm_key, art?.cover_key]);
      for (const a of audio.results) await ctx.env.MEDIA?.delete(a.media_ref).catch(() => undefined);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/lessons$/,
    async (ctx, [courseId]) => {
      const admin = await requireCourseManager(ctx, courseId);
      const body = await readJson<{ title?: unknown; sharer?: unknown; sharerRank?: unknown; sharerTitle?: unknown; eventDate?: unknown; kind?: unknown; isSpeaker?: unknown; isSummary?: unknown; inSheet?: unknown; brandId?: unknown; brandIds?: unknown; categories?: unknown }>(ctx.req);
      const isList = await isListCourse(ctx, courseId);
      const kind = body.kind === "section" ? "section" : "material"; // 單元只有教材與區塊兩種（章節已統一成教材，杜杜龍 2026-12-11；舊版 App 傳 chapter 也當教材）
      const sharer = typeof body.sharer === "string" ? body.sharer.trim().slice(0, 60) : "";
      const sharerTitle = typeof body.sharerTitle === "string" ? body.sharerTitle.trim().slice(0, 50) : "";
      const sharerRank = typeof body.sharerRank === "string" ? body.sharerRank.trim().slice(0, 40) : "";
      await assertCentralRank(ctx, sharerRank);
      if (sharerTitle) await noteJobTitle(ctx, sharerTitle);
      if (sharerTitle && sharer) { const job = import("../core/title-sync.ts").then((m) => m.syncSharerTitles(ctx, [sharer])).catch(() => undefined); if (ctx.defer) ctx.defer(job); else await job; } // 職稱彙整到會員基本資料（杜杜龍 2026-12-10）
      const speakerNew = kind === "material" && body.isSpeaker === true;
      const summaryNew = kind === "material" && body.isSummary === true;
      const title = (typeof body.title === "string" ? body.title.trim().slice(0, 120) : "") || (summaryNew ? SUMMARY_TITLE : ""); // 總結的名稱可自訂，沒填才用「總結」（杜杜龍 2026-12-09）
      if (speakerNew && summaryNew) fail(400, "summary_speaker_exclusive", "主講人與總結與銷售課程不能同時勾選");
      if (!title && kind !== "section") fail(400, "title_required", "請輸入教材名稱"); // 區塊名稱可以空白＝不顯示標題（杜杜龍 2026-12-11）
      const eventDate = body.eventDate === undefined ? null : dayOrNull(body.eventDate);
      const course = await ctx.db.prepare("SELECT (SELECT COALESCE(MAX(position), 0) FROM lessons WHERE course_id = c.id) AS maxpos FROM courses c WHERE c.id = ?").bind(courseId).first<{ maxpos: number }>();
      if (!course) return fail(404, "not_found", "找不到這門課程");
      const id = `${courseId}-${randomId(6)}`;
      // 「完整版影片」永遠是教材的最後一列：新教材插在它前面，它往後挪一格。
      const full = await ctx.db.prepare("SELECT id, position FROM lessons WHERE course_id = ? AND is_full = 1").bind(courseId).first<{ id: string; position: number }>();
      const speaker = speakerNew;
      // 沒指定 kind: "material" 的新增（舊的「新增章節」入口、舊版 App）：有區塊時放在第一個區塊的前面（不要掉進最後一個區塊裡）。
      let insertAt = full ? full.position : course.maxpos + 1;
      const shift: D1PreparedStatement[] = [];
      if (kind === "material" && body.kind !== "material" && !isList) {
        const firstSec = await ctx.db.prepare("SELECT MIN(position) AS p FROM lessons WHERE course_id = ? AND kind = 'section'").bind(courseId).first<{ p: number | null }>();
        if (firstSec?.p != null) {
          insertAt = firstSec.p;
          const rows = (await ctx.db.prepare("SELECT id, position FROM lessons WHERE course_id = ? AND position >= ? ORDER BY position DESC").bind(courseId, insertAt).all<{ id: string; position: number }>()).results;
          shift.push(...rows.map((r) => ctx.db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(-r.position - 1, r.id)), ...rows.map((r) => ctx.db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(r.position + 1, r.id)));
        }
      }
      const blockBrands = kind === "section" ? ((await brandIdsFrom(ctx, body)) ?? []) : []; // 區塊品牌可複選（杜杜龍 2026-12-07）
      await ctx.db.batch([
        ...shift,
        ...(full && !shift.length ? [ctx.db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(course.maxpos + 1, full.id)] : []),
        ctx.db.prepare("INSERT INTO lessons (id, course_id, position, title, sharer, sharer_rank, sharer_title, duration_minutes, media_type, event_date, auto_cover, kind, is_speaker, is_summary, brand_id, brand_ids, categories, in_sheet) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'demo', ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, courseId, insertAt, title || (kind === "section" ? "" : "主講人"), sharer, sharerRank, sharerTitle, eventDate, 0, kind, speaker ? 1 : 0, summaryNew ? 1 : 0, blockBrands[0] ?? null, blockBrands.join(","), kind === "section" ? blockCats(body.categories) : "", kind === "section" && body.inSheet === false ? 0 : 1),
        // 新教材勾主題／總結：取消同一個區塊其他教材的（每個區塊一個；要在新增之後才知道它在哪個區塊）。
        ...(speaker ? [clearThemeInBlock(ctx.db, courseId, id)] : []),
        ...(summaryNew ? [clearSummaryInBlock(ctx.db, courseId, id)] : []),
        audit(ctx.db, admin.sub, "lesson.create", "lesson", id, `${kind}:${title}`),
      ]);
      if (kind !== "section") await import("../core/sharers.ts").then((m) => m.fillLessonRanks(ctx.db, ctx.env, [id])).catch(() => 0); // 沒填獎銜：寫入分享者當下的獎銜（杜杜龍 2026-12-11）
      if (kind !== "section") await notifyNewContent(ctx, courseId, "教材");
      return courseDetail(ctx, courseId);
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/full-version$/,
    async (ctx, [courseId]) => {
      // 勾選「完整版影片」：在教材最後新增一列；章節都用同一支影片時自動帶入（秒數留空＝播整支）。已存在就直接回傳。
      const admin = await requireCourseManager(ctx, courseId);
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE id = ?").bind(courseId).first())) return fail(404, "not_found", "找不到這門課程");
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM lessons WHERE course_id = ? AND is_full = 1").bind(courseId).first())) {
        const chapters = await ctx.db
          .prepare("SELECT media_type, media_ref, duration_minutes FROM lessons WHERE course_id = ? AND kind <> 'section' AND is_full = 0 ORDER BY position")
          .bind(courseId)
          .all<{ media_type: MediaType; media_ref: string | null; duration_minutes: number }>();
        const withMedia = chapters.results.filter((l) => l.media_ref && l.media_type !== "demo");
        const same = withMedia.length > 0 && withMedia.every((l) => l.media_type === withMedia[0]!.media_type && l.media_ref === withMedia[0]!.media_ref);
        const maxpos = (await ctx.db.prepare("SELECT COALESCE(MAX(position), 0) AS p FROM lessons WHERE course_id = ?").bind(courseId).first<{ p: number }>())?.p ?? 0;
        const id = `${courseId}-${randomId(6)}`;
        await ctx.db.batch([
          ctx.db
            .prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind, is_full) VALUES (?, ?, ?, '完整版影片', ?, ?, ?, 'material', 1)")
            .bind(id, courseId, maxpos + 1, same ? withMedia.reduce((n, l) => n + l.duration_minutes, 0) : 0, same ? withMedia[0]!.media_type : "demo", same ? withMedia[0]!.media_ref : null),
          audit(ctx.db, admin.sub, "lesson.create", "lesson", id, "material:完整版影片"),
        ]);
      }
      return courseDetail(ctx, courseId);
    },
  ],
  [
    "POST",
    /^\/admin\/lessons\/([\w-]+)\/duplicate$/,
    async (ctx, [id]) => {
      // 複製一堂（章節或教材）：插在原本那堂後面。影片來源（YouTube／Mux）用同一支；音檔是這堂自己的檔案，不共用（複製後請重新上傳）。
      const admin = await requireLessonManager(ctx, id);
      const l = await ctx.db
        .prepare("SELECT course_id, position, title, sharer, sharer_rank, sharer_title, extra_sharers, duration_minutes, media_type, media_ref, start_seconds, end_seconds, event_date, auto_cover, kind, is_full FROM lessons WHERE id = ?")
        .bind(id)
        .first<{ course_id: string; position: number; title: string; sharer: string; sharer_rank: string; sharer_title: string; extra_sharers: string; duration_minutes: number; media_type: MediaType; media_ref: string | null; start_seconds: number | null; end_seconds: number | null; event_date: string | null; auto_cover: number; kind: string; is_full: number }>();
      if (!l) return fail(404, "not_found", "找不到這一堂");
      if (l.is_full === 1) fail(400, "full_version", "完整版影片不能複製");
      const audio = l.media_type === "audio";
      const newId = `${l.course_id}-${randomId(6)}`;
      const after = await ctx.db.prepare("SELECT id, position FROM lessons WHERE course_id = ? AND position > ? ORDER BY position DESC").bind(l.course_id, l.position).all<{ id: string; position: number }>();
      await ctx.db.batch([
        // 後面的往後挪一格（由大到小，避開 UNIQUE(course_id, position)），再把複製的放在原本那堂的下一格。
        ...after.results.map((r) => ctx.db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(r.position + 1, r.id)),
        ctx.db
          .prepare("INSERT INTO lessons (id, course_id, position, title, sharer, sharer_rank, sharer_title, extra_sharers, duration_minutes, media_type, media_ref, start_seconds, end_seconds, event_date, auto_cover, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(newId, l.course_id, l.position + 1, `${l.title}（複製）`.slice(0, 120), l.sharer, l.sharer_rank, l.sharer_title, l.extra_sharers, audio ? 0 : l.duration_minutes, audio ? "demo" : l.media_type, audio ? null : l.media_ref, audio ? null : l.start_seconds, audio ? null : l.end_seconds, l.event_date, l.auto_cover, l.kind),
        audit(ctx.db, admin.sub, "lesson.duplicate", "lesson", newId, id),
      ]);
      if (ctx.url.searchParams.get("lite") === "1") return { id: newId }; // 畫面已即時更新，不必回整份課程資料（比較快）
      return courseDetail(ctx, l.course_id);
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/lessons\/order$/,
    async (ctx, [courseId]) => {
      const admin = await requireCourseManager(ctx, courseId);
      const body = await readJson<{ ids?: unknown }>(ctx.req);
      const given = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
      // 傳進來的 ids 必須剛好是這門課全部的教材與區塊標題（不含完整版影片）；排好後放回原本佔用的順位。
      const current = await ctx.db.prepare("SELECT id, kind, position FROM lessons WHERE course_id = ? AND is_full = 0").bind(courseId).all<{ id: string; kind: string; position: number }>();
      const byId = new Map(current.results.map((r) => [r.id, r]));
      // 連結區塊（品牌資訊卡）裡的項目屬於來源清單：它們彼此的先後順序換到來源清單（放回它們原本佔用的順位），其餘項目照一般規則。
      const ids = given.filter((i) => byId.has(i));
      const foreign = given.filter((i) => !byId.has(i));
      const foreignStmts: D1PreparedStatement[] = [];
      if (foreign.length) {
        const rows: { id: string; course_id: string; position: number }[] = [];
        for (let i = 0; i < foreign.length; i += 90) {
          const part = foreign.slice(i, i + 90); // 一道指令最多 100 個參數，分批查
          const r = await ctx.db
            .prepare(`SELECT id, course_id, position FROM lessons WHERE id IN (${part.map(() => "?").join(",")}) AND course_id IN (SELECT s.course_id FROM lessons k JOIN lessons s ON s.id = k.link_block_id WHERE k.course_id = ?)`)
            .bind(...part, courseId)
            .all<{ id: string; course_id: string; position: number }>();
          rows.push(...r.results);
        }
        if (rows.length !== new Set(foreign).size) fail(400, "invalid_order", "順序不正確，請重新整理後再試");
        const per = new Map<string, string[]>();
        for (const id of foreign) per.set(rows.find((r) => r.id === id)!.course_id, [...(per.get(rows.find((r) => r.id === id)!.course_id) ?? []), id]);
        for (const [, list] of per) {
          const slots = rows.filter((r) => list.includes(r.id)).map((r) => r.position).sort((x, y) => x - y);
          foreignStmts.push(...negate(ctx.db, list), ...list.map((id, i) => ctx.db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(slots[i]!, id)));
        }
      }
      if (ids.length) {
        // 套裝課程（杜杜龍 2026-11-19）：章節也可以放進區塊，所以傳進全部項目（章節、區塊、教材）時當成同一組一起排序。
        // 分類區域標題（section）和教材（material）同一組一起排序。
        const grp = (_k: string | undefined) => "all"; // 教材與區塊標題同一組一起排序（章節已統一成教材，杜杜龍 2026-12-11）
        const first = byId.get(ids[0]!)!;
        const group = current.results.filter((r) => grp(r.kind) === grp(first.kind));
        if (ids.length !== group.length || new Set(ids).size !== ids.length || ids.some((i) => grp(byId.get(i)?.kind) !== grp(first.kind))) fail(400, "invalid_order", "順序不正確，請重新整理後再試");
        const slots = group.map((r) => r.position).sort((x, y) => x - y);
        // 先移到負數避開 UNIQUE(course_id, position)，再寫入新順序。
        await ctx.db.batch([
          ...negate(ctx.db, ids),
          ...ids.map((id, i) => ctx.db.prepare("UPDATE lessons SET position = ? WHERE id = ?").bind(slots[i]!, id)),
          ...foreignStmts,
          audit(ctx.db, admin.sub, "lesson.reorder", "course", courseId),
        ]);
      } else if (foreignStmts.length) await ctx.db.batch([...foreignStmts, audit(ctx.db, admin.sub, "lesson.reorder", "course", courseId)]);
      else fail(400, "invalid_order", "順序不正確，請重新整理後再試");
      // 使用者手動調整過順序：這張卡的「同步 YouTube 清單」從此不再自動重排，只把新影片放進去（杜杜龍 2026-11-20）。
      await ctx.db.prepare("UPDATE youtube_syncs SET sort_locked = 1 WHERE course_id = ?").bind(courseId).run();
      if (ctx.url.searchParams.get("lite") === "1") return { ok: true };
      return courseDetail(ctx, courseId);
    },
  ],
];
