/** 行動大學 API 路由：章節與教材（修改、刪除、檢查、音訊、分享者建議、連結／檔案教材、雲端硬碟匯入）、課程 EDM／封面、教材圖、Mux 截圖（杜杜龍 2026-12-04 從 routes/admin-courses.ts 拆出，在 adminCoursesRoutes 裡原位展開，順序不變）。 */
import { renameForType, shrinkImage, shrinkStored } from "../image-store.ts";
import { LINK_DEFAULT_TITLE, classifyLink, parseHttpsUrl } from "../links.ts";
import { fetchLinkTitle } from "../link-title.ts";
import { libraryItemOfUrl, syncLinkUse } from "../core/files.ts";
import { ImportError, loadFileSettings, openUserDriveFile, streamToR2 } from "../material-files.ts";
import { classifyAnyFile, classifyFile, fileTooBig, FILE_NO_VIDEO, safeFileName } from "../files.ts";
import { loadConfig } from "../ui-config.ts";
import { sniffImage } from "../media.ts";
import { checkMuxPlayback, muxThumbnail } from "../mux.ts";
import { requirePhotoEditor } from "./sharers.ts";
import { MB, attachmentKeys, nameKey, sharerPhotos, audit, cleanTitle, courseDetail, createAudioMaterial, createFileMaterial, dayOrNull, deleteR2Files, fail, iso, managerVia, materialImageOverride, materialSlot, notifyNewContent, pubUrl, randomId, readJson, renumber, requireAdmin, requireCourseArt, requireCourseManager, requireLessonManager, requireMember, requireSuperAdmin, rightsOf, sharerNameHints, sharerProfile, updateLesson, youtubeId } from "../api-core.ts";
import type { Handler } from "../api-core.ts";

/**
 * 課程編輯上傳的教材／附件，上傳完丟進背景佇列收進「檔案下載」（杜杜龍 2026-12-19「我在課程頁傳了一堆影片附件，檔案下載頁面竟然都沒有出現」）。
 * 收的方式＝舊檔盤點（core/files-scan.ts 的 runScan：比對內容指紋、一樣的只收一份、記下哪堂課在用、預設只有管理員看得到）；音檔不收。
 * 佇列沒接到的，10 分鐘排程也會補。延遲 5 秒：同一次連續上傳好幾個檔案時併成一批。
 */
async function queueLibraryScan(ctx: { env: { JOBS?: { send(b: unknown, o?: { delaySeconds?: number }): Promise<unknown> } } }): Promise<void> {
  await ctx.env.JOBS?.send({ type: "file-scan" }, { delaySeconds: 5 }).catch(() => undefined);
}
/** 貼上的是乾淨世界的單一影片就查出它的資料；其他網址回 null。連不上就請他等一下，不存成打不開的教材。 */
const gjForLink = (ctx: Ctx, u: URL): Promise<GjVideo | null> => gjOfUrl(ctx.db, u.toString()).catch(() => fail(502, "ganjing_down", "乾淨世界現在連不上，請稍後再試"));
/** 可以在行動大學播放器播的影片（YouTube、乾淨世界自動判斷，杜杜龍 2026-12-23）；其他連結、乾淨世界設了觀看限制的影片＝null（存成外部連結）。 */
function videoOf(u: URL, gj: GjVideo | null): { type: "youtube" | "mux"; ref: string } | null {
  const yt = youtubeId(u.toString());
  return yt ? { type: "youtube", ref: yt } : gj?.hls ? { type: "mux", ref: gj.id } : null;
}
import type { CoverAiPick, CoverAiStatus, CoverRulesStatus } from "../contract.ts";
import { gjSql, gjWatchUrl, mediaKind } from "../contract/ganjing.ts";
import { gjMinutes, gjOfUrl, type GjVideo } from "../core/ganjing.ts";
import { syncAutoShorts } from "../core/short-rules.ts";
import { AI_MODELS, AiStopped, CLAUDE_MODEL, loadSettings } from "../ai-models.ts";
import type { Ctx } from "../core/base.ts";
import { dropImage } from "../core/image-store.ts";

/** 每個教材最多幾個附件（杜杜龍 2026-12-10）。 */
const EXTRA_MAX = 20;

