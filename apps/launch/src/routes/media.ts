/** 行動大學 API 路由：圖片與相簿：封面、相簿、縮圖、短網址、圖片資訊（杜杜龍 2026-11-27 從 api.ts 拆出；順序會影響比對，同一檔內照原本順序）。 */
import { reserveThumb, thumbUsage } from "../thumb-quota.ts";
import { readStoredThumb, saveStoredThumb, thumbStoreKey, transformableInput } from "../thumb-store.ts";
import { renameForType, shrinkImage } from "../image-store.ts";
import { HQ_SLUG, RESERVED_SLUGS, SLUG_RE, urlNameVariants } from "../short-links.ts";
import { type ListUrlItem, THUMB_WIDE_WIDTHS, THUMB_AVATAR_WIDTH } from "../contract.ts";
import { isRecipePrefix, recipeByShortPath } from "../recipes.ts";
import { centerKey } from "../central.ts";
import { LINK_DEFAULT_TITLE, classifyLink, parseHttpsUrl } from "../links.ts";
import { fetchLinkInfo } from "../link-title.ts";
import { gjIdOf, gjWatchUrl, isGjUrl, type VideoSource } from "../contract/ganjing.ts";
import { gjOfUrl, gjPoster } from "../core/ganjing.ts";
import { youtubeId } from "../core/series.ts";
import { loadFileSettings, normalizeFileSettings, saveFileSettings } from "../material-files.ts";
import type { StorageKind } from "../files.ts";
import { isCoverKey, isKeyInUse, listInUseCards, listUnusedCovers, type InUseCard } from "../cover-library.ts";
import { loadConfig } from "../ui-config.ts";
import { SITE_CARD } from "../og.ts";
import { sniffImage, verifyAudioUrl } from "../media.ts";
import { listMuxAssets, MuxApiError } from "../mux.ts";
import { MATERIAL_LIKE_SQL, assertCentralCenters, audit, backfillCourseUrls, fail, iso, keywordKind, keywordText, listShortLinks, pubUrl, randomId, readJson, requireMember, requireSuperAdmin, rightsOf, slugTarget, text, thumbFormat, thumbSig, thumbOutput, thumbTransform, avatarTransform } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { mediaAlbumRoutes } from "./media-albums.ts";

/** 這個寬度有沒有開放縮圖；有的話回傳現成縮圖在雲端儲存的位置（杜杜龍 2026-12-15 縮圖優化）。 */
async function storedThumbKey(ctx: Parameters<Handler>[0], key: string, v: string, w: number): Promise<string | null> {
  const t = (await loadConfig(ctx.db)).app.thumb;
  if (!t.widths.includes(w) && !THUMB_WIDE_WIDTHS.includes(w) && w !== THUMB_AVATAR_WIDTH) return null;
  return thumbStoreKey(key, v, w, thumbSig(t), thumbFormat(t.format));
}

