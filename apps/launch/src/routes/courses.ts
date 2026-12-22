/** 行動大學 API 路由：課程：課程頁、教材、留言、分類品牌、系列（杜杜龍 2026-11-27 從 api.ts 拆出；順序會影響比對，同一檔內照原本順序）。 */
import type { SeriesArt, SeriesSetting } from "../contract.ts";
import { autoFrameSecond } from "../contract.ts";
import { autoSharerInfo, nameKey, pickSharerFace, sharerFaces, sharerNameHints, type SharerFace } from "../core/sharers.ts";
import { canModerateCourse, commentNotices, commenter, findMentions, parseMentions } from "../core/comments.ts";
import { netHash } from "../usage.ts";
import { audit } from "../core/base.ts";
import { parseExtraSharers } from "../core/course-fields.ts";
import { itemIconType } from "../link-rules.ts";
import { loadFileSettings } from "../material-files.ts";
import { audioUrl } from "../media.ts";
import { lessonCaptions, loadMediaTr } from "../core/media-tr.ts";
import { muxPlaybackUrl, muxThumbUrl } from "../mux.ts";
import { extraSharersView, MB, bumpView, canWatch, cancelOrder, courseDetail, fail, grantAchievements, iso, keywordChoices, lessonOf, listComments, listCourses, loadBrands, notifyEach, adminSubs, openFreeCourse, parseCoverRect, pubUrl, randomId, ranks, readJson, requireCourseForComments, requireMember, resumePoint, text } from "../api-core.ts";
import type { Handler } from "../api-core.ts";