export const adminLessonRoutes: [string, RegExp, Handler][] = [
  [
    "PATCH",
    /^\/admin\/lessons\/([\w-]+)$/,
    async (ctx, [id]) => updateLesson(ctx, id, await requireLessonManager(ctx, id)),
  ],
  [
    "DELETE",
    /^\/admin\/lessons\/([\w-]+)$/,
    async (ctx, [id]) => {
      const admin = requireAdmin(ctx);
      const lesson = await ctx.db.prepare("SELECT course_id, kind, position FROM lessons WHERE id = ?").bind(id).first<{ course_id: string; kind: string; position: number }>();
      if (!lesson) return fail(404, "not_found", "找不到這個章節");
      // 刪除區塊＝連同區塊裡的教材一起刪（杜杜龍 2026-12-11 回報：只刪了區塊，裡面的教材併到上一個區塊）。
      // 區塊裡的教材＝排在它後面、下一個區塊之前的教材（完整版影片不算，它不屬於任何區塊）。
      const ids = [id];
      if (lesson.kind === "section") {
        const { results } = await ctx.db.prepare("SELECT id, kind, is_full FROM lessons WHERE course_id = ? AND position > ? ORDER BY position").bind(lesson.course_id, lesson.position).all<{ id: string; kind: string; is_full: number }>();
        for (const r of results) {
          if (r.kind === "section") break;
          if (r.is_full !== 1) ids.push(r.id);
        }
      }
      const files: string[] = [];
      const audios: string[] = [];
      for (const one of ids) {
        files.push(...(await attachmentKeys(ctx.db, "lesson_id", one)));
        const extras = await ctx.db.prepare("SELECT r2_key FROM lesson_extras WHERE lesson_id = ? AND r2_key IS NOT NULL").bind(one).all<{ r2_key: string }>().catch(() => ({ results: [] as { r2_key: string }[] }));
        files.push(...extras.results.map((r) => r.r2_key));
        const lart = await ctx.db.prepare("SELECT media_type, media_ref, cover_key, poster_key, photo_key, frame_key FROM lessons WHERE id = ?").bind(one).first<{ media_type: string; media_ref: string | null; cover_key: string | null; poster_key: string | null; photo_key: string | null; frame_key: string | null }>();
        files.push(...[lart?.cover_key, lart?.poster_key, lart?.photo_key, lart?.frame_key].filter((k): k is string => !!k));
        if (lart?.media_type === "audio" && lart.media_ref) audios.push(lart.media_ref);
      }
      await ctx.db.batch([
        ...ids.map((one) => ctx.db.prepare("DELETE FROM lesson_extras WHERE lesson_id = ?").bind(one)),
        ...ids.map((one) => ctx.db.prepare("DELETE FROM lessons WHERE id = ?").bind(one)),
        ...ids.map((one) => audit(ctx.db, admin.sub, "lesson.delete", "lesson", one)),
      ]);
      await renumber(ctx.db, lesson.course_id);
      // 完整版影片可能與章節共用同一個音檔：還有別的章節在用就不刪檔。
      for (const ref of new Set(audios)) {
        const shared = await ctx.db.prepare("SELECT 1 AS ok FROM lessons WHERE media_ref = ? LIMIT 1").bind(ref).first();
        if (!shared) await ctx.env.MEDIA?.delete(ref).catch(() => undefined);
      }
      await deleteR2Files(ctx.env, files); // 附件檔案與封面徹底從儲存空間刪除
      return { ok: true, deleted: ids.length };
    },
  ],
  [
    "GET",
    /^\/admin\/lessons\/([\w-]+)\/check$/,
    async (ctx, [id]) => {
      await requireLessonManager(ctx, id);
      const l = await ctx.db.prepare("SELECT media_type, media_ref FROM lessons WHERE id = ?").bind(id).first<{ media_type: string; media_ref: string | null }>();
      if (!l) return fail(404, "not_found", "找不到這個章節");
      if (mediaKind(l.media_type, l.media_ref) === "mux" && l.media_ref) return checkMuxPlayback(ctx.env, l.media_ref);
      if (l.media_type === "audio" && l.media_ref) {
        const head = await ctx.env.MEDIA?.head(l.media_ref);
        return head ? { ok: true, message: `音檔正常（${Math.round(head.size / 1024 / 1024)} MB）` } : { ok: false, message: "找不到音檔，請重新上傳" };
      }
      return { ok: true, message: "這個來源不需要檢查" };
    },
  ],
  [
    "POST",
    /^\/admin\/lessons\/([\w-]+)\/audio\/start$/,
    async (ctx, [id]) => {
      const admin = await requireLessonManager(ctx, id);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "音檔儲存空間尚未啟用");
      const body = await readJson<{ fileName?: unknown; contentType?: unknown; size?: unknown }>(ctx.req);
      const type = typeof body.contentType === "string" ? body.contentType : "";
      if (!/^audio\/[\w.+-]+$/.test(type)) fail(400, "invalid_audio", "請選擇音訊檔（例如 MP3、M4A）");
      if (typeof body.size !== "number" || body.size <= 0 || body.size > 2 * 1024 ** 3) fail(400, "invalid_size", "音檔大小需小於 2GB");
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM lessons WHERE id = ?").bind(id).first())) fail(404, "not_found", "找不到這個章節");
      const ext = (/\.([a-z0-9]{1,5})$/i.exec(String(body.fileName ?? ""))?.[1] ?? "audio").toLowerCase();
      const key = `audio/${id}/${crypto.randomUUID()}.${ext}`;
      const upload = await bucket.createMultipartUpload(key, { httpMetadata: { contentType: type } });
      await audit(ctx.db, admin.sub, "lesson.audio_upload_start", "lesson", id, key).run();
      return { key, uploadId: upload.uploadId };
    },
  ],
  [
    "PUT",
    /^\/admin\/lessons\/([\w-]+)\/audio\/part$/,
    async (ctx, [id]) => {
      await requireLessonManager(ctx, id);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "音檔儲存空間尚未啟用");
      const key = ctx.url.searchParams.get("key") ?? "";
      const uploadId = ctx.url.searchParams.get("uploadId") ?? "";
      const part = Number(ctx.url.searchParams.get("part"));
      if (!key.startsWith(`audio/${id}/`) || !uploadId || !Number.isInteger(part) || part < 1 || part > 10000) fail(400, "invalid_part", "上傳參數不正確");
      const uploaded = await bucket.resumeMultipartUpload(key, uploadId).uploadPart(part, await ctx.req.arrayBuffer());
      return { partNumber: uploaded.partNumber, etag: uploaded.etag };
    },
  ],
  [
    "POST",
    /^\/admin\/lessons\/([\w-]+)\/audio\/complete$/,
    async (ctx, [id]) => {
      const admin = await requireLessonManager(ctx, id);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "音檔儲存空間尚未啟用");
      const body = await readJson<{ key?: unknown; uploadId?: unknown; parts?: unknown; durationSeconds?: unknown }>(ctx.req);
      const key = typeof body.key === "string" ? body.key : "";
      if (!key.startsWith(`audio/${id}/`) || typeof body.uploadId !== "string" || !Array.isArray(body.parts) || !body.parts.length) fail(400, "invalid_upload", "上傳參數不正確");
      const parts = (body.parts as { partNumber: number; etag: string }[]).map((x) => ({ partNumber: Number(x.partNumber), etag: String(x.etag) }));
      await bucket.resumeMultipartUpload(key, body.uploadId as string).complete(parts);
      const old = await ctx.db.prepare("SELECT media_type, media_ref FROM lessons WHERE id = ?").bind(id).first<{ media_type: string; media_ref: string | null }>();
      const seconds = typeof body.durationSeconds === "number" && body.durationSeconds > 0 ? body.durationSeconds : null;
      await ctx.db.batch([
        ctx.db
          .prepare("UPDATE lessons SET media_type = 'audio', media_ref = ?, start_seconds = NULL, end_seconds = NULL, duration_minutes = COALESCE(?, duration_minutes) WHERE id = ?")
          .bind(key, seconds ? Math.max(1, Math.ceil(seconds / 60)) : null, id),
        audit(ctx.db, admin.sub, "lesson.audio_uploaded", "lesson", id, key),
      ]);
      if (old?.media_type === "audio" && old.media_ref && old.media_ref !== key) await bucket.delete(old.media_ref).catch(() => undefined);
      return { ok: true, key };
    },
  ],
  [
    "GET",
    /^\/admin\/sharer-photo$/,
    async (ctx) => {
      // 人物照片綁定分享者姓名（杜杜龍 2026-12-04）：音檔教材的專屬封面就是這位分享者的人物照；用姓名找最近設定的一張，供其他音檔一鍵沿用。
      const name = (ctx.url.searchParams.get("name") ?? "").trim().slice(0, 60);
      await requirePhotoEditor(ctx, nameKey(name)); // 課程管理者，或分享者本人（杜杜龍 2026-12-07）
      if (!name) return { url: null };
      // 2026-12-07 起先用「分享者與會員綁定」設定的正式人物照，沒有才用最近一堂音檔的封面（sharerPhotos，名字去空白比對）。
      const p = (await sharerPhotos(ctx.db, [nameKey(name)])).get(nameKey(name));
      // urls／official（杜杜龍 2026-12-07）：沒有指定封面的音檔每次從這些照片隨機挑一張，編輯畫面把它們全部列出，避免只看到一張而誤會。
      return { url: p?.url ?? null, photoUrl: p?.photoUrl ?? null, photoCrop: p?.photoCrop ?? null, urls: p?.urls ?? [], official: p?.official ?? false, photo: p ?? null };
    },
  ],
  [
    "GET",
    /^\/admin\/sharer-profile$/,
    async (ctx) => {
      // 點選上台者關連詞後自動帶入獎銜、職稱（杜杜龍 2026-12-10）：權限同姓名建議。
      const s = requireMember(ctx);
      if (s.role !== "admin" && !(await rightsOf(ctx)).any) return fail(403, "forbidden", "只有課程管理者可以使用");
      return sharerProfile(ctx.db, ctx.env, (ctx.url.searchParams.get("name") ?? "").slice(0, 60));
    },
  ],
  [
    "GET",
    /^\/admin\/sharer-names$/,
    async (ctx) => {
      // 分享者姓名打字建議：行動大學裡已經用過的分享者（第 1 位與「其他分享者」）、主講人姓名，加上已綁定會員的分享者名字（去重）。
      // 已綁定的排最前面、其餘用得多的在前（杜杜龍 2026-12-05 回報：已綁定的人打字時不會出現關聯詞——原本漏了其他分享者、主題教材與只有綁定紀錄的名字）。
      const s = requireMember(ctx);
      if (s.role !== "admin" && !(await rightsOf(ctx)).any) return fail(403, "forbidden", "只有課程管理者可以使用");
      const q = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 30);
      return sharerNameHints(ctx.db, ctx.env, q);
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/materials$/,
    async (ctx, [courseId]) => {
      // 新增「其他教材」：只有外部連結與名稱（名稱空白＝自動抓取，抓不到用類型的預設名稱）。教材與連結一次建立。
      const admin = await requireCourseManager(ctx, courseId);
      const body = await readJson<{ url?: unknown; title?: unknown; eventDate?: unknown; appPlayer?: unknown }>(ctx.req);
      const u = parseHttpsUrl(body.url);
      if (!u) return fail(400, "invalid_url", "請輸入 https 開頭的有效網址");
      const lib = await libraryItemOfUrl(ctx.db, u, ctx.url.origin);
      const att = lib ? classifyAnyFile(lib.name).type : classifyLink(u); // 檔案下載的檔案照檔案類型配圖示（杜杜龍 2026-12-21）
      const gj = await gjForLink(ctx, u); // 乾淨世界的影片（杜杜龍 2026-12-23：同一格自動判斷來源）
      const title = cleanTitle(body.title) || cleanTitle(lib?.name) || cleanTitle(gj?.title) || cleanTitle(await fetchLinkTitle(u)) || LINK_DEFAULT_TITLE[classifyLink(u)];
      const itemDate = body.eventDate === undefined ? null : dayOrNull(body.eventDate); // 項目自己的日期（杜杜龍 2026-11-17：素材可單獨設定日期）
      const course = await ctx.db.prepare("SELECT c.is_list, (SELECT COALESCE(MAX(position), 0) FROM lessons WHERE course_id = c.id) AS maxpos FROM courses c WHERE c.id = ?").bind(courseId).first<{ maxpos: number; is_list: number }>();
      if (!course) return fail(404, "not_found", "找不到這門課程");
      const id = `${courseId}-${randomId(6)}`;
      // 清單卡貼 YouTube 影片：存成影片來源，在 App 內原地播放（計入學習進度）；其他連結照常開外部網頁。
      // 「使用行動大學播放器」（杜杜龍 2026-11-24，預設勾選）：沒勾＝存成外部連結，點了開新網頁到 YouTube。
      const yt = body.appPlayer === false ? null : videoOf(u, gj);
      // 「完整版影片」永遠是教材的最後一列：新教材插在它前面，它往後挪一格。
      const slot = await materialSlot(ctx.db, courseId);
      const attId = crypto.randomUUID();
      await ctx.db.batch([
        ...slot.pre,
        ctx.db.prepare("INSERT INTO lessons (id, course_id, position, title, sharer, sharer_rank, sharer_title, duration_minutes, media_type, media_ref, event_date, auto_cover, kind) VALUES (?, ?, ?, ?, '', '', '', ?, ?, ?, ?, 0, 'material')").bind(id, courseId, slot.at, title, gj ? gjMinutes(gj) : 0, yt?.type ?? "demo", yt?.ref ?? null, itemDate ?? gj?.day ?? null),
        ...(yt ? [] : [ctx.db.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, kind, link_url, att_type, created_by) VALUES (?, ?, ?, ?, 'link', ?, ?, ?)").bind(attId, id, courseId, title, gj ? gjWatchUrl(gj.id) : u.toString(), att, admin.sub)]),
        audit(ctx.db, admin.sub, "material.create", "lesson", id, `${classifyLink(u)}:${title}`),
      ]);
      if (!yt) await syncLinkUse(ctx.db, "mlink", id, u, ctx.url.origin, courseId, id);
      if (gj) await syncAutoShorts(ctx.db, courseId).catch(() => undefined); // 乾淨世界的長度當場就知道，短片立刻判斷
      await notifyNewContent(ctx, courseId, "教材");
      return courseDetail(ctx, courseId);
    },
  ],
  [
    "PUT",
    /^\/admin\/lessons\/([\w-]+)\/material$/,
    async (ctx, [id]) => {
      // 修改「其他教材」：名稱與外部連結（連結換了就取代舊的；舊教材的影音、音檔、附件設定不再編輯，保留在系統裡）。
      const admin = await requireLessonManager(ctx, id);
      const lesson = await ctx.db.prepare("SELECT l.course_id, l.kind, l.is_full, l.media_type, l.media_ref, c.is_list FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ?").bind(id).first<{ course_id: string; kind: string; is_full: number; media_type: string; media_ref: string | null; is_list: number }>();
      if (!lesson) return fail(404, "not_found", "找不到這個教材");
      if (lesson.kind !== "material" || lesson.is_full === 1) return fail(400, "not_link_material", "這一列不是外部連結教材");
      const body = await readJson<{ url?: unknown; title?: unknown; eventDate?: unknown; appPlayer?: unknown }>(ctx.req);
      const u = parseHttpsUrl(body.url);
      if (!u) return fail(400, "invalid_url", "請輸入 https 開頭的有效網址");
      const lib = await libraryItemOfUrl(ctx.db, u, ctx.url.origin);
      const att = lib ? classifyAnyFile(lib.name).type : classifyLink(u); // 檔案下載的檔案照檔案類型配圖示（杜杜龍 2026-12-21）
      const gj = await gjForLink(ctx, u); // 乾淨世界的影片（杜杜龍 2026-12-23：同一格自動判斷來源）
      const title = cleanTitle(body.title) || cleanTitle(lib?.name) || cleanTitle(gj?.title) || cleanTitle(await fetchLinkTitle(u)) || LINK_DEFAULT_TITLE[classifyLink(u)];
      // 清單卡：YouTube 影片存成影片來源（App 內播放；同一支影片保留原本的分鐘數與區間），其他連結存成外部連結。
      const yt = body.appPlayer === false ? null : videoOf(u, gj); // 沒勾「使用行動大學播放器」＝存成外部連結（杜杜龍 2026-11-24）
      const sameVideo = !!yt && lesson.media_type === yt.type && lesson.media_ref === yt.ref;
      const wasVideo = lesson.media_type === "youtube" || mediaKind(lesson.media_type, lesson.media_ref) === "ganjing";
      await ctx.db.batch([
        ctx.db.prepare("UPDATE lessons SET title = ? WHERE id = ?").bind(title, id),
        ...(body.eventDate !== undefined ? [ctx.db.prepare("UPDATE lessons SET event_date = ? WHERE id = ?").bind(dayOrNull(body.eventDate), id)] : []),
        ctx.db.prepare("UPDATE lessons SET yt_checked_at = NULL WHERE id = ?").bind(id),
        ...(yt && !sameVideo ? [ctx.db.prepare("UPDATE lessons SET media_type = ?, media_ref = ?, duration_minutes = ?, start_seconds = NULL, end_seconds = NULL WHERE id = ?").bind(yt.type, yt.ref, gj ? gjMinutes(gj) : 0, id)] : []),
        ...(!yt && (wasVideo || gj) ? [ctx.db.prepare("UPDATE lessons SET media_type = 'demo', media_ref = NULL, duration_minutes = ?, start_seconds = NULL, end_seconds = NULL WHERE id = ?").bind(gj ? gjMinutes(gj) : 0, id)] : []),
        ctx.db.prepare("DELETE FROM lesson_attachments WHERE lesson_id = ? AND kind = 'link'").bind(id),
        ...(yt ? [] : [ctx.db.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, kind, link_url, att_type, created_by) VALUES (?, ?, ?, ?, 'link', ?, ?, ?)").bind(crypto.randomUUID(), id, lesson.course_id, title, gj ? gjWatchUrl(gj.id) : u.toString(), att, admin.sub)]),
        audit(ctx.db, admin.sub, "material.update", "lesson", id, `${classifyLink(u)}:${title}`),
      ]);
      await syncLinkUse(ctx.db, "mlink", id, yt ? null : u, ctx.url.origin, lesson.course_id, id);
      if (gj) await syncAutoShorts(ctx.db, lesson.course_id).catch(() => undefined);
      return courseDetail(ctx, lesson.course_id);
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/material-file$/,
    async (ctx, [courseId]) => {
      // 上傳檔案當教材（杜杜龍 2026-11-18；2026-12-12 起所有檔案類型都可以，包含影片＝點了直接下載、不在播放器播放）；單檔上限照儲存空間設定（圖片在瀏覽器已先壓縮）。
      const admin = await requireCourseManager(ctx, courseId);
      const name = (ctx.url.searchParams.get("name") ?? "").trim().slice(0, 120);
      if (!name) return fail(400, "name_required", "找不到檔案名稱");
      const kind = classifyAnyFile(name);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "檔案儲存空間尚未啟用");
      const maxMb = (await loadConfig(ctx.db)).app.fileMaxMb; // 單檔上限可在「儲存空間管理」調整（預設 30MB）
      const maxBytes = maxMb * 1024 * 1024;
      const declared = Number(ctx.req.headers.get("content-length") ?? 0);
      if (declared > maxBytes + 1024) return fail(413, "file_too_large", fileTooBig(maxMb));
      const data = await ctx.req.arrayBuffer();
      if (!data.byteLength) return fail(400, "empty_file", "檔案是空的");
      if (data.byteLength > maxBytes) return fail(413, "file_too_large", fileTooBig(maxMb));
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE id = ?").bind(courseId).first())) return fail(404, "not_found", "找不到這門課程");
      const shrunk = kind.type === "image" ? await shrinkImage(ctx.env, data, kind.ct, "general", false, await materialImageOverride(ctx, courseId)) : { data, type: kind.ct, size: data.byteLength };
      const finalName = kind.type === "image" ? renameForType(name, shrunk.type) : name; // 轉成 JPEG 等格式後，檔名的副檔名跟著換
      const key = `file/${courseId}/${crypto.randomUUID()}/${safeFileName(finalName)}`;
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      const id = await createFileMaterial(ctx, admin, courseId, { name: finalName, key, size: shrunk.size, contentType: shrunk.type, attType: kind.type, audit: "material.file_upload" });
      await queueLibraryScan(ctx); // 上傳完馬上收進「檔案下載」（杜杜龍 2026-12-19）
      return ctx.url.searchParams.get("lite") === "1" ? { id } : courseDetail(ctx, courseId);
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/material-audio$/,
    async (ctx, [courseId]) => {
      // 上傳音檔當教材：先建立教材，再用 /admin/lessons/:id/audio/* 分段上傳（單檔最大 2GB），完成後點擊直接線上播放。
      const admin = await requireCourseManager(ctx, courseId);
      const name = (ctx.url.searchParams.get("name") ?? "").trim().slice(0, 120);
      if (!/\.(m4a|mp3|wav|aac|ogg|oga|opus|flac|weba|amr|aif|aiff|caf)$/i.test(name)) return fail(400, "audio_type_not_allowed", "這不是支援的音檔格式（m4a、mp3、wav、aac、ogg、flac…）");
      return { id: await createAudioMaterial(ctx, admin, courseId, name) };
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/drive-import$/,
    async (ctx, [courseId]) => {
      // 從使用者自己的 Google 雲端硬碟匯入教材（杜杜龍 2026-11-18）：使用者在瀏覽器用 Google Picker 挑檔案並授權一次性的存取權杖，
      // 伺服器用它把那個檔案讀出來、轉存進行動大學的儲存空間（R2）並建立教材。權杖只用這一次，不保存、不寫日誌。
      const admin = await requireCourseManager(ctx, courseId);
      const b = await readJson<{ fileId?: unknown; token?: unknown; progressId?: unknown }>(ctx.req);
      const progressId = typeof b.progressId === "string" && /^[\w-]{8,40}$/.test(b.progressId) ? b.progressId : "";
      const fileId = typeof b.fileId === "string" ? b.fileId : "";
      const token = typeof b.token === "string" ? b.token : "";
      if (!/^[\w-]{8,120}$/.test(fileId) || !/^[\w.~+/=-]{20,4096}$/.test(token)) return fail(400, "bad_request", "資料不正確，請重新選擇檔案");
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "檔案儲存空間尚未啟用");
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE id = ?").bind(courseId).first())) return fail(404, "not_found", "找不到這門課程");
      const set = await loadFileSettings(ctx.db);
      const maxBytes = set.importMaxMb * MB;
      const tooBig = () => fail(413, "file_too_large", fileTooBig(set.importMaxMb));
      try {
        const src = await openUserDriveFile(token, fileId);
        const kind = classifyAnyFile(src.name); // 和本機上傳同一套：所有檔案類型都可以（杜杜龍 2026-12-12）
        if (src.size !== null && src.size > maxBytes) return tooBig();
        const res = await src.open();
        if (res.status === 401) return fail(401, "google_token_invalid", "Google 授權已失效，請重新選擇檔案");
        if (res.status === 403 && src.size === null) return fail(413, "google_export_limit", "這個 Google 檔案太大，無法自動轉檔，請先在 Google 雲端硬碟另存成 PDF 或 Office 檔再選擇");
        if (!res.ok || !res.body) return fail(502, "google_failed", "向 Google 讀取檔案失敗，請稍後再試");
        const key = `file/${courseId}/${crypto.randomUUID()}/${safeFileName(src.name)}`;
        let size: number;
        // 轉存進度：每秒最多寫一次（畫面用 /admin/drive-import/progress 查，顯示進度條）。
        const total = src.size ?? 0;
        let lastReport = 0;
        if (progressId) await ctx.db.batch([ctx.db.prepare("DELETE FROM import_progress WHERE updated_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')"), ctx.db.prepare("INSERT OR REPLACE INTO import_progress (id, member_sub, written, total) VALUES (?, ?, 0, ?)").bind(progressId, admin.sub, total)]);
        try {
          size = await streamToR2(bucket, key, res.body, kind.ct, maxBytes, async (read) => {
            if (!progressId || Date.now() - lastReport < 1000) return;
            lastReport = Date.now();
            await ctx.db.prepare("UPDATE import_progress SET written = ?, updated_at = ? WHERE id = ?").bind(read, iso(), progressId).run();
          });
        } catch (e) {
          if (e instanceof ImportError && e.code === "file_too_large") return tooBig();
          throw e;
        } finally {
          if (progressId) await ctx.db.prepare("DELETE FROM import_progress WHERE id = ?").bind(progressId).run().catch(() => undefined);
        }
        let finalType = kind.ct;
        let finalName = src.name;
        if (kind.type === "image") {
          const done = await shrinkStored(ctx.env, key, kind.ct, "general", await materialImageOverride(ctx, courseId));
          if (done) {
            size = done.size;
            finalType = done.type;
            finalName = renameForType(src.name, done.type);
          }
        }
        const id = await createFileMaterial(ctx, admin, courseId, { name: finalName, key, size, contentType: finalType, attType: kind.type, audit: "material.drive_import" });
        await queueLibraryScan(ctx);
        return { id };
      } catch (e) {
        if (e instanceof ImportError) return fail(e.status, e.code, e.message);
        throw e;
      }
    },
  ],
  [
    "PUT",
    /^\/admin\/courses\/([\w-]+)\/edm$/,
    async (ctx, [id]) => {
      const part = "edm" as const;
      const s = requireMember(ctx);
      await requireCourseArt(ctx, s, id);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      const max = 8 * 1024 * 1024;
      if (!data.byteLength || data.byteLength > max) fail(413, "invalid_size", `圖片大小需在 ${max / 1024 / 1024}MB 以內（上傳時會自動壓縮）`);
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const old = await ctx.db.prepare("SELECT edm_key AS k FROM courses WHERE id = ?").bind(id).first<{ k: string | null }>();
      const key = `${part}/${id}/${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "edm");
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([
        ctx.db.prepare("UPDATE courses SET edm_key = ?, cover_rect = NULL, art_version = art_version + 1 WHERE id = ?").bind(key, id),
        audit(ctx.db, s.sub, "course.edm_upload", "course", id, key),
      ]);
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true, url: pubUrl(key, 0) };
    },
  ],
  [
    "DELETE",
    /^\/admin\/courses\/([\w-]+)\/edm$/,
    async (ctx, [id, _part]) => {
      const s = requireMember(ctx);
      await requireCourseArt(ctx, s, id);
      const old = await ctx.db.prepare("SELECT edm_key AS k FROM courses WHERE id = ?").bind(id).first<{ k: string | null }>();
      await ctx.db.batch([
        ctx.db.prepare("UPDATE courses SET edm_key = NULL, art_version = art_version + 1 WHERE id = ?").bind(id),
        audit(ctx.db, s.sub, "course.edm_remove", "course", id),
      ]);
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/courses\/([\w-]+)\/cover$/,
    async (ctx, [id]) => {
      // 課程清單用的 16:9 封面：管理員在瀏覽器從 EDM 裁切、壓縮後上傳。
      const s = requireMember(ctx);
      await requireCourseArt(ctx, s, id);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 3 * 1024 * 1024) fail(413, "invalid_size", "封面大小需在 3MB 以內（上傳時會自動壓縮）");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const old = await ctx.db.prepare("SELECT cover_key AS k FROM courses WHERE id = ?").bind(id).first<{ k: string | null }>();
      const key = `cover/${id}/${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "general");
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([ctx.db.prepare("UPDATE courses SET cover_key = ?, art_version = art_version + 1 WHERE id = ?").bind(key, id), audit(ctx.db, s.sub, "course.cover_upload", "course", id, key)]);
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true, url: pubUrl(key, 0) };
    },
  ],
  [
    "DELETE",
    /^\/admin\/courses\/([\w-]+)\/cover$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      await requireCourseArt(ctx, s, id);
      const old = await ctx.db.prepare("SELECT cover_key AS k FROM courses WHERE id = ?").bind(id).first<{ k: string | null }>();
      await ctx.db.batch([ctx.db.prepare("UPDATE courses SET cover_key = NULL, art_version = art_version + 1 WHERE id = ?").bind(id), audit(ctx.db, s.sub, "course.cover_remove", "course", id)]);
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/lessons\/([\w-]+)\/art$/,
    async (ctx, [id]) => {
      // 章節封面（課程要先勾選「章節各自設定封面」）：part=cover（橫式 16:9）或 poster（直式）；圖片已在瀏覽器裁切、壓縮。
      const s = requireMember(ctx);
      const part = ctx.url.searchParams.get("part");
      if (part !== "cover" && part !== "poster") return fail(400, "invalid_part", "封面類型不正確");
      const lesson = await ctx.db.prepare("SELECT l.course_id, l.cover_key, l.poster_key, c.chapter_covers, l.kind, l.media_type FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ?").bind(id).first<{ course_id: string; cover_key: string | null; poster_key: string | null; chapter_covers: number; kind: string; media_type: string }>();
      if (!lesson) return fail(404, "not_found", "找不到這個章節");
      await requireCourseArt(ctx, s, lesson.course_id);
      // 影片教材（YouTube、Mux）不必勾「章節各自設定封面」也能自訂封面（杜杜龍 2026-12-08 統一）。
      if (lesson.chapter_covers !== 1 && lesson.kind !== "section" && !["audio", "youtube", "mux"].includes(lesson.media_type ?? "")) fail(409, "chapter_covers_off", "這門課程尚未勾選「章節各自設定封面」");
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 3 * 1024 * 1024) fail(413, "invalid_size", "封面大小需在 3MB 以內（上傳時會自動壓縮）");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const key = `lesson/${id}/${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "general");
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      const col = part === "cover" ? "cover_key" : "poster_key";
      const old = part === "cover" ? lesson.cover_key : lesson.poster_key;
      await ctx.db.batch([ctx.db.prepare(`UPDATE lessons SET ${col} = ?, art_version = art_version + 1 WHERE id = ?`).bind(key, id), audit(ctx.db, s.sub, `lesson.${part}_upload`, "lesson", id, key)]);
      if (old) await dropImage(ctx.env, old);
      return { ok: true, url: pubUrl(key, 0) };
    },
  ],
  [
    "PUT",
    /^\/admin\/lessons\/([\w-]+)\/photo$/,
    async (ctx, [id]) => {
      // 音檔人物照（杜杜龍 2026-12-04）：原始照片保留原始尺寸（2026-12-07 起不縮長邊、但畫質依「設定 › 儲存空間管理」的一般圖片壓縮），另外記錄手動指定的顯示裁切範圍（crop=x,y,w,h，原圖像素）。
      // 內容是空的＝只更新裁切範圍。顯示用的裁切成品另走 /art?part=cover（依設定壓縮）。
      const s = requireMember(ctx);
      const lesson = await ctx.db.prepare("SELECT course_id, media_type, photo_key FROM lessons WHERE id = ?").bind(id).first<{ course_id: string; media_type: string; photo_key: string | null }>();
      if (!lesson) return fail(404, "not_found", "找不到這個教材");
      await requireCourseArt(ctx, s, lesson.course_id);
      if (lesson.media_type !== "audio") return fail(409, "not_audio", "只有音檔教材有人物照");
      const m = (ctx.url.searchParams.get("crop") ?? "").split(",").map(Number);
      const crop = m.length === 4 && m.every((n) => Number.isFinite(n) && n >= 0) && m[2]! > 0 && m[3]! > 0 ? JSON.stringify({ x: Math.round(m[0]!), y: Math.round(m[1]!), w: Math.round(m[2]!), h: Math.round(m[3]!) }) : null;
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength) {
        if (!lesson.photo_key) return fail(409, "no_photo", "還沒有上傳人物照");
        await ctx.db.prepare("UPDATE lessons SET photo_crop = ? WHERE id = ?").bind(crop, id).run();
        return { ok: true };
      }
      if (data.byteLength > 20 * 1024 * 1024) fail(413, "invalid_size", "人物照需在 20MB 以內");
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "photo");
      const key = `lesson/${id}/orig-${crypto.randomUUID()}.${shrunk.type === img.type ? img.ext : "jpg"}`;
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([ctx.db.prepare("UPDATE lessons SET photo_key = ?, photo_crop = ?, art_version = art_version + 1 WHERE id = ?").bind(key, crop, id), audit(ctx.db, s.sub, "lesson.photo_upload", "lesson", id, key)]);
      if (lesson.photo_key) await dropImage(ctx.env, lesson.photo_key);
      return { ok: true, url: pubUrl(key, 0) };
    },
  ],
  [
    "DELETE",
    /^\/admin\/lessons\/([\w-]+)\/art$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const part = ctx.url.searchParams.get("part");
      if (part !== "cover" && part !== "poster") return fail(400, "invalid_part", "封面類型不正確");
      const lesson = await ctx.db.prepare("SELECT course_id, cover_key, poster_key, photo_key FROM lessons WHERE id = ?").bind(id).first<{ course_id: string; cover_key: string | null; poster_key: string | null; photo_key: string | null }>();
      if (!lesson) return fail(404, "not_found", "找不到這個章節");
      await requireCourseArt(ctx, s, lesson.course_id);
      const col = part === "cover" ? "cover_key" : "poster_key";
      const old = part === "cover" ? lesson.cover_key : lesson.poster_key;
      const dropPhoto = part === "cover" && !!lesson.photo_key; // 音檔人物照：移除封面時連原始照片與裁切範圍一起清掉
      await ctx.db.batch([ctx.db.prepare(`UPDATE lessons SET ${col} = NULL, ${dropPhoto ? "photo_key = NULL, photo_crop = NULL, " : ""}art_version = art_version + 1 WHERE id = ?`).bind(id), audit(ctx.db, s.sub, `lesson.${part}_remove`, "lesson", id)]);
      if (old) await dropImage(ctx.env, old);
      if (dropPhoto) await dropImage(ctx.env, lesson.photo_key!);
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/lessons\/([\w-]+)\/thumb-second$/,
    async (ctx, [id]) => {
      // 封面圖秒數（杜杜龍 2026-12-05；2026-12-10 三個順位的第一順位）：記一個數字（秒，可含小數到毫秒）；null＝恢復自動（開始時間＋20 秒，contract 的 autoFrameSecond）。YouTube、Mux 都可以。
      // 存好後在背景擷取那一秒的畫面，存成這支影片的固定縮圖（lesson-frames.ts，杜杜龍 2026-12-10）。
      await requireLessonManager(ctx, id);
      const body = await readJson<{ seconds?: unknown }>(ctx.req);
      const sec = body.seconds === null ? null : Number(body.seconds);
      if (sec !== null && (!Number.isFinite(sec) || sec < 0 || sec > 86400)) return fail(400, "invalid_time", "秒數不正確");
      await ctx.db.prepare("UPDATE lessons SET thumb_second = ? WHERE id = ?").bind(sec === null ? null : Math.round(sec * 1000) / 1000, id).run();
      if (ctx.defer) ctx.defer(import("../lesson-frames.ts").then((m) => m.refreshFrames(ctx.env, { ids: [id] })).catch(() => undefined));
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/admin\/cover-rules$/,
    async (ctx) => {
      // 設定 › 影片封面規則（杜杜龍 2026-12-10：只能看、不能改）：三個順位的說明在畫面上，這裡回各種狀態的數量與抓不到的影片。
      requireSuperAdmin(ctx);
      const { FRAME_WANT: W, FRAME_SEC, parseFail } = await import("../lesson-frames.ts");
      const VIDEO = `(${W}) IS NOT NULL`;
      const FAIL = `substr(frame_src, 1, length(${W}) + 2) = '!' || (${W}) || '#'`; // 「!來源#時間#次數」逐字比對（影片編號的底線不能用 LIKE）
      const [sum, fails] = await Promise.all([
        ctx.db
          .prepare(
            `SELECT COUNT(*) AS total, SUM(media_type = 'youtube') AS youtube, SUM(media_type = 'mux') AS mux, SUM(cover_key IS NOT NULL) AS uploaded, SUM(thumb_second IS NOT NULL) AS picked,
              SUM(frame_key IS NOT NULL AND frame_src = (${W})) AS ready, SUM(COALESCE(${FAIL}, 0)) AS failed, SUM(cover_key IS NULL AND frame_key IS NULL) AS fallback
             FROM lessons WHERE ${VIDEO}`,
          )
          .first<Record<string, number | null>>(),
        ctx.db
          .prepare(`SELECT id, title, course_id, (SELECT title FROM courses WHERE courses.id = lessons.course_id) AS course_title, media_type, ${FRAME_SEC} AS sec, frame_src FROM lessons WHERE ${VIDEO} AND ${FAIL}`)
          .all<{ id: string; title: string; course_id: string; course_title: string | null; media_type: "youtube" | "mux"; sec: number; frame_src: string }>(),
      ]);
      const n = (k: string) => Number(sum?.[k] ?? 0);
      const failedList = fails.results
        .map((r) => {
          const f = parseFail(r.frame_src);
          return { id: r.id, title: r.title, courseId: r.course_id, courseTitle: r.course_title ?? "", mediaType: r.media_type, second: Number(r.sec), tries: f?.n ?? 1, at: f?.at ?? 0 };
        })
        .sort((a, b) => b.at - a.at)
        .slice(0, 50);
      const out: CoverRulesStatus = { total: n("total"), youtube: n("youtube"), mux: n("mux"), uploaded: n("uploaded"), picked: n("picked"), auto: n("total") - n("picked"), ready: n("ready"), failed: n("failed"), waiting: n("total") - n("ready") - n("failed"), fallback: n("fallback"), failedList };
      return out;
    },
  ],
  // ---------- AI 挑封面（杜杜龍 2026-12-21，core/cover-pick.ts） ----------
  [
    "GET",
    /^\/admin\/cover-ai$/,
    async (ctx) => {
      // 設定 › AI 挑封面：設定、進度、最近 30 筆結果（含 5 張候選）。
      requireSuperAdmin(ctx);
      const cp = await import("../core/cover-pick.ts");
      const [settings, ai, les, blob, today, recent] = await Promise.all([
        cp.loadCoverAi(ctx.db),
        loadSettings(ctx.db),
        ctx.db
          .prepare(
            `SELECT COUNT(*) AS total, SUM(p.status = 'done' AND p.basis = ${cp.LESSON_BASIS}) AS done, SUM(p.status = 'fail' AND p.basis = ${cp.LESSON_BASIS}) AS failed,
              (SELECT COUNT(*) FROM lessons l WHERE l.media_type IN ('youtube','mux') AND l.media_ref IS NOT NULL AND l.media_ref <> '' AND NOT ${gjSql("l.")} AND l.kind <> 'section' AND (l.thumb_second IS NOT NULL OR l.cover_key IS NOT NULL)) AS manual
             FROM lessons l LEFT JOIN cover_picks p ON p.target = 'lesson:' || l.id WHERE ${cp.LESSON_ELIGIBLE}`,
          )
          .first<Record<string, number | null>>(),
        ctx.db
          .prepare("SELECT COUNT(*) AS total, SUM(p.status = 'done') AS done, SUM(p.status = 'fail') AS failed FROM (SELECT DISTINCT b.hash FROM locker_items i JOIN file_blobs b ON b.hash = i.blob_hash WHERE i.kind = 'video' AND b.bytes <= ?) h LEFT JOIN cover_picks p ON p.target = 'blob:' || h.hash")
          .bind(cp.VIDEO_COVER_MAX)
          .first<Record<string, number | null>>(),
        cp.pickedToday(ctx.db),
        ctx.db
          .prepare(
            `SELECT p.target, p.status, p.chosen, p.manual, p.at, p.note, p.cands,
               CASE WHEN p.target LIKE 'lesson:%' THEN (SELECT title FROM lessons WHERE id = substr(p.target, 8)) ELSE (SELECT name FROM locker_items WHERE blob_hash = substr(p.target, 6) LIMIT 1) END AS title,
               CASE WHEN p.target LIKE 'lesson:%' THEN (SELECT c.title FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = substr(p.target, 8)) ELSE 'Line儲存櫃／檔案下載' END AS sub
             FROM cover_picks p WHERE p.status IN ('done','fail') ORDER BY p.at DESC LIMIT 30`,
          )
          .all<{ target: string; status: string; chosen: number; manual: number; at: string; note: string; cands: string; title: string | null; sub: string | null }>(),
      ]);
      const n = (r: Record<string, number | null> | null, k: string) => Number(r?.[k] ?? 0);
      const out: CoverAiStatus = {
        settings,
        lessons: { total: n(les, "total"), done: n(les, "done"), failed: n(les, "failed"), waiting: Math.max(0, n(les, "total") - n(les, "done") - n(les, "failed")), manual: n(les, "manual") },
        locker: { total: n(blob, "total"), done: n(blob, "done"), failed: n(blob, "failed"), waiting: Math.max(0, n(blob, "total") - n(blob, "done") - n(blob, "failed")) },
        today,
        claudeModel: ai.mode === "claude" ? (AI_MODELS.find((m) => m.id === CLAUDE_MODEL)?.name ?? CLAUDE_MODEL) : "",
        recent: recent.results.map((r) => ({ target: r.target, title: r.title ?? "（已刪除）", sub: r.sub ?? "", status: r.status, chosen: r.chosen, manual: !!r.manual, at: r.at, note: r.note, cands: cp.parseCands(r.cands).map((c) => ({ ...c, url: pubUrl(c.key, 0) })) })),
      };
      return out;
    },
  ],
  [
    "PUT",
    /^\/admin\/cover-ai$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const { saveCoverAi, loadCoverAi } = await import("../core/cover-pick.ts");
      const { normalizeCoverAi } = await import("../contract.ts");
      await saveCoverAi(ctx.db, normalizeCoverAi(await readJson(ctx.req)));
      await audit(ctx.db, s.sub, "cover_ai_settings", "settings", "cover_ai").run().catch(() => undefined);
      return { ok: true, settings: await loadCoverAi(ctx.db) };
    },
  ],
  [
    "POST",
    /^\/admin\/cover-ai\/run$/,
    async (ctx) => {
      // 立即跑一批（總開關關閉時不跑；照每天上限與 AI 額度）：在這個請求裡跑完再回（最多約 100 秒），畫面顯示結果。
      requireSuperAdmin(ctx);
      const { runCoverAi } = await import("../core/cover-pick.ts");
      return runCoverAi(ctx.env, { limit: 2, budgetMs: 100_000 });
    },
  ],
  [
    "POST",
    /^\/admin\/cover-ai\/reset$/,
    async (ctx) => {
      // 全部重挑：已挑好、失敗的都重新排隊（手動 5 選 1 過的不動）；挑好之前封面維持目前那一張。
      const s = requireSuperAdmin(ctx);
      const { loadCoverAi, COVER_AI_OFF } = await import("../core/cover-pick.ts");
      if (!(await loadCoverAi(ctx.db)).enabled) fail(409, "conflict", COVER_AI_OFF);
      const body = await readJson<{ scope?: string }>(ctx.req);
      const like = body.scope === "lessons" ? "lesson:%" : body.scope === "locker" ? "blob:%" : "%";
      const r = await ctx.db.prepare("UPDATE cover_picks SET basis = '', status = CASE WHEN status = 'fail' THEN '' ELSE status END, tries = 0 WHERE manual = 0 AND status <> 'working' AND target LIKE ?").bind(like).run();
      await audit(ctx.db, s.sub, "cover_ai_reset", "settings", like).run().catch(() => undefined);
      return { ok: true, queued: r.meta?.changes ?? 0 };
    },
  ],
  [
    "GET",
    /^\/cover-ai\/pick$/,
    async (ctx) => {
      // 編輯「5 選 1」：這支影片 AI 挑的候選（教材：這門課的管理者；影片檔：檔案總管管理者）。
      const target = await requireCoverAiEditor(ctx, ctx.url.searchParams.get("target") ?? "");
      const { parseCands, loadCoverAi } = await import("../core/cover-pick.ts");
      const [r, st] = await Promise.all([
        ctx.db.prepare("SELECT status, chosen, manual, at, note, cands FROM cover_picks WHERE target = ?").bind(target).first<{ status: string; chosen: number; manual: number; at: string; note: string; cands: string }>(),
        loadCoverAi(ctx.db),
      ]);
      const out: CoverAiPick = { target, title: "", status: r?.status ?? "", chosen: r?.chosen ?? 0, manual: !!r?.manual, at: r?.at ?? "", note: r?.note ?? "", cands: parseCands(r?.cands).map((c) => ({ ...c, url: pubUrl(c.key, 0) })), off: !st.enabled };
      return out;
    },
  ],
  [
    "PUT",
    /^\/cover-ai\/pick$/,
    async (ctx) => {
      // 選第幾張（0 起算）：馬上換成那一張當封面，記成「手動選過」（之後全部重挑、排程都不會蓋掉；換影片或剪輯時間才會重挑）。
      const body = await readJson<{ target?: string; index?: number }>(ctx.req);
      const target = await requireCoverAiEditor(ctx, String(body.target ?? ""));
      const { parseCands, applyCand } = await import("../core/cover-pick.ts");
      const r = await ctx.db.prepare("SELECT cands FROM cover_picks WHERE target = ?").bind(target).first<{ cands: string }>();
      const cands = parseCands(r?.cands);
      const i = Number(body.index);
      const cand = Number.isInteger(i) ? cands[i] : undefined;
      if (!cand) fail(400, "invalid_request", "找不到這張候選畫面");
      if (!(await applyCand(ctx.env, ctx.db, target, cand!))) fail(409, "conflict", "換不了封面，請再試一次");
      await ctx.db.prepare("UPDATE cover_picks SET chosen = ?, manual = 1 WHERE target = ?").bind(i, target).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/cover-ai\/repick$/,
    async (ctx) => {
      // 重挑這一支（編輯面板、設定頁最近結果）：在這個請求裡挑完再回。
      const body = await readJson<{ target?: string }>(ctx.req);
      const target = await requireCoverAiEditor(ctx, String(body.target ?? ""));
      const cp = await import("../core/cover-pick.ts");
      if (!(await cp.loadCoverAi(ctx.db)).enabled) fail(409, "conflict", cp.COVER_AI_OFF);
      const job = (await cp.jobFor(ctx.db, target)) ?? fail(404, "not_found", "這支影片不能用 AI 挑封面（不是 YouTube／Mux 影片，或影片檔超過 100MB）");
      const shared: { browser?: { close(): Promise<void> } } = {};
      try {
        await ctx.db.prepare("UPDATE cover_picks SET manual = 0 WHERE target = ?").bind(target).run();
        return await cp.pickOne(ctx.env, ctx.db, await cp.loadCoverAi(ctx.db), job, shared);
      } catch (e) {
        if (e instanceof AiStopped) return { ok: false, note: e.message };
        throw e;
      } finally {
        await shared.browser?.close().catch(() => undefined);
      }
    },
  ],
  [
    "GET",
    /^\/admin\/lessons\/([\w-]+)\/yt-frame$/,
    async (ctx, [id]) => {
      // YouTube 影片任一秒的畫面（伺服器端瀏覽器擷取），手機、電腦都能用來設定教材封面（杜杜龍 2026-12-08）。
      await requireLessonManager(ctx, id);
      const l = await ctx.db.prepare("SELECT media_type, media_ref FROM lessons WHERE id = ?").bind(id).first<{ media_type: string; media_ref: string | null }>();
      if (!l || l.media_type !== "youtube" || !l.media_ref) return fail(400, "not_youtube", "這個教材不是 YouTube 影片");
      const t = Number(ctx.url.searchParams.get("time"));
      if (!Number.isFinite(t) || t < 0 || t > 86400) return fail(400, "invalid_time", "時間不正確");
      const { youtubeFrame } = await import("../yt-frame.ts");
      try {
        const bytes = await youtubeFrame(ctx.env, l.media_ref, t);
        return new Response(bytes, { headers: { "content-type": "image/jpeg", "cache-control": "no-store" } });
      } catch (e) {
        return fail(502, "yt_frame_failed", `擷取畫面失敗：${(e as Error).message}`);
      }
    },
  ],
  [
    "GET",
    /^\/admin\/lessons\/([\w-]+)\/mux-frame$/,
    async (ctx, [id]) => {
      // Mux 影片任一秒的截圖（簽名縮圖），讓管理員挑章節封面。只代理圖片，不回傳 Playback ID。
      await requireLessonManager(ctx, id);
      const l = await ctx.db.prepare("SELECT media_type, media_ref FROM lessons WHERE id = ?").bind(id).first<{ media_type: string; media_ref: string | null }>();
      if (!l || mediaKind(l.media_type, l.media_ref) !== "mux" || !l.media_ref) return fail(400, "not_mux", "這個章節不是 Mux 影片");
      const t = Number(ctx.url.searchParams.get("time"));
      if (!Number.isFinite(t) || t < 0 || t > 86400) return fail(400, "invalid_time", "時間不正確");
      const frame = await muxThumbnail(ctx.env, l.media_ref, t);
      if (!frame) return fail(502, "mux_frame_failed", "取得影片截圖失敗，請稍後再試");
      return new Response(frame.bytes, { headers: { "content-type": frame.type, "cache-control": "no-store" } });
    },
  ],
  // ---------- 教材附件（杜杜龍 2026-12-10，lesson_extras）：教材設定面板的「新增附件」，一堂可以有好幾個（上傳檔案或網址），和那堂教材綁定。 ----------
  [
    "POST",
    /^\/admin\/lessons\/([\w-]+)\/extras$/,
    async (ctx, [lessonId]) => {
      // 網址附件：不論什麼類型，前台一律「點了開新網頁」。名稱空白＝自動抓連結標題，抓不到用類型名稱。
      const admin = await requireLessonManager(ctx, lessonId);
      const body = await readJson<{ url?: unknown; name?: unknown }>(ctx.req);
      const u = parseHttpsUrl(body.url);
      if (!u) return fail(400, "invalid_url", "附件網址要以 https:// 開頭");
      const lesson = await ctx.db.prepare("SELECT course_id, (SELECT COUNT(*) FROM lesson_extras WHERE lesson_id = lessons.id) AS n, (SELECT COALESCE(MAX(position), 0) FROM lesson_extras WHERE lesson_id = lessons.id) AS pos FROM lessons WHERE id = ?").bind(lessonId).first<{ course_id: string; n: number; pos: number }>();
      if (!lesson) return fail(404, "not_found", "找不到這個教材");
      if (lesson.n >= EXTRA_MAX) return fail(400, "too_many_extras", `每個教材最多 ${EXTRA_MAX} 個附件`);
      const lib = await libraryItemOfUrl(ctx.db, u, ctx.url.origin);
      // 從「檔案下載」挑的檔案：圖示照檔案類型（PDF、PPT…，和設定頁「附件圖示」同一套），不是一般網頁（杜杜龍 2026-12-21）。
      const att = lib ? classifyAnyFile(lib.name).type : classifyLink(u);
      const name = cleanTitle(body.name) || cleanTitle(lib?.name) || cleanTitle(await fetchLinkTitle(u)) || LINK_DEFAULT_TITLE[classifyLink(u)];
      const id = crypto.randomUUID();
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO lesson_extras (id, lesson_id, course_id, name, kind, link_url, att_type, position, created_by) VALUES (?, ?, ?, ?, 'link', ?, ?, ?, ?)").bind(id, lessonId, lesson.course_id, name, u.toString(), att, lesson.pos + 1, admin.sub),
        audit(ctx.db, admin.sub, "lesson.extra_link", "lesson", lessonId, `${att}:${name}`),
      ]);
      await syncLinkUse(ctx.db, "xlink", id, u, ctx.url.origin, lesson.course_id, lessonId);
      return { id };
    },
  ],
  [
    "POST",
    /^\/admin\/lessons\/([\w-]+)\/extras-file$/,
    async (ctx, [lessonId]) => {
      // 上傳檔案附件：和「上傳檔案當教材」同一套規則（圖片、PDF、Word、PowerPoint、Excel、文字檔；不能是影片；單檔上限照儲存空間設定；圖片先壓縮）。
      const admin = await requireLessonManager(ctx, lessonId);
      const name = (ctx.url.searchParams.get("name") ?? "").trim().slice(0, 120);
      if (!name) return fail(400, "name_required", "找不到檔案名稱");
      const kind = classifyFile(name);
      if (kind === "video") return fail(400, "video_not_allowed", FILE_NO_VIDEO);
      if (!kind) return fail(400, "file_type_not_allowed", "這種檔案格式不支援。可上傳圖片、PDF、Word、PowerPoint、Excel、文字檔；其他格式請上傳到雲端空間後貼連結");
      const lesson = await ctx.db.prepare("SELECT course_id, (SELECT COUNT(*) FROM lesson_extras WHERE lesson_id = lessons.id) AS n, (SELECT COALESCE(MAX(position), 0) FROM lesson_extras WHERE lesson_id = lessons.id) AS pos FROM lessons WHERE id = ?").bind(lessonId).first<{ course_id: string; n: number; pos: number }>();
      if (!lesson) return fail(404, "not_found", "找不到這個教材");
      if (lesson.n >= EXTRA_MAX) return fail(400, "too_many_extras", `每個教材最多 ${EXTRA_MAX} 個附件`);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "檔案儲存空間尚未啟用");
      const maxMb = (await loadConfig(ctx.db)).app.fileMaxMb;
      const maxBytes = maxMb * 1024 * 1024;
      if (Number(ctx.req.headers.get("content-length") ?? 0) > maxBytes + 1024) return fail(413, "file_too_large", fileTooBig(maxMb));
      const data = await ctx.req.arrayBuffer();
      if (!data.byteLength) return fail(400, "empty_file", "檔案是空的");
      if (data.byteLength > maxBytes) return fail(413, "file_too_large", fileTooBig(maxMb));
      const shrunk = kind.type === "image" ? await shrinkImage(ctx.env, data, kind.ct, "general", false, await materialImageOverride(ctx, lesson.course_id)) : { data, type: kind.ct, size: data.byteLength };
      const finalName = kind.type === "image" ? renameForType(name, shrunk.type) : name;
      const key = `file/${lesson.course_id}/${crypto.randomUUID()}/${safeFileName(finalName)}`;
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      const id = crypto.randomUUID();
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO lesson_extras (id, lesson_id, course_id, name, kind, r2_key, att_type, size, content_type, position, created_by) VALUES (?, ?, ?, ?, 'file', ?, ?, ?, ?, ?, ?)").bind(id, lessonId, lesson.course_id, finalName, key, kind.type, shrunk.size, shrunk.type, lesson.pos + 1, admin.sub),
        audit(ctx.db, admin.sub, "lesson.extra_file", "lesson", lessonId, `${kind.type}:${finalName}:${shrunk.size}`),
      ]);
      await queueLibraryScan(ctx); // 上傳完馬上收進「檔案下載」（杜杜龍 2026-12-19）
      return { id };
    },
  ],
  [
    "PATCH",
    /^\/admin\/lesson-extras\/([\w-]+)$/,
    async (ctx, [extraId]) => {
      // 改附件名稱。
      const admin = await managerVia(ctx, "SELECT course_id FROM lesson_extras WHERE id = ?", extraId, "附件");
      const body = await readJson<{ name?: unknown }>(ctx.req);
      let name = cleanTitle(body.name);
      if (!name) return fail(400, "name_required", "請輸入附件名稱");
      // 上傳的檔案：名稱就是下載時的檔名，改名時沒寫副檔名就自動補上原本的（避免下載後打不開）。
      const cur = await ctx.db.prepare("SELECT kind, name FROM lesson_extras WHERE id = ?").bind(extraId).first<{ kind: string; name: string }>();
      const ext = cur?.kind === "file" ? (/\.[a-z0-9]{1,8}$/i.exec(cur.name)?.[0] ?? "") : "";
      if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) name = `${name}${ext}`.slice(0, 120);
      await ctx.db.batch([ctx.db.prepare("UPDATE lesson_extras SET name = ? WHERE id = ?").bind(name, extraId), audit(ctx.db, admin.sub, "lesson.extra_rename", "lesson_extra", extraId, name)]);
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/admin\/lesson-extras\/([\w-]+)$/,
    async (ctx, [extraId]) => {
      // 刪除附件：上傳的檔案一併從儲存空間徹底刪除。
      const admin = await managerVia(ctx, "SELECT course_id FROM lesson_extras WHERE id = ?", extraId, "附件");
      const row = await ctx.db.prepare("SELECT lesson_id, name, r2_key FROM lesson_extras WHERE id = ?").bind(extraId).first<{ lesson_id: string; name: string; r2_key: string | null }>();
      await ctx.db.batch([ctx.db.prepare("DELETE FROM lesson_extras WHERE id = ?").bind(extraId), audit(ctx.db, admin.sub, "lesson.extra_delete", "lesson", row?.lesson_id ?? "", row?.name ?? "")]);
      await deleteR2Files(ctx.env, [row?.r2_key]);
      return { ok: true };
    },
  ],
];

/** AI 挑封面「5 選 1」的權限：教材＝這門課的管理者；影片檔＝檔案總管管理者。 */
async function requireCoverAiEditor(ctx: Ctx, target: string): Promise<string> {
  if (target.startsWith("lesson:")) {
    await requireLessonManager(ctx, target.slice(7));
    return target;
  }
  if (target.startsWith("blob:")) {
    const { requireFileManager } = await import("../core/files.ts");
    await requireFileManager(ctx);
    return target;
  }
  if (target.startsWith("item:")) {
    // Line雲端頻道／檔案總管的一支影片（杜杜龍 2026-12-21：雲頻道的影片也要能在「設定」裡 5 選 1）：
    // 能編輯這個檔案的人（雲頻道主人與共同協作者；檔案總管＝管理員）就能挑；挑的是同一份實體檔案（同一份影片全站共用同一組候選）。
    const it = await ctx.db.prepare("SELECT owner_sub, blob_hash FROM locker_items WHERE id = ?").bind(target.slice(5)).first<{ owner_sub: string; blob_hash: string | null }>();
    if (!it) fail(404, "not_found", "找不到這個檔案");
    const [{ FM_OWNER }, { requireFileManager }] = await Promise.all([import("../contract/files.ts"), import("../core/files.ts")]);
    if (it!.owner_sub === FM_OWNER) await requireFileManager(ctx);
    else {
      const { requireLockerEdit } = await import("../core/locker.ts");
      await requireLockerEdit(ctx, it!.owner_sub);
    }
    if (!it!.blob_hash) fail(400, "invalid_request", "這個檔案不是影片，不能挑封面");
    return `blob:${it!.blob_hash}`;
  }
  return fail(400, "invalid_request", "不認得這支影片");
}