export const mediaRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/list-cover-bgs$/,
    async (ctx) => {
      // 清單文字封面可選的底圖（管理員在「設定 › 清單封面底圖」上傳；所有登入會員都能選）。
      requireMember(ctx);
      const { results } = await ctx.db.prepare("SELECT id, name, image_key, art_version FROM list_cover_bgs ORDER BY sort_order, created_at").all<{ id: string; name: string; image_key: string; art_version: number }>();
      return results.map((r) => ({ id: r.id, name: r.name, url: pubUrl(r.image_key, r.art_version) }));
    },
  ],
  [
    "GET",
    /^\/admin\/list-cover-bgs$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { results } = await ctx.db.prepare("SELECT b.id, b.name, b.image_key, b.art_version, (SELECT COUNT(*) FROM my_lists l WHERE l.cover_bg_id = b.id AND l.cover_mode = 'text') AS used FROM list_cover_bgs b ORDER BY b.sort_order, b.created_at").all<{ id: string; name: string; image_key: string; art_version: number; used: number }>();
      return results.map((r) => ({ id: r.id, name: r.name, url: pubUrl(r.image_key, r.art_version), used: r.used }));
    },
  ],
  [
    "POST",
    /^\/admin\/list-cover-bgs$/,
    async (ctx) => {
      // 上傳一張清單專用封面底圖（原始檔放在請求內容，名稱放網址參數 name）。
      const s = requireSuperAdmin(ctx);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      const max = 8 * 1024 * 1024;
      if (!data.byteLength || data.byteLength > max) fail(413, "invalid_size", `圖片大小需在 ${max / 1024 / 1024}MB 以內`);
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const name = (text(ctx.url.searchParams.get("name"), 30) ?? "").trim() || "未命名底圖";
      const id = `g${randomId(7)}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "general");
      const key = `listbg/${id}/${crypto.randomUUID()}.${renameForType(`x.${img.ext}`, shrunk.type).split(".").pop()}`;
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      const max2 = await ctx.db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM list_cover_bgs").first<{ m: number }>();
      await ctx.db.batch([ctx.db.prepare("INSERT INTO list_cover_bgs (id, name, image_key, sort_order) VALUES (?, ?, ?, ?)").bind(id, name, key, (max2?.m ?? 0) + 1), audit(ctx.db, s.sub, "list_bg.create", "list_cover_bg", id, name)]);
      return { id };
    },
  ],
  [
    "PATCH",
    /^\/admin\/list-cover-bgs\/(g[\w]{4,20})$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ name?: unknown }>(ctx.req);
      const name = text(body.name, 30);
      if (!name) return fail(400, "name_required", "請輸入底圖名稱");
      const r = await ctx.db.prepare("UPDATE list_cover_bgs SET name = ? WHERE id = ?").bind(name, id).run();
      if (r.meta?.changes === 0) return fail(404, "not_found", "找不到這張底圖");
      await audit(ctx.db, s.sub, "list_bg.rename", "list_cover_bg", id, name).run();
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/admin\/list-cover-bgs\/(g[\w]{4,20})$/,
    async (ctx, [id]) => {
      // 刪除底圖：正在用它的文字封面改回純色，檔案一併從雲端儲存刪除。
      const s = requireSuperAdmin(ctx);
      const old = await ctx.db.prepare("SELECT image_key FROM list_cover_bgs WHERE id = ?").bind(id).first<{ image_key: string }>();
      if (!old) return fail(404, "not_found", "找不到這張底圖");
      await ctx.db.batch([ctx.db.prepare("UPDATE my_lists SET cover_bg_id = NULL WHERE cover_bg_id = ?").bind(id), ctx.db.prepare("DELETE FROM list_cover_bgs WHERE id = ?").bind(id), audit(ctx.db, s.sub, "list_bg.delete", "list_cover_bg", id)]);
      await ctx.env.MEDIA?.delete(old.image_key).catch(() => undefined);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/short-links$/,
    async (ctx) => (await ctx.db.prepare("SELECT kind, value, slug FROM short_links ORDER BY kind, slug").all<{ kind: string; value: string; slug: string }>()).results,
  ],
  ...mediaAlbumRoutes,
  [
    "GET",
    /^\/media\/album$/,
    async (ctx) => {
      // 相簿裡的短片（公開，支援 Range，手機播放與拖曳進度條需要）。只服務資料庫裡有的檔案。
      const key = ctx.url.searchParams.get("k") ?? "";
      const bucket = ctx.env.MEDIA;
      if (!bucket || !/^album\/[\w-]+\/[\w.-]+$/.test(key)) return new Response("Not found", { status: 404 });
      if (!(await ctx.db.prepare("SELECT 1 AS ok FROM cover_media WHERE r2_key = ?").bind(key).first())) return new Response("Not found", { status: 404 });
      const head = await bucket.head(key);
      if (!head) return new Response("Not found", { status: 404 });
      const type = head.httpMetadata?.contentType ?? "video/mp4";
      const size = head.size;
      const m = /^bytes=(\d*)-(\d*)$/.exec(ctx.req.headers.get("range") ?? "");
      const base = { "content-type": type, "accept-ranges": "bytes", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" };
      if (m && (m[1] || m[2])) {
        let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
        let end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
        if (!(start <= end) || start >= size) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
        start = Math.max(0, start);
        end = Math.min(size - 1, end);
        const part = await bucket.get(key, { range: { offset: start, length: end - start + 1 } });
        if (!part) return new Response("Not found", { status: 404 });
        return new Response(part.body, { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
      }
      const obj = await bucket.get(key);
      if (!obj) return new Response("Not found", { status: 404 });
      return new Response(obj.body, { headers: { ...base, "content-length": String(size) } });
    },
  ],
  [
    "GET",
    /^\/short-links\/([A-Za-z0-9-]{2,30})\/([A-Za-z0-9-]{1,80})$/,
    async (ctx, [slug, name]) => {
      // 食譜短網址：/icook/001（前綴在「設定 › 分享預設值」；舊前綴也認得）→ 食譜編號。
      const rp = await recipeByShortPath(ctx.db, slug!, name!);
      if (rp) return { recipeId: rp };
      // 課程專屬網址：中心縮寫（或舊的總部 hq）+ 編號（或舊的羅馬拼音別名）→ 課程編號。網址不分大小寫。
      // 素材的第二層網址：系列縮寫 + 素材名稱 → 素材編號（改名前的舊名稱也認得）。
      // 系列與中心的縮寫（含改名前的舊縮寫）一次同時查好（杜杜龍 2026-12-04 健康檢查：以前依序查 4 次資料庫，課程網址要多等）。
      const isHq = slug.toLowerCase() === HQ_SLUG;
      const [curLinks, oldLinks] = isHq
        ? [[], []]
        : await Promise.all([
            ctx.db.prepare("SELECT kind, value FROM short_links WHERE slug = ? COLLATE NOCASE AND kind IN ('series','center')").bind(slug).all<{ kind: string; value: string }>().then((r) => r.results),
            ctx.db.prepare("SELECT kind, value FROM short_link_aliases WHERE slug = ? COLLATE NOCASE AND kind IN ('series','center')").bind(slug).all<{ kind: string; value: string }>().then((r) => r.results),
          ]);
      const targetOf = (kind: string) => curLinks.find((r) => r.kind === kind) ?? oldLinks.find((r) => r.kind === kind) ?? null;
      const serRow = isHq ? null : targetOf("series");
      if (serRow) {
        const m = (await ctx.db.prepare("SELECT id FROM courses WHERE series = ? AND mat_url = ? COLLATE NOCASE").bind(serRow.value, name).first<{ id: string }>()) ?? (await ctx.db.prepare("SELECT course_id AS id FROM material_url_aliases WHERE series = ? AND name = ? COLLATE NOCASE").bind(serRow.value, name).first<{ id: string }>());
        if (m) return { courseId: m.id };
        return fail(404, "not_found", "找不到這個網址");
      }
      const row = isHq ? { value: "" } : targetOf("center");
      const course = row
        ? row.value
          ? await ctx.db.prepare(`SELECT id FROM courses WHERE host_center_key = ? AND url_name COLLATE NOCASE IN (${urlNameVariants(name).map(() => "?").join(",")})`).bind(centerKey(row.value), ...urlNameVariants(name)).first<{ id: string }>()
          : await ctx.db.prepare(`SELECT id FROM courses WHERE host_center_key IS NULL AND url_name COLLATE NOCASE IN (${urlNameVariants(name).map(() => "?").join(",")})`).bind(...urlNameVariants(name)).first<{ id: string }>()
        : null;
      if (course) return { courseId: course.id };
      // 改名前的舊網址（別名）：照樣打得開。
      if (row) {
        const alias = await ctx.db.prepare(`SELECT course_id FROM course_url_aliases WHERE scope = ? AND url_name COLLATE NOCASE IN (${urlNameVariants(name).map(() => "?").join(",")})`).bind(row.value ? centerKey(row.value) : "", ...urlNameVariants(name)).first<{ course_id: string }>();
        if (alias) return { courseId: alias.course_id };
      }
      return fail(404, "not_found", "找不到這個網址");
    },
  ],
  [
    "GET",
    /^\/course-no\/(\d{1,9})$/,
    async (ctx, [no]) => {
      // /course/流水號（沒有系列／中心網址的課程）→ 課程編號。
      const row = await ctx.db.prepare("SELECT id FROM courses WHERE course_no = ?").bind(Number(no)).first<{ id: string }>();
      return row ? { courseId: row.id } : fail(404, "not_found", "找不到這個網址");
    },
  ],
  [
    "GET",
    /^\/short-links\/([A-Za-z0-9-]{2,30})$/,
    async (ctx, [slug]) => {
      const row = await slugTarget(ctx.db, slug);
      return row ?? fail(404, "not_found", "找不到這個短網址");
    },
  ],
  [
    "GET",
    /^\/admin\/link-title$/,
    async (ctx) => {
      // 貼上教材連結時，由伺服器代為讀取網頁標題（瀏覽器直接讀會被網站的跨網域限制擋住）。只有管理者可用，避免被當成公開的網頁代理。
      const s = requireMember(ctx);
      if (s.role !== "admin" && !(await rightsOf(ctx)).any) return fail(403, "forbidden", "只有課程管理者可以使用");
      const u = parseHttpsUrl(ctx.url.searchParams.get("url"));
      if (!u) return fail(400, "invalid_url", "請輸入 https 開頭的有效網址");
      const type = classifyLink(u);
      const gj = isGjUrl(u.href) ? await gjOfUrl(ctx.db, u.href).catch(() => null) : null; // 乾淨世界的影片（杜杜龍 2026-12-23）：讀它的公開資料
      if (gj) return { type, title: gj.title || null, date: gj.day, defaultTitle: LINK_DEFAULT_TITLE[type] };
      const info = await fetchLinkInfo(u, fetch, ctx.env.YOUTUBE_API_KEY);
      return { type, title: info.title, date: info.date, defaultTitle: LINK_DEFAULT_TITLE[type] };
    },
  ],
  [
    "GET",
    /^\/video-source$/,
    // 貼上的影片網址是哪裡的（杜杜龍 2026-12-23「合併一個按鈕，讓他自動判斷網址來源」）：乾淨世界的短網址只有伺服器查得到；會員才能用。不是單一影片回 null。
    async (ctx): Promise<VideoSource | null> => {
      requireMember(ctx);
      const url = (ctx.url.searchParams.get("url") ?? "").trim().slice(0, 500);
      const v = await gjOfUrl(ctx.db, url).catch(() => fail(502, "ganjing_down", "乾淨世界現在連不上，請稍後再試"));
      if (v) return { source: "ganjing", id: v.id, url: gjWatchUrl(v.id), title: v.title, seconds: v.seconds, date: v.day, hls: v.hls, note: v.note };
      const yt = youtubeId(url);
      return yt ? { source: "youtube", id: yt, url: `https://www.youtube.com/watch?v=${yt}`, title: "", seconds: 0, date: null, hls: null, note: null } : null;
    },
  ],
  [
    "GET",
    /^\/gj\/(\w{20,40})\.jpg$/,
    // 乾淨世界影片的封面（我們轉送，網址固定）：清單、短影音、LINE 預覽共用；只有站內查過的影片才有。
    async (ctx, [id]) => (await gjPoster(ctx.db, id!, ctx.url.searchParams.get("og") === "1")) ?? fail(404, "not_found", "沒有封面圖"),
  ],
  [
    "GET",
    /^\/media\/file$/,
    async () =>
      // 舊的教材檔案下載網址（只靠隨機碼保護，連結被轉傳別人也能下載）已停用：一律改走「權限檢查＋一次性下載連結」（/materials/:id/ticket）。
      new Response("這個下載網址已停用。請回到行動大學，在課程頁重新按「下載」。", { status: 410, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } }),
  ],
  [
    "GET",
    /^\/media\/dl$/,
    async (ctx) => {
      // 一次性下載：連結只用一次、約 2 分鐘內有效；用過之後只有「同一個網路、30 分鐘內的續傳」才會放行（手機斷線續傳用），轉傳給別人打開一律失效。
      const gone = (msg: string, status = 410) => new Response(`${msg}\n請回到行動大學重新按「下載」。`, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
      const id = ctx.url.searchParams.get("t") ?? "";
      const t = id.length >= 16 ? await ctx.db.prepare("SELECT id, att_id, member_sub, member_name, expires_at, used_at, used_ip FROM download_tickets WHERE id = ?").bind(id).first<{ id: string; att_id: string; member_sub: string; member_name: string; expires_at: string; used_at: string | null; used_ip: string | null }>() : null;
      if (!t) return gone("下載連結無效或已失效。");
      const ip = ctx.req.headers.get("cf-connecting-ip") ?? "";
      const now = iso();
      let first = false;
      const play = id.startsWith("pl-"); // 直接播放的連結（杜杜龍 2026-12-12）：3 小時內可重複讀、畫面裡播放、不記下載紀錄
      if (play) {
        if (t.expires_at < now) return gone("播放連結已逾時。");
      } else if (t.used_at) {
        const resume = !!ctx.req.headers.get("range") && !!ip && t.used_ip === ip && Date.parse(now) - Date.parse(t.used_at) < 30 * 60_000;
        if (!resume) return gone("下載連結已經使用過，無法再次開啟。");
      } else {
        if (t.expires_at < now) return gone("下載連結已逾時。");
        const claimed = await ctx.db.prepare("UPDATE download_tickets SET used_at = ?, used_ip = ? WHERE id = ? AND used_at IS NULL").bind(now, ip, id).run();
        if (claimed.meta?.changes !== 1) return gone("下載連結已經使用過，無法再次開啟。");
        first = true;
      }
      const att =
        (await ctx.db.prepare("SELECT id, course_id, name, size, r2_key, content_type FROM lesson_attachments WHERE id = ? AND kind = 'file'").bind(t.att_id).first<{ id: string; course_id: string; name: string; size: number; r2_key: string | null; content_type: string }>()) ??
        (await ctx.db.prepare("SELECT id, course_id, name, size, r2_key, content_type FROM lesson_extras WHERE id = ? AND kind = 'file'").bind(t.att_id).first<{ id: string; course_id: string; name: string; size: number; r2_key: string | null; content_type: string }>()); // 教材附件（杜杜龍 2026-12-10）;
      if (!att || !att.r2_key) return gone("檔案已經被刪除。", 404);
      const bucket = ctx.env.MEDIA;
      const head = bucket ? await bucket.head(att.r2_key) : null;
      if (!bucket || !head) return gone("檔案已經不存在。", 404);
      if (first) await ctx.db.prepare("INSERT INTO material_downloads (id, att_id, course_id, member_sub, member_name, name, size) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), att.id, att.course_id, t.member_sub, t.member_name, att.name, att.size).run();
      const headers: Record<string, string> = { "content-disposition": `${play ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(att.name)}`, "cache-control": play ? "private, max-age=10800" : "no-store", "x-content-type-options": "nosniff", "accept-ranges": "bytes", "content-type": att.content_type || head.httpMetadata?.contentType || "application/octet-stream" };
      // 斷線續傳：只放行從某個位置接著下載（bytes=N- 或 bytes=N-M）。
      const m = /^bytes=(\d+)-(\d*)$/.exec(ctx.req.headers.get("range") ?? "");
      if (m) {
        const offset = Number(m[1]);
        const end = Math.min(head.size - 1, m[2] ? Number(m[2]) : head.size - 1);
        if (offset >= head.size || end < offset) return new Response("Range Not Satisfiable", { status: 416, headers: { "content-range": `bytes */${head.size}` } });
        const part = await bucket.get(att.r2_key, { range: { offset, length: end - offset + 1 } });
        if (!part) return gone("檔案已經不存在。", 404);
        return new Response(part.body, { status: 206, headers: { ...headers, "content-range": `bytes ${offset}-${end}/${head.size}`, "content-length": String(end - offset + 1) } });
      }
      const obj = await bucket.get(att.r2_key);
      if (!obj) return gone("檔案已經不存在。", 404);
      return new Response(obj.body, { headers: { ...headers, "content-length": String(head.size) } });
    },
  ],
  [
    "PUT",
    /^\/admin\/files\/settings$/,
    async (ctx) => {
      // 設定 › 儲存空間管理 › 上傳與下載設定（超級管理員）。
      const me = requireSuperAdmin(ctx);
      const next = normalizeFileSettings({ ...(await loadFileSettings(ctx.db)), ...(await readJson<Record<string, unknown>>(ctx.req)) });
      await saveFileSettings(ctx.db, next);
      await audit(ctx.db, me.sub, "files.settings", "files", "1").run();
      return next;
    },
  ],
  [
    "GET",
    /^\/admin\/storage$/,
    async (ctx) => {
      // 儲存空間管理（超級管理員）：各中心已使用的容量與各類型佔比。檔案大小以雲端儲存的實際大小為準，歸屬由資料庫對應。
      requireSuperAdmin(ctx);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "檔案儲存空間尚未啟用");
      const sizes = new Map<string, number>();
      let cursor: string | undefined;
      for (let i = 0; i < 100; i++) {
        const page = await bucket.list({ cursor, limit: 1000 });
        for (const o of page.objects) sizes.set(o.key, o.size);
        if (!page.truncated) break;
        cursor = page.cursor;
      }
      const owners = new Map<string, { owner: string; kind: StorageKind }>();
      const [courses, lessons, atts, centers, series, brands, schedules, albums] = await Promise.all([
        ctx.db.prepare("SELECT id, host_center_key, edm_key, cover_key FROM courses").all<{ id: string; host_center_key: string | null; edm_key: string | null; cover_key: string | null }>(),
        ctx.db.prepare("SELECT l.course_id, l.cover_key, l.poster_key, l.photo_key, l.media_type, l.media_ref FROM lessons l").all<{ course_id: string; cover_key: string | null; poster_key: string | null; photo_key: string | null; media_type: string; media_ref: string | null }>(),
        ctx.db.prepare("SELECT course_id, r2_key, att_type FROM lesson_attachments WHERE r2_key IS NOT NULL UNION ALL SELECT course_id, r2_key, att_type FROM lesson_extras WHERE r2_key IS NOT NULL").all<{ course_id: string; r2_key: string; att_type: string }>(), // 含教材附件（杜杜龍 2026-12-10）
        ctx.db.prepare("SELECT center_key, edm_key, cover_key FROM center_art").all<{ center_key: string; edm_key: string | null; cover_key: string | null }>(),
        ctx.db.prepare("SELECT edm_key, cover_key FROM series_art").all<{ edm_key: string | null; cover_key: string | null }>(),
        ctx.db.prepare("SELECT logo_key, bg_key FROM brand_logos").all<{ logo_key: string | null; bg_key: string | null }>(),
        ctx.db.prepare("SELECT center_key, image_key FROM center_schedules").all<{ center_key: string; image_key: string }>(),
        ctx.db.prepare("SELECT cm.owner_kind, cm.center_key, cm.owner_key, cm.kind, cm.r2_key, cm.poster_key, c.host_center_key AS course_center FROM cover_media cm LEFT JOIN courses c ON cm.owner_kind = 'course' AND c.id = cm.owner_key").all<{ owner_kind: string; center_key: string | null; owner_key: string; kind: string; r2_key: string; poster_key: string | null; course_center: string | null }>(),
      ]);
      const HQ = "寰宇總部";
      const centerOf = new Map(courses.results.map((c) => [c.id, c.host_center_key || HQ]));
      const put = (key: string | null | undefined, owner: string, kind: StorageKind) => key && owners.set(key, { owner, kind });
      for (const c of courses.results) {
        put(c.edm_key, c.host_center_key || HQ, "image");
        put(c.cover_key, c.host_center_key || HQ, "image");
      }
      for (const l of lessons.results) {
        const o = centerOf.get(l.course_id) ?? HQ;
        put(l.cover_key, o, "image");
        put(l.poster_key, o, "image");
        put(l.photo_key, o, "image");
        if (l.media_type === "audio") put(l.media_ref, o, "audio");
      }
      for (const a of atts.results) put(a.r2_key, centerOf.get(a.course_id) ?? HQ, a.att_type === "image" ? "image" : "doc");
      for (const c of centers.results) {
        put(c.edm_key, c.center_key, "image");
        put(c.cover_key, c.center_key, "image");
      }
      for (const x of series.results) {
        put(x.edm_key, HQ, "image");
        put(x.cover_key, HQ, "image");
      }
      for (const x of schedules.results) put(x.image_key, x.center_key, "image");
      for (const x of albums.results) {
        const who = x.owner_kind === "center" ? x.center_key ?? HQ : x.owner_kind === "course" ? x.course_center || HQ : HQ;
        put(x.r2_key, who, x.kind === "video" ? "other" : "image");
        put(x.poster_key, who, "image");
      }
      for (const b of brands.results) {
        put(b.logo_key, HQ, "image");
        put(b.bg_key, HQ, "image");
      }
      const rows = new Map<string, { center: string; total: number; image: number; doc: number; audio: number; other: number }>();
      const totals = { image: 0, doc: 0, audio: 0, other: 0 };
      let total = 0;
      for (const [key, size] of sizes) {
        const o = owners.get(key) ?? { owner: "（沒有歸屬的檔案）", kind: "other" as StorageKind };
        const r = rows.get(o.owner) ?? { center: o.owner, total: 0, image: 0, doc: 0, audio: 0, other: 0 };
        r[o.kind] += size;
        r.total += size;
        rows.set(o.owner, r);
        totals[o.kind] += size;
        total += size;
      }
      return { totalBytes: total, objectCount: sizes.size, byType: totals, byCenter: [...rows.values()].sort((a, b) => b.total - a.total), fileSettings: await loadFileSettings(ctx.db) };
    },
  ],
  [
    "GET",
    /^\/admin\/cover-library$/,
    async (ctx) => {
      // 封面庫（杜杜龍 2026-11-19，超級管理員）：未使用的封面檔＋正在使用中的系列卡／課程卡／清單卡封面（三種分開）。
      requireSuperAdmin(ctx);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const [unused, cards] = await Promise.all([listUnusedCovers(ctx.db, bucket), listInUseCards(ctx.db)]);
      const card = (c: InUseCard) => ({ kind: c.kind, id: c.id, title: c.title, edmUrl: c.edmKey ? pubUrl(c.edmKey, c.version) : null, coverUrl: c.coverKey ? pubUrl(c.coverKey, c.version) : null });
      return { unused: unused.items, unusedTotal: unused.total, series: cards.filter((c) => c.kind === "series").map(card), courses: cards.filter((c) => c.kind === "course").map(card), lists: cards.filter((c) => c.kind === "list").map(card), people: cards.filter((c) => c.kind === "person").map(card) };
    },
  ],
  [
    "GET",
    /^\/admin\/cover-library\/file$/,
    async (ctx) => {
      // 未使用的封面檔的預覽圖（一般的公開圖片網址只服務使用中的檔案，所以另外給超級管理員看）。
      requireSuperAdmin(ctx);
      const key = ctx.url.searchParams.get("k") ?? "";
      if (!isCoverKey(key)) return fail(400, "invalid_key", "檔案名稱不正確");
      const obj = (await ctx.env.MEDIA?.get(key)) ?? fail(404, "not_found", "找不到這個檔案");
      return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
    },
  ],
  [
    "DELETE",
    /^\/admin\/cover-library$/,
    async (ctx) => {
      // 永久刪除一個「未使用」的封面檔：真的從雲端儲存（R2）刪除，無法復原；還在使用中的一律不准刪。
      const s = requireSuperAdmin(ctx);
      const key = ctx.url.searchParams.get("k") ?? "";
      if (!isCoverKey(key)) return fail(400, "invalid_key", "檔案名稱不正確");
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      if (await isKeyInUse(ctx.db, key)) return fail(409, "in_use", "這個封面檔還在使用中，不能刪除");
      await bucket.delete(key);
      await ctx.db.batch([audit(ctx.db, s.sub, "cover_library.delete", "r2", key)]);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/media\/pub$/,
    async (ctx) => {
      // 課程封面與 EDM 是公開圖片（課程列表本來就要顯示；EDM 開放下載）。只服務資料庫裡仍在使用的檔案。
      const key = ctx.url.searchParams.get("k") ?? "";
      const bucket = ctx.env.MEDIA;
      if (!bucket || !/^(edm|cover|series|center|lesson|brand|schedule|album|listbg|listcover|aipick)\/[\w-]+\/[\w.-]+$/.test(key)) return new Response("Not found", { status: 404 });
      // 先查快取（杜杜龍 2026-12-04 健康檢查：封面圖每張都先查 1～3 次資料庫、再讀雲端儲存，正式站一張要 0.6 秒）：
      // 縮圖與原圖第一次產生時都已確認「資料庫仍在使用」才放進快取，之後同一張（網址含版本號）直接從快取回。
      const vq = ctx.url.searchParams.get("v") ?? "";
      const wq = Number(ctx.url.searchParams.get("w"));
      let edgeCache: Cache | null = null;
      try {
        edgeCache = (caches as unknown as { default: Cache }).default;
      } catch {
        edgeCache = null;
      }
      // 分享預覽圖（杜杜龍 2026-12-08 台南中心 LINE 預覽沒有封面）：LINE／Facebook 看不懂 AVIF、WebP，?og=1 一律轉成 JPEG（最寬 1200）。
      const og = ctx.url.searchParams.get("og") === "1";
      const cacheReq = async (): Promise<Request | null> => {
        if (og) return new Request(`${ctx.url.origin}/__og/${encodeURIComponent(key)}?v=${vq}`);
        if (!wq) return new Request(`${ctx.url.origin}/__orig/${encodeURIComponent(key)}?v=${vq}`);
        if (!ctx.env.IMAGES) return null;
        const t = (await loadConfig(ctx.db)).app.thumb;
        if (!t.widths.includes(wq) && !THUMB_WIDE_WIDTHS.includes(wq) && wq !== THUMB_AVATAR_WIDTH) return null;
        // __thumb2：2026-12-15 前 AVIF 不能縮時，原圖被放進同一個快取位置；換新位置讓舊的原圖快取失效。
        return new Request(`${ctx.url.origin}/__thumb2/${encodeURIComponent(key)}?v=${vq}&w=${wq}&s=${thumbSig(t)}&f=${thumbFormat(t.format)}`);
      };
      if (edgeCache) {
        try {
          const ck = await cacheReq();
          const hit = ck ? await edgeCache.match(ck) : undefined;
          if (hit) return new Response(hit.body, hit); // 複製成可修改的回應（快取取出的標頭是唯讀的）
        } catch (e) {
          console.log("pub_cache_failed", e instanceof Error ? e.message : String(e));
        }
      }
      // 現成的縮圖（杜杜龍 2026-12-15 縮圖優化）：每張縮圖第一次做好就存進雲端儲存，之後任何機房、任何人都直接讀這個小檔，
      // 不用再查資料庫、讀原圖、重新縮（存進去之前已確認過資料庫仍在使用）。
      const stored = wq && !og && ctx.env.IMAGES ? await storedThumbKey(ctx, key, vq, wq) : null;
      if (stored) {
        const hit = await readStoredThumb(ctx.env, stored);
        if (hit) {
          const res = new Response(hit.body, { headers: { "content-type": hit.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "x-thumb": "stored" } });
          if (edgeCache) {
            const ck = await cacheReq().catch(() => null);
            if (ck) {
              const put = edgeCache.put(ck, res.clone()).catch(() => undefined);
              if (ctx.defer) ctx.defer(put);
              else await put;
            }
          }
          return res;
        }
      }
      const used = (await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE edm_key = ? OR cover_key = ? UNION SELECT 1 FROM series_art WHERE edm_key = ? OR cover_key = ? UNION SELECT 1 FROM center_art WHERE edm_key = ? OR cover_key = ? UNION SELECT 1 FROM lessons WHERE cover_key = ? OR poster_key = ? OR photo_key = ? OR frame_key = ? UNION SELECT 1 FROM brand_logos WHERE logo_key = ? OR bg_key = ?").bind(key, key, key, key, key, key, key, key, key, key, key, key).first()) ?? (key.startsWith("lesson/sharer/") ? await ctx.db.prepare("SELECT 1 AS ok FROM sharer_photos WHERE photo_key = ? OR cover_key = ?").bind(key, key).first() /* 分享者人物照（2026-12-07）；D1 一個查詢最多 5 段 UNION，不能再接在上面 */ : key.startsWith("aipick/") ? await ctx.db.prepare("SELECT 1 AS ok FROM cover_picks WHERE instr(cands, ?) > 0").bind(JSON.stringify(key)).first() /* AI 挑封面的候選畫面（2026-12-21） */ : key.startsWith("schedule/") ? await ctx.db.prepare("SELECT 1 AS ok FROM center_schedules WHERE image_key = ?").bind(key).first() : key.startsWith("album/") ? await ctx.db.prepare("SELECT 1 AS ok FROM cover_media WHERE r2_key = ? OR poster_key = ?").bind(key, key).first() : key.startsWith("listbg/") ? await ctx.db.prepare("SELECT 1 AS ok FROM list_cover_bgs WHERE image_key = ?").bind(key).first() : key.startsWith("listcover/") ? await ctx.db.prepare("SELECT 1 AS ok FROM my_lists WHERE cover_key = ?").bind(key).first() : null) ?? (await ctx.db.prepare("SELECT 1 AS ok FROM cover_media WHERE r2_key = ? OR poster_key = ?").bind(key, key).first()); // D1 一個查詢最多串 5 個 UNION，課表另外查
      // 雲端儲存偶爾會回「內部錯誤，請再試一次」（2026-12-09 正式站 24 次圖片 500）：等一下再讀一次，還是不行才失敗。
      const obj = used ? await bucket.get(key).catch(async () => (await new Promise((r) => setTimeout(r, 200)), bucket.get(key))) : null;
      if (!obj) return new Response("Not found", { status: 404 });
      // 即時縮圖（杜杜龍 2026-11-20 小範圍試用）：?w=寬度（只接受設定頁勾選的幾種，避免縮圖次數暴增）。
      // 縮不了、超過免費額度或設定有問題，一律回原圖，網站不會壞；錯誤原因記下來給「設定 › Cloudflare即時縮圖」顯示。
      const w = Number(ctx.url.searchParams.get("w"));
      const type = obj.httpMetadata?.contentType ?? "image/jpeg";
      if (og) {
        if (!/^image\/(jpeg|png)$/.test(type) && ctx.env.IMAGES) {
          try {
            const input = await transformableInput(await new Response(obj.body).arrayBuffer(), 1200); // AVIF 也能轉（杜杜龍 2026-12-15）
            if (!input) throw new Error("unsupported_image");
            const src = await ctx.env.IMAGES.input(input.body).transform({ width: 1200, fit: "scale-down" }).output({ format: "image/jpeg", quality: 85 });
            const body = await src.response().arrayBuffer();
            const done = new Response(body, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
            if (edgeCache) await edgeCache.put(new Request(`${ctx.url.origin}/__og/${encodeURIComponent(key)}?v=${vq}`), done.clone()).catch(() => undefined);
            return done;
          } catch (e) {
            console.log("og_jpeg_failed", key, e instanceof Error ? e.message : String(e));
            return new Response(null, { status: 302, headers: { location: `${ctx.url.origin}${SITE_CARD}`, "cache-control": "public, max-age=600" } }); // 轉不了就給網站預覽圖，不給 LINE 看不懂的格式
          }
        }
        const plain = new Response(obj.body, { headers: { "content-type": type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
        if (edgeCache) await edgeCache.put(new Request(`${ctx.url.origin}/__og/${encodeURIComponent(key)}?v=${vq}`), plain.clone()).catch(() => undefined);
        return plain;
      }
      // 看檔案內容判斷真正格式（有些 .avif 其實是 WebP）；真的 AVIF 先在伺服器解開（thumb-store.ts）。GIF 動畫不縮（會變成靜態圖）。
      if (ctx.env.IMAGES && w && /^image\/(jpeg|png|webp|avif)$/.test(type) && obj.size <= 12 * 1024 * 1024) {
       try {
        const t = (await loadConfig(ctx.db)).app.thumb;
        if (t.widths.includes(w) || THUMB_WIDE_WIDTHS.includes(w) || w === THUMB_AVATAR_WIDTH) {
          const fmt = thumbFormat(t.format);
          // 快取（Cache API）出任何問題都當作沒有快取，不能讓整個請求丟出錯誤（錯誤會變成 1101，圖片整片空白）。
          let cacheKey: Request | null = null;
          let cache: Cache | null = null;
          try {
            cacheKey = new Request(`${ctx.url.origin}/__thumb2/${encodeURIComponent(key)}?v=${ctx.url.searchParams.get("v") ?? ""}&w=${w}&s=${thumbSig(t)}&f=${fmt}`);
            cache = (caches as unknown as { default: Cache }).default;
            const hit = await cache.match(cacheKey);
            // 快取取出的回應標頭是唯讀的，後面統一加標頭（cors、server-timing）會丟出例外＝1101、圖片空白；複製成可修改的回應再回傳。
            if (hit) return new Response(hit.body, hit);
          } catch (e) {
            console.log("thumb_cache_failed", e instanceof Error ? e.message : String(e));
            cache = null;
          }
          // 縮圖額度（杜杜龍 2026-11-24）：封面 > 中心 EDM > 其他相簿；這一級到上限就不縮、回原圖（短快取，之後額度恢復或調整再縮）。
          if (!(await reserveThumb(ctx.db, t.quota, key, w).catch(() => true))) {
            return new Response(obj.body, { headers: { "content-type": type, "cache-control": "public, max-age=600", "x-content-type-options": "nosniff", "x-thumb": "quota" } });
          }
          try {
            const input = await transformableInput(await new Response(obj.body).arrayBuffer(), w, t.avif !== false);
            if (!input) throw new Error("unsupported_image");
            const src = await ctx.env.IMAGES.input(input.body).transform(w === THUMB_AVATAR_WIDTH ? avatarTransform(t, w) : thumbTransform(t, w)).output({ format: `image/${fmt}`, ...thumbOutput(t) });
            const body = await src.response().arrayBuffer();
            const done = new Response(body, { headers: { "content-type": `image/${fmt}`, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "x-thumb": `w=${w},f=${fmt},kb=${Math.round(body.byteLength / 1024)},from=${input.real}` } });
            if (cache && cacheKey) await cache.put(cacheKey, done.clone()).catch(() => undefined);
            // 存一份到雲端儲存，之後其他機房第一次來的人也直接拿現成的。
            const saved = saveStoredThumb(ctx.env, thumbStoreKey(key, vq, w, thumbSig(t), fmt), body, `image/${fmt}`);
            if (ctx.defer) ctx.defer(saved);
            else await saved;
            return done;
          } catch (e) {
            const message = String((e as Error).message ?? e).slice(0, 300);
            console.log("thumb_failed", key, w, message);
            await ctx.db.prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES ('thumb_health', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(JSON.stringify({ at: new Date().toISOString(), key, w, message })).run().catch(() => undefined);
            const again = await bucket.get(key);
            if (!again) return new Response("Not found", { status: 404 });
            return new Response(again.body, { headers: { "content-type": again.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff", "x-thumb": "fallback" } });
          }
        }
       } catch (e) {
        // 縮圖流程任何地方出錯（Worker 丟出例外會變成 1101、圖片整片空白）：記下原因、一律回原圖。
        const message = String((e as Error)?.message ?? e).slice(0, 300);
        console.log("thumb_crashed", key, message);
        await ctx.db.prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES ('thumb_health', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(JSON.stringify({ at: new Date().toISOString(), key, w, message })).run().catch(() => undefined);
        const again = await bucket.get(key);
        if (!again) return new Response("Not found", { status: 404 });
        return new Response(again.body, { headers: { "content-type": again.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "public, max-age=300", "x-content-type-options": "nosniff", "x-thumb": "fallback" } });
       }
      }
      const original = new Response(obj.body, {
        headers: { "content-type": obj.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
      });
      // 縮圖網址（?w=）但這張不能縮（AVIF 等格式：Cloudflare 縮圖只有企業方案才吃 AVIF；相簿與封面 2026-12 起多半存 AVIF）也要進快取，
      // 不然每次都要查資料庫＋讀雲端儲存（杜杜龍 2026-12-15 回報第一次開課程頁中心卡縮圖要等快 3 秒）。AVIF 本來就很小，直接給原圖即可。
      if (edgeCache && obj.size <= 20 * 1024 * 1024) {
        try {
          const ck = await cacheReq();
          if (ck) {
            const put = edgeCache.put(ck, original.clone()).catch(() => undefined);
            if (ctx.defer) ctx.defer(put);
            else await put;
          }
        } catch {
          /* 快取失敗就算了，照樣回圖 */
        }
      }
      return original;
    },
  ],
  [
    "GET",
    /^\/admin\/thumb\/usage$/,
    async (ctx) => {
      // 設定 › Cloudflare即時縮圖：本月縮圖用量（各優先等級與各細項的張數、總額度、剩餘額度）。
      requireSuperAdmin(ctx);
      return thumbUsage(ctx.db, (await loadConfig(ctx.db)).app.thumb.quota);
    },
  ],
  [
    "GET",
    /^\/admin\/thumb\/status$/,
    async (ctx) => {
      // 設定 › Cloudflare即時縮圖：綁定是否可用、最近一次縮圖失敗的原因、試算用的範例封面。
      requireSuperAdmin(ctx);
      const row = await ctx.db.prepare("SELECT value FROM ui_settings WHERE key = 'thumb_health'").first<{ value: string }>();
      let lastError: unknown = null;
      try {
        lastError = row ? JSON.parse(row.value) : null;
      } catch {
        lastError = null;
      }
      const { results } = await ctx.db.prepare("SELECT cover_key AS k, art_version AS v FROM courses WHERE cover_key IS NOT NULL AND status = 'published' ORDER BY updated_at DESC LIMIT 8").all<{ k: string; v: number }>();
      // AVIF 縮圖（杜杜龍 2026-12-15）：Line儲存櫃舊照片補縮圖的進度（排程每 10 分鐘補 25 張）。
      const lk = await ctx.db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN thumb_key IS NULL THEN 1 ELSE 0 END) AS pending FROM locker_items WHERE kind = 'image'").first<{ total: number; pending: number | null }>().catch(() => null);
      return { locker: { total: Number(lk?.total ?? 0), pending: Number(lk?.pending ?? 0) }, binding: !!ctx.env.IMAGES, lastError, samples: results.map((r) => pubUrl(r.k, r.v)), totalCovers: Number((await ctx.db.prepare("SELECT (SELECT COUNT(*) FROM courses WHERE cover_key IS NOT NULL) + (SELECT COUNT(*) FROM courses WHERE edm_key IS NOT NULL AND cover_key IS NULL) + (SELECT COUNT(*) FROM series_art WHERE cover_key IS NOT NULL OR edm_key IS NOT NULL) + (SELECT COUNT(*) FROM lessons WHERE cover_key IS NOT NULL) AS n").first<{ n: number }>())?.n ?? 0) };
    },
  ],
  [
    "DELETE",
    /^\/admin\/thumb\/status$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      await ctx.db.prepare("DELETE FROM ui_settings WHERE key = 'thumb_health'").run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/media\/audio$/,
    async (ctx) => {
      // 以短效簽名網址授權（播放器無法帶 Authorization 標頭），支援 Range 以便拖曳進度。
      const key = await verifyAudioUrl(ctx.env, ctx.url);
      const bucket = ctx.env.MEDIA;
      if (!key || !bucket) return new Response("Forbidden", { status: 403 });
      const range = /^bytes=(\d*)-(\d*)$/.exec(ctx.req.headers.get("range") ?? "");
      const head = await bucket.head(key);
      if (!head) return new Response("Not found", { status: 404 });
      const size = head.size;
      let start = 0;
      let end = size - 1;
      if (range && (range[1] || range[2])) {
        start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
        if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
      }
      const obj = await bucket.get(key, { range: { offset: start, length: end - start + 1 } });
      if (!obj) return new Response("Not found", { status: 404 });
      const headers = new Headers({
        "content-type": head.httpMetadata?.contentType ?? "audio/mpeg",
        "accept-ranges": "bytes",
        "content-length": String(end - start + 1),
        "cache-control": "private, max-age=3600",
      });
      if (range && (range[1] || range[2])) headers.set("content-range", `bytes ${start}-${end}/${size}`);
      return new Response(obj.body, { status: range && (range[1] || range[2]) ? 206 : 200, headers });
    },
  ],
  [
    "GET",
    /^\/admin\/mux\/assets$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const cursor = ctx.url.searchParams.get("cursor") ?? undefined;
      if (cursor && !/^[\w-]{1,200}$/.test(cursor)) fail(400, "invalid_cursor", "分頁參數不正確");
      try {
        return await listMuxAssets(ctx.env, cursor);
      } catch (e) {
        if (!(e instanceof MuxApiError)) throw e;
        if (e.code === "mux_api_not_configured") return fail(503, e.code, "尚未設定 Mux API 存取權杖，無法讀取影片清單");
        if (e.code === "mux_api_unauthorized") return fail(503, e.code, "Mux API 存取權杖無效或權限不足");
        return fail(503, e.code, "Mux 暫時無法連線，請稍後再試");
      }
    },
  ],
  ["GET", /^\/admin\/short-links$/, async (ctx) => (requireSuperAdmin(ctx), listShortLinks(ctx))],
  [
    "GET",
    /^\/admin\/list-urls$/,
    async (ctx): Promise<ListUrlItem[]> => {
      // 清單卡網址（網域/系列縮寫/卡片名稱）：設定 › 短網址集中管理（杜杜龍 2026-12-07 從教材卡基本資料移過來）。
      requireSuperAdmin(ctx);
      const { results } = await ctx.db
        // 「清單卡」＝教材卡（舊的清單網址欄位出現在哪些卡，這裡就列哪些：同一個 MATERIAL_LIKE_SQL 判斷）。
        .prepare(`SELECT courses.id, courses.title, courses.series, s.slug AS seriesSlug, courses.mat_url AS matUrl FROM courses LEFT JOIN short_links s ON s.kind = 'series' AND s.value = courses.series WHERE ${MATERIAL_LIKE_SQL} AND courses.status <> 'archived' ORDER BY courses.series = '', courses.series, (courses.event_start IS NULL OR courses.event_start = ''), courses.event_start, courses.title`)
        .all<ListUrlItem>();
      return results.map((r) => ({ ...r, series: r.series ?? "", seriesSlug: r.seriesSlug ?? null, matUrl: r.matUrl ?? null }));
    },
  ],
  [
    "PUT",
    /^\/admin\/short-links$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const kind = body.kind === "center" ? "center" : keywordKind(body.kind);
      if (kind === "location") fail(400, "invalid_kind", "只有分類、系列與中心可以設定短網址");
      const value = keywordText(body.value);
      if (kind === "center") await assertCentralCenters(ctx, [value]);
      let slug = typeof body.slug === "string" ? body.slug.trim() : ""; // 照輸入的大小寫保存與顯示；比對時不分大小寫
      // 欄位空白按儲存＝系統隨機產生一個預設縮寫（杜杜龍 2026-11-26）：6 位小寫英數字、不與網站頁面或別人的縮寫（含舊縮寫）重複。
      if (!slug) {
        for (let i = 0; i < 20 && !slug; i++) {
          const cand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
          if (!RESERVED_SLUGS.has(cand) && !(await slugTarget(ctx.db, cand))) slug = cand;
        }
        if (!slug) return fail(500, "slug_generate_failed", "產生縮寫失敗，請再按一次");
      }
      if (RESERVED_SLUGS.has(slug.toLowerCase())) fail(400, "reserved_slug", `「${slug}」是網站頁面名稱，請換一個縮寫`);
      if (!SLUG_RE.test(slug)) fail(400, "invalid_slug", "縮寫只能用英文字母（大小寫都可以）、數字與連字號（-），長度 2～30 字");
      const taken = await slugTarget(ctx.db, slug);
      if (await isRecipePrefix(ctx.db, slug)) fail(409, "slug_taken", `「${slug}」是食譜短網址的路徑`);
      if (taken && !(taken.kind === kind && taken.value === value)) fail(409, "slug_taken", `「${slug}」已被「${taken.value}」使用`);
      // 改縮寫：舊縮寫記成別名，已經分享出去的舊網址照樣打得開、自動轉到現在的網址（杜杜龍 2026-11-26）。
      const prev = await ctx.db.prepare("SELECT slug FROM short_links WHERE kind = ? AND value = ?").bind(kind, value).first<{ slug: string }>();
      await ctx.db.batch([
        ...(prev && prev.slug.toLowerCase() !== slug.toLowerCase() ? [ctx.db.prepare("INSERT OR REPLACE INTO short_link_aliases (slug, kind, value) VALUES (?, ?, ?)").bind(prev.slug, kind, value)] : []),
        ctx.db.prepare("DELETE FROM short_link_aliases WHERE slug = ? COLLATE NOCASE").bind(slug), // 改回舊縮寫：不再是別名
        ctx.db.prepare("DELETE FROM short_links WHERE kind = ? AND value = ?").bind(kind, value),
        ctx.db.prepare("INSERT INTO short_links (slug, kind, value) VALUES (?, ?, ?)").bind(slug, kind, value),
        audit(ctx.db, s.sub, "short_link.set", "short_link", kind, `${value} → ${slug}`),
      ]);
      // 中心縮寫設定好了：補上這個中心還沒有專屬網址的課程。
      if (kind === "center") await backfillCourseUrls(ctx.db);
      return listShortLinks(ctx);
    },
  ],
  [
    "POST",
    /^\/admin\/short-links\/remove$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const kind = body.kind === "center" ? "center" : keywordKind(body.kind);
      const value = keywordText(body.value);
      // 「清除」＝這個短網址不要了：現在的縮寫與改名前的舊縮寫一起失效（只是「改成別的縮寫」才會保留舊的）。
      await ctx.db.batch([ctx.db.prepare("DELETE FROM short_links WHERE kind = ? AND value = ?").bind(kind, value), ctx.db.prepare("DELETE FROM short_link_aliases WHERE kind = ? AND value = ?").bind(kind, value), audit(ctx.db, s.sub, "short_link.remove", "short_link", kind, value)]);
      return listShortLinks(ctx);
    },
  ],
];