export const coursesRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/courses$/, async (ctx) => listCourses(ctx, false)],
  [
    "GET",
    /^\/courses\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 已報名／學習過但被隱藏的恢復顯示；與讀取課程同時進行（課程頁的資料不受這兩個欄位影響）。
      const [, detail] = await Promise.all([openFreeCourse(ctx, id!).catch(() => undefined), courseDetail(ctx, id!)]);
      return detail;
    },
  ],
  [
    "POST",
    /^\/courses\/([\w-]+)\/hide-learning$/,
    async (ctx, [courseId]) => {
      const s = requireMember(ctx);
      const c = await ctx.db.prepare("SELECT price_twd FROM courses WHERE id = ?").bind(courseId).first<{ price_twd: number }>();
      if (!c) return fail(404, "not_found", "找不到這門課程");
      const enrolled = await ctx.db.prepare("SELECT 1 AS ok FROM enrollments WHERE member_sub = ? AND course_id = ?").bind(s.sub, courseId).first();
      if (enrolled) {
        if (c.price_twd !== 0) fail(403, "paid_course", "付費課程不能從學習中隱藏");
        await ctx.db.prepare("UPDATE enrollments SET hidden = 1 WHERE member_sub = ? AND course_id = ?").bind(s.sub, courseId).run();
      } else {
        // 沒報名、只是播放過的課程（管理員或公開課程）：隱藏播放紀錄那一筆。
        const r = await ctx.db.prepare("UPDATE learning_started SET hidden = 1 WHERE member_sub = ? AND course_id = ?").bind(s.sub, courseId).run();
        if (r.meta?.changes === 0) return c.price_twd !== 0 ? fail(403, "paid_course", "付費課程不能從學習中隱藏") : fail(404, "not_enrolled", "這門課程不在你的學習中");
      }
      return { ok: true };
    },
  ],
  [
    // 教材觀看次數（杜杜龍 2026-12-22）：課程頁播放一支教材超過 1%（和「學習中」同一個門檻）算一次，訪客也算；
    // 前端每次進頁面同一支只送一次。和短影音看滿 3 秒加在同一個數字（page_views kind='lesson'），短影音頭像右邊「觀看」顯示它。
    "POST",
    /^\/lesson-views\/([\w-]+)$/,
    async (ctx, [lessonId]) => {
      const ok = await ctx.db.prepare("SELECT 1 AS x FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ? AND l.kind <> 'section' AND c.status = 'published'").bind(lessonId).first();
      if (!ok) fail(404, "not_found", "找不到這個教材");
      return { total: await bumpView(ctx.db, "lesson", lessonId!) };
    },
  ],
  [
    "POST",
    /^\/courses\/([\w-]+)\/lessons\/([\w-]+)\/started$/,
    async (ctx, [courseId, lessonId]) => {
      const s = requireMember(ctx);
      courseId = (await lessonOf(ctx, courseId, lessonId)).course_id; // 找不到章節時會丟錯；連結區塊的項目換成真正所屬的清單
      if (!(await canWatch(ctx, courseId))) fail(403, "not_enrolled", "請先報名並通過審核");
      // 播放超過 1%：納入學習中（已被隱藏的也恢復顯示）。
      await ctx.db
        .prepare("INSERT INTO learning_started (member_sub, course_id) VALUES (?, ?) ON CONFLICT(member_sub, course_id) DO UPDATE SET hidden = 0")
        .bind(s.sub, courseId)
        .run();
      await ctx.db.prepare("UPDATE enrollments SET hidden = 0 WHERE member_sub = ? AND course_id = ? AND hidden = 1").bind(s.sub, courseId).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/courses\/([\w-]+)\/lessons\/([\w-]+)\/watch$/,
    async (ctx, [courseId, lessonId]) => {
      const s = requireMember(ctx);
      const body = await readJson<{ ratio?: unknown; position?: unknown }>(ctx.req);
      const ratio = Number(body.ratio);
      if (!Number.isFinite(ratio) || ratio < 0) fail(400, "invalid_ratio", "播放進度不正確");
      const pos = Number(body.position);
      const position = Number.isFinite(pos) && pos >= 0 && pos < 24 * 3600 ? Math.round(pos * 10) / 10 : null;
      courseId = (await lessonOf(ctx, courseId, lessonId)).course_id; // 找不到章節時會丟錯；連結區塊的項目換成真正所屬的清單
      if (!(await canWatch(ctx, courseId))) fail(403, "not_enrolled", "請先報名並通過審核");
      // 只會往前（取最大值），不會因為倒轉重看而退步。
      await ctx.db
        // ratio 只會往前（取最大值）；position_sec 是「最後播放到哪」（續播用，倒轉重看也照實記錄）。
        .prepare("INSERT INTO lesson_watch (member_sub, lesson_id, course_id, ratio, position_sec) VALUES (?, ?, ?, ?, ?) ON CONFLICT(member_sub, lesson_id) DO UPDATE SET ratio = MAX(ratio, excluded.ratio), position_sec = COALESCE(excluded.position_sec, position_sec), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
        .bind(s.sub, lessonId, courseId, Math.min(1, ratio), position)
        .run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/courses\/([\w-]+)\/lessons\/([\w-]+)\/captions$/,
    async (ctx, [courseId, lessonId]) => {
      // CC 字幕（杜杜龍 2026-12-16）：逐字稿的時間軸；看得到這一堂的人才拿得到。
      const lesson = await lessonOf(ctx, courseId, lessonId);
      if (!(await canWatch(ctx, lesson.course_id))) fail(ctx.session ? 403 : 401, ctx.session ? "not_enrolled" : "unauthenticated", ctx.session ? "請先報名並通過審核" : "請先登入");
      return lessonCaptions(ctx.db, lessonId);
    },
  ],
  [
    "POST",
    /^\/courses\/([\w-]+)\/lessons\/([\w-]+)\/complete$/,
    async (ctx, [courseId, lessonId]) => {
      const s = requireMember(ctx);
      courseId = (await lessonOf(ctx, courseId, lessonId)).course_id; // 找不到章節時會丟錯；連結區塊的項目換成真正所屬的清單
      if (!(await canWatch(ctx, courseId))) fail(403, "not_enrolled", "請先報名並通過審核");
      await ctx.db
        .prepare("INSERT OR IGNORE INTO lesson_progress (member_sub, lesson_id, course_id) VALUES (?, ?, ?)")
        .bind(s.sub, lessonId, courseId)
        .run();
      // 達成徽章條件就通知本人（失敗不影響進度記錄）。
      await grantAchievements(ctx, s.sub).catch(() => undefined);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/courses\/([\w-]+)\/lessons\/([\w-]+)\/playback$/,
    async (ctx, [courseId, lessonId]) => {
      const lesson = await lessonOf(ctx, courseId, lessonId);
      courseId = lesson.course_id;
      if (!(await canWatch(ctx, courseId))) fail(ctx.session ? 403 : 401, ctx.session ? "not_enrolled" : "unauthenticated", ctx.session ? "請先報名並通過審核" : "請先登入");
      // 續播記憶（杜杜龍 2026-11-17）：還沒看完的這一堂，從上次播放到的秒數接著播（離起點不到 5 秒、離結尾不到 10 秒就從頭）。
      const resumeAt = await resumePoint(ctx, lessonId, lesson.start_seconds ?? 0, lesson.end_seconds);
      const seg = { start: lesson.start_seconds, end: lesson.end_seconds, ...(resumeAt != null ? { resumeAt } : {}) };
      if (lesson.media_type === "youtube" && lesson.media_ref) {
        // 縮小畫面時改播聲音檔（杜杜龍 2026-12-16）：這支影片有永久保存的聲音檔就附上網址，播放器縮小時無縫改用它出聲（見 docs/rules/line-locker.md）。
        const kept = await ctx.db.prepare("SELECT r2_key FROM yt_audio_files WHERE video_id = ?").bind(lesson.media_ref).first<{ r2_key: string }>().catch(() => null);
        const bgAudio = kept?.r2_key && (await loadMediaTr(ctx.db)).bgAudio ? await audioUrl(ctx.env, kept.r2_key, 24 * 3600) : null;
        return { kind: "youtube", videoId: lesson.media_ref, ...(bgAudio ? { bgAudio } : {}), ...seg };
      }
      if (lesson.media_type === "mux" && lesson.media_ref) {
        const url = await muxPlaybackUrl(ctx.env, lesson.media_ref, ctx.url.searchParams.get("preview") === "1" ? 3600 : undefined, ctx.url.searchParams.get("preview") === "1");
        if (!url) fail(503, "media_not_ready", "影片授權服務尚未設定，請稍後再試");
        return { kind: "hls", url, ...seg };
      }
      if (lesson.media_type === "audio" && lesson.media_ref) {
        const url = await audioUrl(ctx.env, lesson.media_ref);
        if (!url) fail(503, "media_not_ready", "音檔服務尚未設定，請稍後再試");
        return { kind: "audio", url, ...seg };
      }
      // 示範影片已永久移除（杜杜龍 2026-12-11）：沒有影片的教材（連結、檔案）不再播放任何替代影片。
      return fail(404, "no_media", "這個教材沒有影片，請點教材開啟連結");
    },
  ],
  [
    "GET",
    /^\/courses\/([\w-]+)\/lessons\/([\w-]+)\/thumb$/,
    async (ctx, [courseId, lessonId]) => {
      // 通知欄封面（杜杜龍 2026-12-04）：和播放同一個權限（要能看這堂），回傳指定秒數（?time=）的 Mux 縮圖網址（秒數簽進 JWT）。
      const lesson = await lessonOf(ctx, courseId, lessonId);
      if (!(await canWatch(ctx, lesson.course_id))) fail(ctx.session ? 403 : 401, ctx.session ? "not_enrolled" : "unauthenticated", ctx.session ? "請先報名並通過審核" : "請先登入");
      if (lesson.media_type !== "mux" || !lesson.media_ref) return { url: null };
      return { url: await muxThumbUrl(ctx.env, lesson.media_ref, Number(ctx.url.searchParams.get("time")) || 0) };
    },
  ],
  [
    "GET",
    /^\/courses\/([\w-]+)\/mux-thumbs$/,
    async (ctx, [courseId]) => {
      // 「縮圖」分頁的教材列縮圖（杜杜龍 2026-12-05）：這門課所有 Mux 影片教材的縮圖網址（簽名、取影片起始秒數附近的畫面），一次回傳，不必每列各問一次。
      // 和播放同一個權限（要能看這門課）；沒有權限、金鑰未設定回空。
      if (!(await canWatch(ctx, courseId!, { soft: true }))) return { urls: {} };
      const { results } = await ctx.db
        .prepare("SELECT id, media_ref, start_seconds, end_seconds, thumb_second FROM lessons WHERE course_id = ? AND media_type = 'mux' AND media_ref IS NOT NULL AND cover_key IS NULL AND poster_key IS NULL AND frame_key IS NULL LIMIT 300")
        .bind(courseId)
        .all<{ id: string; media_ref: string; start_seconds: number | null; end_seconds: number | null; thumb_second: number | null }>();
      const urls: Record<string, string> = {};
      await Promise.all(
        results.map(async (r) => {
          const u = await muxThumbUrl(ctx.env, r.media_ref, r.thumb_second ?? autoFrameSecond(r.start_seconds, r.end_seconds)); // 封面三個順位（杜杜龍 2026-12-10）：你指定的那一格＞開始時間＋20 秒（contract 的 autoFrameSecond）；已存好固定縮圖的（frame_key，lesson-frames.ts）不再另外簽，直接用 coverUrl
          if (u) urls[r.id] = u;
        }),
      );
      return { urls };
    },
  ],
  [
    "GET",
    /^\/center-materials$/,
    async (ctx) => {
      // 中心頁「清單」分頁（杜杜龍 2026-11-21）：把指定這批課程裡「所有教材」（章節與其他教材，不含區塊標題與完整版影片）攤平成一份清單。
      // 只回標題、日期、分享者與類型圖示（公開資料）；連結與檔案網址不在這裡，點下去進該課程頁，由課程頁依權限處理。
      const ids = [...new Set((ctx.url.searchParams.get("ids") ?? "").split(",").map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)))].slice(0, 300);
      if (!ids.length) return { items: [] };
      const rankMap = await ranks(ctx.db);
      const me = ctx.session;
      const sub = me?.sub ?? "";
      const scopeSql = !me
        ? "c.view_scope = 'all'"
        : me.role === "admin"
          ? "c.view_scope NOT IN ('link_login', 'link_guest')"
          : `(c.view_scope IN ('all', 'members'${me.hglobal ? ", 'hglobal'" : ""}${me.center ? ", 'center'" : ""}) OR (c.view_scope NOT IN ('link_login', 'link_guest') AND c.id IN (SELECT course_id FROM enrollments WHERE member_sub = ?)))`;
      // 連同區塊標題一起讀（依課程、順序）：區塊底下的教材帶 block 名稱，畫面用「區塊或課程名稱」分組。
      const { results } = await ctx.db
        .prepare(
          `SELECT l.id AS id, l.course_id AS courseId, c.title AS courseTitle, c.series AS series, l.position AS position, l.title AS title, l.kind AS kind, l.sharer AS sharer, l.sharer_rank AS sharerRank, l.sharer_title AS sharerTitle, l.extra_sharers AS extra, c.show_lesson_dates AS showDates, COALESCE(l.event_date, c.event_start) AS eventDate, l.media_type AS mediaType, l.open_new AS openNew, l.duration_minutes AS minutes, (l.media_type <> 'demo' AND l.media_ref IS NOT NULL) AS playable,
            ((l.media_type <> 'demo' AND l.media_ref IS NOT NULL) OR l.duration_minutes > 0 OR EXISTS (SELECT 1 FROM lesson_attachments a WHERE a.lesson_id = l.id AND a.kind IN ('link', 'file'))) AS ok,
            (SELECT a.att_type FROM lesson_attachments a WHERE a.lesson_id = l.id AND a.kind IN ('link', 'file') ORDER BY a.created_at LIMIT 1) AS attType,
            (SELECT COUNT(*) FROM lesson_extras x WHERE x.lesson_id = l.id) AS extras,
            (CASE WHEN l.kind = 'section' THEN (SELECT b.no FROM block_share_nos b WHERE b.course_id = l.course_id AND b.block_id = l.id) END) AS blockNo
           FROM lessons l JOIN courses c ON c.id = l.course_id
           WHERE c.status = 'published' AND c.id IN (${ids.map(() => "?").join(",")}) AND ${scopeSql} AND l.is_full = 0
           ORDER BY l.course_id, l.position`,
        )
        .bind(...ids, ...(me && me.role !== "admin" ? [sub] : []))
        .all<{ id: string; courseId: string; courseTitle: string; series: string; position: number; title: string; kind: string; sharer: string; sharerRank: string; sharerTitle: string; extra: string; showDates: number; eventDate: string | null; mediaType: string; openNew: number | null; minutes: number | null; playable: number; ok: number; attType: string | null; extras: number; blockNo: number | null }>();
      // 分享者大頭照（杜杜龍 2026-12-09：中心頁「重播」也和課程頁一樣用大頭照當播放圖示）。
      const [auto, faces] = await Promise.all([
        autoSharerInfo(ctx.db, ctx.env, results.flatMap((r) => [r.sharer, ...parseExtraSharers(r.extra).map((x) => x.name)]).filter(Boolean)).catch(() => new Map<string, { rankName: string; title: string; linked?: boolean; legal?: string }>()),
        sharerFaces(ctx.db, results.flatMap((r) => [r.sharer, ...parseExtraSharers(r.extra).map((x) => x.name)]).filter(Boolean)).catch(() => new Map<string, SharerFace>()),
      ]);
      const items: object[] = [];
      let curCourse = "";
      let block: string | null = null;
      let blockId: string | null = null;
      let blockNo: number | null = null; // 區塊永久編號（分享網址 ?b=數字；杜杜龍 2026-12-12）
      for (const r of results) {
        if (r.courseId !== curCourse) {
          curCourse = r.courseId;
          block = null;
          blockId = null;
          blockNo = null;
        }
        if (r.kind === "section") {
          block = r.title;
          blockId = r.id;
          blockNo = r.blockNo ?? null;
          continue;
        }
        if (!r.ok) continue;
        const icon = itemIconType((r.attType ?? undefined) as never, r.mediaType, true);
        items.push({
          id: r.id,
          courseId: r.courseId,
          courseTitle: r.courseTitle,
          series: r.series, // 分享文字的第一段（杜杜龍 2026-12-12）
          block,
          blockId,
          ...(blockNo ? { blockNo } : {}),
          title: r.title,
          kind: r.kind,
          ...(r.playable ? { playable: true } : {}), // 有影音來源：點了直接播放（章節與教材已統一，杜杜龍 2026-12-11）
          sharer: r.sharer,
          sharerShown: auto.get(nameKey(r.sharer.trim()))?.legal || undefined, // 非會員上台者的真實姓名（杜杜龍 2026-12-10）
          // 已綁定會員的分享者：沒手動填獎銜／職稱就自動用中央會員資料（手動優先）。
          sharerRankName: rankMap.get(r.sharerRank)?.name || auto.get(nameKey(r.sharer.trim()))?.rankName || "",
          sharerTitle: ((a) => (a?.linked ? a.title : r.sharerTitle || a?.title || ""))(auto.get(nameKey(r.sharer.trim()))), // 已綁定會員一律顯示會員資料的職稱（杜杜龍 2026-12-10）
          extraSharers: extraSharersView(r.extra, rankMap).map((x) => ((a) => ({ ...x, title: a?.linked ? a.title : x.title || a?.title || "", ...(a?.legal ? { shown: a.legal } : {}), rankName: x.rankName || a?.rankName || "" }))(auto.get(nameKey(x.name.trim())))), // 獎銜空白＝跟著會員最新獎銜；職稱空白＝用這個人資料上的職稱（杜杜龍 2026-12-13）
          ...(pickSharerFace([{ name: r.sharer }, ...parseExtraSharers(r.extra)], faces) ?? {}), // 多位分享者：依名單順序輪播
          showLessonDates: r.showDates === 1,
          eventDate: r.eventDate,
          minutes: r.minutes ?? 0,
          ...(icon ? { iconType: icon } : {}),
          // 「檔案」分類（杜杜龍 2026-12-08，與課程頁 Lesson.openNew 同一個判斷）：勾了「開新視窗下載」的檔案／連結教材，只放在「檔案」分頁。
          ...(r.kind !== "section" && r.attType === "amway_learn" ? { amway: true } : {}), // 「安麗行動大學」分類（杜杜龍 2026-12-11）
          ...(r.kind !== "section" && r.attType && r.attType !== "amway_learn" && (r.openNew === null ? !["youtube", "vimeo"].includes(r.attType) : r.openNew === 1) ? { download: true } : {}),
          // 教材附件數（杜杜龍 2026-12-10）：帶了附件的教材也列進「附件」分頁（網址不在這裡，點下去進課程頁）。
          ...(r.extras ? { extras: r.extras } : {}),
        });
      }
      return { items };
    },
  ],
  // 全部課程的「分類」下拉：與「關鍵字管理」的分類清單同步（含目前沒有課程使用的分類）。
  ["GET", /^\/categories$/, async (ctx) => keywordChoices(ctx, "category", null)],
  // 品牌清單（杜杜龍 2026-11-18）：選品牌與篩選用，只回有上傳 logo 的品牌。
  ["GET", /^\/brands$/, async (ctx) => (await loadBrands(ctx.db)).map((b) => ({ id: b.id, name: b.name }))],
  [
    "POST",
    /^\/courses\/([\w-]+)\/cancel-registration$/,
    async (ctx, [courseId]) => {
      // 從課程頁取消：找出自己這門課可取消的報名。
      const s = requireMember(ctx);
      const row = await ctx.db
        .prepare("SELECT o.id FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.member_sub = ? AND i.course_id = ? AND (o.status = 'pending' OR (o.status = 'opened' AND (o.pay_method = 'free' OR o.join_method = 'invite'))) LIMIT 1")
        .bind(s.sub, courseId)
        .first<{ id: string }>();
      if (!row) return fail(409, "not_cancellable", "找不到可以取消的報名（已繳費開通的報名請聯絡報名窗口）");
      return cancelOrder(ctx, row.id);
    },
  ],
  ["GET", /^\/courses\/([\w-]+)\/comments$/, async (ctx, [id]) => listComments(ctx, id)],
  [
    "POST",
    /^\/courses\/([\w-]+)\/comments$/,
    async (ctx, [courseId]) => {
      // 會員、訪客都可以留言，不需審查（杜杜龍 2026-12-10）；訪客用瀏覽器記住的訪客編號＋自己填的稱呼。
      await requireCourseForComments(ctx, courseId);
      const input = await readJson<{ body?: unknown; parentId?: unknown; lessonId?: unknown; guestName?: unknown }>(ctx.req);
      const s = commenter(ctx, input.guestName);
      const body = text(input.body, 500) || fail(400, "empty", "請輸入留言內容");
      const since = iso(new Date(Date.now() - 600_000));
      // 頻率限制：同一個人 10 分鐘最多 10 則；訪客另外限制同一個網路 10 分鐘最多 10 則（換訪客編號也算同一個網路，防洗版）。
      const net = s.guest ? await netHash(ctx.req.headers.get("cf-connecting-ip") ?? "") : null;
      const recent = await ctx.db.prepare("SELECT COUNT(*) AS n FROM course_comments WHERE (member_sub = ? OR (? IS NOT NULL AND net_hash = ?)) AND created_at > ?").bind(s.sub, net, net, since).first<{ n: number }>();
      if ((recent?.n ?? 0) >= 10) fail(429, "too_many", "留言太頻繁了，請稍後再試");
      // 回覆（杜杜龍 2026-12-10）：只有一層，回覆「回覆」時掛在同一則主留言底下；通知被回覆的那個人。
      let parentId: string | null = null;
      let replyTo: string | null = null;
      if (typeof input.parentId === "string" && input.parentId) {
        const p = await ctx.db.prepare("SELECT id, parent_id, member_sub FROM course_comments WHERE id = ? AND course_id = ?").bind(input.parentId, courseId).first<{ id: string; parent_id: string | null; member_sub: string }>();
        if (!p) fail(404, "not_found", "要回覆的留言已經不存在");
        parentId = p!.parent_id ?? p!.id;
        replyTo = p!.member_sub;
      }
      // 附上的影片（杜杜龍 2026-12-10）：留言當下正在播放或暫停的那一堂；不是這門課的（或是區塊）就不存，留言照常送出。
      const [lessonRow, mentions] = await Promise.all([
        // 清單卡「連結進來的區塊」裡的教材屬於別門課（杜杜龍 2026-12-10）：那門課有上架就可以附上。
        typeof input.lessonId === "string" && input.lessonId ? ctx.db.prepare("SELECT l.id FROM lessons l JOIN courses k ON k.id = l.course_id WHERE l.id = ? AND l.kind != 'section' AND (l.course_id = ? OR k.status <> 'draft')").bind(input.lessonId, courseId).first<{ id: string }>() : null,
        findMentions(ctx.db, body),
      ]);
      const lessonId = lessonRow?.id ?? null;
      const id = crypto.randomUUID();
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO course_comments (id, course_id, member_sub, member_name, body, created_at, parent_id, mentions, lesson_id, net_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, courseId, s.sub, s.name, body, iso(), parentId, JSON.stringify(mentions), lessonId, net),
        ...(await commentNotices(ctx.db, s, { courseId, commentId: id, body, mentions, replyTo })),
      ]);
      return listComments(ctx, courseId);
    },
  ],
  [
    "DELETE",
    /^\/comments\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 刪除：本人（訪客＝同一個瀏覽器），或這門課主辦中心的中心卡管理員、超級管理員（杜杜龍 2026-12-10）；主留言刪除時底下的回覆一起刪。
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT course_id, member_sub FROM course_comments WHERE id = ?").bind(id).first<{ course_id: string; member_sub: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      const own = c.member_sub === s.sub;
      if (!own && !(await canModerateCourse(ctx, c.course_id))) fail(403, "forbidden", "只能刪除自己的留言");
      await ctx.db.batch([
        ctx.db.prepare("DELETE FROM comment_likes WHERE comment_id IN (SELECT id FROM course_comments WHERE id = ? OR parent_id = ?)").bind(id, id),
        ctx.db.prepare("DELETE FROM course_comments WHERE id = ? OR parent_id = ?").bind(id, id),
        ...(own ? [] : [audit(ctx.db, s.sub, "comment.delete", "comment", id)]),
      ]);
      return { ok: true };
    },
  ],
  [
    "PATCH",
    /^\/comments\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 編輯自己的留言（杜杜龍 2026-12-10）：只有本人（訪客＝同一個瀏覽器）；新加的 @ 標記才通知。
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT course_id, member_sub, member_name, mentions FROM course_comments WHERE id = ?").bind(id).first<{ course_id: string; member_sub: string; member_name: string; mentions: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.member_sub !== s.sub) fail(403, "forbidden", "只能編輯自己的留言");
      const body = text((await readJson<{ body?: unknown }>(ctx.req)).body, 500) || fail(400, "empty", "請輸入留言內容");
      const mentions = await findMentions(ctx.db, body);
      await ctx.db.batch([
        ctx.db.prepare("UPDATE course_comments SET body = ?, mentions = ?, edited_at = ? WHERE id = ?").bind(body, JSON.stringify(mentions), iso(), id),
        ...(await commentNotices(ctx.db, { ...s, name: s.guest ? c!.member_name : s.name }, { courseId: c!.course_id, commentId: id, body, mentions, before: parseMentions(c!.mentions) })),
      ]);
      return listComments(ctx, c.course_id);
    },
  ],
  [
    "GET",
    /^\/comments\/mention-hints$/,
    async (ctx) => {
      // 留言的 @ 標記選單（杜杜龍 2026-12-10）：資料庫裡的分享者名字（已綁定會員的排前面，被標記的人會收到通知）；訪客也可以用（留言板全面開放）。
      const q = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 20);
      return sharerNameHints(ctx.db, ctx.env, q);
    },
  ],
  [
    "POST",
    /^\/comments\/([\w-]+)\/like$/,
    async (ctx, [id]) => {
      // 留言按讚（杜杜龍 2026-12-10）：會員、訪客都可以；body.like＝true 按讚、false 收回（重複按不會重複算）。回傳最新的讚數。
      const s = commenter(ctx);
      const c = await ctx.db.prepare("SELECT course_id FROM course_comments WHERE id = ? AND status = 'visible'").bind(id).first<{ course_id: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      await requireCourseForComments(ctx, c.course_id);
      const like = (await readJson<{ like?: unknown }>(ctx.req)).like !== false;
      await (like
        ? ctx.db.prepare("INSERT OR IGNORE INTO comment_likes (comment_id, liker_sub) VALUES (?, ?)").bind(id, s.sub)
        : ctx.db.prepare("DELETE FROM comment_likes WHERE comment_id = ? AND liker_sub = ?").bind(id, s.sub)
      ).run();
      const n = await ctx.db.prepare("SELECT COUNT(*) AS n FROM comment_likes WHERE comment_id = ?").bind(id).first<{ n: number }>();
      return { liked: like, likes: n?.n ?? 0 };
    },
  ],
  [
    "POST",
    /^\/comments\/([\w-]+)\/report$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const c = await ctx.db.prepare("SELECT c.member_sub, c.body, k.title FROM course_comments c JOIN courses k ON k.id = c.course_id WHERE c.id = ? AND c.status = 'visible'").bind(id).first<{ member_sub: string; body: string; title: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.member_sub === s.sub) fail(400, "own_comment", "不能檢舉自己的留言");
      const reason = text((await readJson<{ reason?: unknown }>(ctx.req)).reason, 200) ?? "";
      const first = !(await ctx.db.prepare("SELECT 1 AS ok FROM comment_reports WHERE comment_id = ? LIMIT 1").bind(id).first());
      await ctx.db.batch([
        ctx.db.prepare("INSERT OR IGNORE INTO comment_reports (comment_id, reporter_sub, reason) VALUES (?, ?, ?)").bind(id, s.sub, reason),
        // 同一則留言只在第一次被檢舉時通知總部，避免洗版。
        ...(first ? notifyEach(ctx.db, await adminSubs(ctx.db), "task", "有留言被檢舉", `${c.title}：${c.body.slice(0, 60)}`, "/admin/comments") : []),
      ]);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/comments\/([\w-]+)\/block$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const c = await ctx.db.prepare("SELECT member_sub FROM course_comments WHERE id = ?").bind(id).first<{ member_sub: string }>();
      if (!c) return fail(404, "not_found", "找不到這則留言");
      if (c.member_sub === s.sub) fail(400, "own_comment", "不能封鎖自己");
      await ctx.db.prepare("INSERT OR IGNORE INTO comment_blocks (member_sub, blocked_sub) VALUES (?, ?)").bind(s.sub, c.member_sub).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/materials\/([\w-]+)\/ticket$/,
    async (ctx, [attId]) => {
      // 下載教材檔案：先檢查權限（沿用該課程／清單的規則：誰能瀏覽、獎銜、報名、付費審核），通過才發一次性下載連結。
      const s = ctx.session;
      if (!s) return fail(401, "unauthenticated", "請先登入後再下載");
      // 教材本身的檔案（lesson_attachments），或教材附件（lesson_extras，杜杜龍 2026-12-10）。
      const att =
        (await ctx.db.prepare("SELECT id, lesson_id, course_id, name, size, 0 AS extra FROM lesson_attachments WHERE id = ? AND kind = 'file'").bind(attId).first<{ id: string; lesson_id: string; course_id: string; name: string; size: number; extra: number }>()) ??
        (await ctx.db.prepare("SELECT id, lesson_id, course_id, name, size, 1 AS extra FROM lesson_extras WHERE id = ? AND kind = 'file'").bind(attId).first<{ id: string; lesson_id: string; course_id: string; name: string; size: number; extra: number }>());
      if (!att) return fail(404, "not_found", "找不到這個檔案");
      // 權限一律以「課程頁實際給這位會員看到的內容」為準：有拿到下載網址（沒被鎖住）才能下載。
      const detail = await courseDetail(ctx, att.course_id);
      const lesson = detail.lessons.find((l) => l.id === att.lesson_id);
      if (!(att.extra ? lesson?.extras?.some((x) => x.id === att.id && x.url) : lesson?.linkUrl)) return fail(403, "forbidden", "你目前沒有下載這個檔案的權限（可能尚未報名，或獎銜、身分不符）");
      const set = await loadFileSettings(ctx.db);
      // 直接播放（杜杜龍 2026-12-12，附件的影片／音檔點了在上方封面處播放）：同樣先檢查權限，但不算下載次數與流量、不記下載紀錄；
      // 連結 3 小時內可以重複讀（播放器拖曳時間軸要一段一段讀），一律在畫面裡播放、不跳下載。編號以「pl-」開頭和一次性下載連結區分。
      if ((await readJson<{ play?: boolean }>(ctx.req).catch(() => ({}) as { play?: boolean })).play) {
        const pid = `pl-${randomId(16)}${randomId(16)}`;
        await ctx.db.prepare("INSERT INTO download_tickets (id, att_id, member_sub, member_name, expires_at) VALUES (?, ?, ?, ?, ?)").bind(pid, att.id, s.sub, s.name.slice(0, 60), iso(new Date(Date.now() + 3 * 3600_000))).run();
        return { url: `${ctx.url.origin}/api/v2/media/dl?t=${pid}`, name: att.name };
      }
      if (s.role !== "admin" && (set.dailyDownloads > 0 || set.dailyDownloadMb > 0)) {
        const use = await ctx.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM material_downloads WHERE member_sub = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')").bind(s.sub).first<{ n: number; bytes: number }>();
        if (set.dailyDownloads > 0 && (use?.n ?? 0) >= set.dailyDownloads) return fail(429, "download_limit", "你今天下載的次數已達上限，請明天再試");
        if (set.dailyDownloadMb > 0 && (use?.bytes ?? 0) + att.size > set.dailyDownloadMb * MB) return fail(429, "download_limit", "你今天下載的流量已達上限，請明天再試");
      }
      const id = `${randomId(16)}${randomId(16)}`;
      await ctx.db.batch([
        ctx.db.prepare("DELETE FROM download_tickets WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')"),
        ctx.db.prepare("INSERT INTO download_tickets (id, att_id, member_sub, member_name, expires_at) VALUES (?, ?, ?, ?, ?)").bind(id, att.id, s.sub, s.name.slice(0, 60), iso(new Date(Date.now() + set.ticketSec * 1000))),
      ]);
      return { url: `${ctx.url.origin}/api/v2/media/dl?t=${id}`, name: att.name };
    },
  ],
  [
    "GET",
    /^\/series-settings$/,
    async (ctx) => {
      const { results } = await ctx.db.prepare("SELECT series, title, show_in_all, sheet_title, sheet_order, sheet_strip, child_url_mode, guidance_unit, host_unit FROM series_settings").all<{ series: string; title: string; show_in_all: number; sheet_title: string; sheet_order: string; sheet_strip: string; child_url_mode: string; guidance_unit: string; host_unit: string }>();
      return results.map((r): SeriesSetting => ({ series: r.series, title: r.title, showInAll: r.show_in_all === 1, sheetTitle: (["number", "year", "month", "name"] as const).find((x) => x === r.sheet_title) ?? "date", sheetOrder: r.sheet_order === "asc" ? "asc" : r.sheet_order === "manual" ? "manual" : "desc", sheetStrip: r.sheet_strip, childUrl: r.child_url_mode === "year" || r.child_url_mode === "month" || r.child_url_mode === "day" ? r.child_url_mode : "number", guidanceUnit: r.guidance_unit, hostUnit: r.host_unit }));
    },
  ],
  [
    "GET",
    /^\/series-art$/,
    async (ctx): Promise<SeriesArt[]> => {
      const { results } = await ctx.db
        .prepare("SELECT series, edm_key, art_version, cover_key, cover_rect, edm_view_y FROM series_art ORDER BY series")
        .all<{ series: string; edm_key: string; art_version: number; cover_key: string | null; cover_rect: string | null; edm_view_y: number }>();
      return results.map((r) => ({
        series: r.series,
        edmUrl: pubUrl(r.edm_key, r.art_version),
        coverUrl: r.cover_key ? pubUrl(r.cover_key, r.art_version) : null,
        coverRect: parseCoverRect(r.cover_rect),
        edmViewY: r.edm_view_y,
      }));
    },
  ],
  [
    "POST",
    /^\/course-views$/,
    async (ctx) => {
      // 從課程連結直接進入課程頁，也算進「該課程主辦中心封面」與「所屬系列封面」的點閱（杜杜龍 2026-11-17：不分訪客、可重複、重新整理就 +1）。
      const body = await readJson<{ courseId?: unknown }>(ctx.req);
      const id = typeof body.courseId === "string" ? body.courseId.slice(0, 40) : "";
      const row = id ? await ctx.db.prepare("SELECT host_center_key AS hk, series FROM courses WHERE id = ? AND status = 'published'").bind(id).first<{ hk: string | null; series: string }>() : null;
      if (!row) return { ok: false };
      if (row.hk) await bumpView(ctx.db, "center", row.hk);
      if (row.series?.trim()) await bumpView(ctx.db, "series", row.series.trim());
      // 有登入：記下這位會員最近一次打開這門課的時間（「學習中」依最近一次開啟排序，杜杜龍 2026-12-10）。
      if (ctx.session) await ctx.db.prepare("INSERT INTO course_opens (member_sub, course_id) VALUES (?, ?) ON CONFLICT(member_sub, course_id) DO UPDATE SET opened_at = excluded.opened_at").bind(ctx.session.sub, id).run();
      // 課程／清單自己頁面的點閱（封面統一顯示；杜杜龍 2026-11-18）。
      return { ok: true, total: await bumpView(ctx.db, "course", id) };
    },
  ],
  [
    "POST",
    /^\/series-views$/,
    async (ctx) => {
      // 系列頁點閱計數：每進入一次就 +1（與中心頁相同規則，訪客也算）；回傳累計次數。
      const body = await readJson<{ series?: unknown }>(ctx.req);
      const name = typeof body.series === "string" ? body.series.trim().slice(0, 60) : "";
      if (!name) fail(400, "invalid_series", "請指定系列");
      return { total: await bumpView(ctx.db, "series", name) };
    },
  ],
];
