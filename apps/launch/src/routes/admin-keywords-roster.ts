/** 行動大學 API 路由：關鍵字、系列 EDM／封面、報名名單、系列套用與範本、邀請、審核台與審核人（杜杜龍 2026-12-04 從 routes/admin-courses.ts 拆出，在 adminCoursesRoutes 裡原位展開，順序不變）。 */
import { shrinkImage } from "../image-store.ts";
import { type InviteInfo, REVIEW_ROLES, type ReviewRole } from "../contract.ts";
import { sniffImage } from "../media.ts";
import { type CoverRect, KEYWORD_COLUMN, audit, fail, joinCats, keywordKind, keywordText, listKeywords, readJson, requireCourseManager, requireSuperAdmin, reviewDesk, rewriteCategories, rosterCsv, rosterOf, rosterRemove, subscribersCsv, subscribersOfCourse, seriesApply, seriesRosterJoin, sha256 } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { dropImage } from "../core/image-store.ts";
import { renameFileCat } from "../core/files.ts";

export const adminKeywordRosterRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/admin\/keywords$/, async (ctx) => (requireSuperAdmin(ctx), listKeywords(ctx))],
  [
    "POST",
    /^\/admin\/keywords$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const kind = keywordKind(body.kind);
      const value = keywordText(body.value);
      await ctx.db.batch([ctx.db.prepare("INSERT OR IGNORE INTO keywords (kind, value) VALUES (?, ?)").bind(kind, value), audit(ctx.db, s.sub, "keyword.add", "keyword", kind, value)]);
      return listKeywords(ctx);
    },
  ],
  [
    "PATCH",
    /^\/admin\/keywords$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const kind = keywordKind(body.kind);
      const from = keywordText(body.from);
      const to = keywordText(body.to);
      const col = KEYWORD_COLUMN[kind];
      const catUpdates = kind === "category" ? await rewriteCategories(ctx, (list) => joinCats([...new Set(list.map((x) => (x === from ? to : x)))])) : [];
      await ctx.db.batch([
        ...(kind === "category" ? catUpdates : [ctx.db.prepare(`UPDATE courses SET ${col} = ? WHERE ${col} = ?`).bind(to, from)]),
        ctx.db.prepare("DELETE FROM keywords WHERE kind = ? AND value = ?").bind(kind, from),
        ctx.db.prepare("INSERT OR IGNORE INTO keywords (kind, value) VALUES (?, ?)").bind(kind, to),
        ...(kind === "category" || kind === "series" ? [ctx.db.prepare("UPDATE OR REPLACE short_links SET value = ? WHERE kind = ? AND value = ?").bind(to, kind, from)] : []),
        ...(kind === "category" || kind === "series" ? [ctx.db.prepare("UPDATE OR REPLACE short_link_aliases SET value = ? WHERE kind = ? AND value = ?").bind(to, kind, from)] : []), // 舊縮寫也跟著改名
        ...(kind === "series" ? [ctx.db.prepare("UPDATE OR REPLACE series_settings SET series = ? WHERE series = ?").bind(to, from), ctx.db.prepare("UPDATE OR REPLACE series_art SET series = ? WHERE series = ?").bind(to, from), ctx.db.prepare("UPDATE OR REPLACE page_views SET key = ? WHERE kind = 'series' AND key = ?").bind(to, from)] : []),
        audit(ctx.db, s.sub, "keyword.rename", "keyword", kind, `${from} → ${to}`),
      ]);
      if (kind === "category") await renameFileCat(ctx.db, from, to).catch(() => undefined); // 檔案的分類標籤跟著改名
      return listKeywords(ctx);
    },
  ],
  [
    "POST",
    /^\/admin\/keywords\/remove$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const kind = keywordKind(body.kind);
      const value = keywordText(body.value);
      const col = KEYWORD_COLUMN[kind];
      const catUpdates = kind === "category" ? await rewriteCategories(ctx, (list) => joinCats(list.filter((x) => x !== value))) : [];
      const artRow = kind === "series" ? await ctx.db.prepare("SELECT edm_key AS k, cover_key AS c FROM series_art WHERE series = ?").bind(value).first<{ k: string; c: string | null }>() : null;
      const artKey = artRow?.k;
      if (artRow?.c) await dropImage(ctx.env, artRow.c);
      if (kind === "series") await ctx.db.prepare("DELETE FROM series_art WHERE series = ?").bind(value).run();
      if (artKey) await dropImage(ctx.env, artKey);
      await ctx.db.batch([
        ...(kind === "category" ? catUpdates : [ctx.db.prepare(`UPDATE courses SET ${col} = '' WHERE ${col} = ?`).bind(value)]),
        ctx.db.prepare("DELETE FROM keywords WHERE kind = ? AND value = ?").bind(kind, value),
        ctx.db.prepare("DELETE FROM short_links WHERE kind = ? AND value = ?").bind(kind, value),
        ctx.db.prepare("DELETE FROM short_link_aliases WHERE kind = ? AND value = ?").bind(kind, value),
        audit(ctx.db, s.sub, "keyword.remove", "keyword", kind, value),
      ]);
      return listKeywords(ctx);
    },
  ],
  [
    "PUT",
    /^\/admin\/series\/edm$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const series = keywordText(ctx.url.searchParams.get("series"));
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      const max = 8 * 1024 * 1024;
      if (!data.byteLength || data.byteLength > max) fail(413, "invalid_size", `圖片大小需在 ${max / 1024 / 1024}MB 以內（上傳時會自動壓縮）`);
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const old = await ctx.db.prepare("SELECT edm_key AS k FROM series_art WHERE series = ?").bind(series).first<{ k: string }>();
      const key = `series/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "edm");
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([
        ctx.db
          .prepare("INSERT INTO series_art (series, edm_key) VALUES (?, ?) ON CONFLICT(series) DO UPDATE SET edm_key = excluded.edm_key, art_version = art_version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
          .bind(series, key),
        ctx.db.prepare("INSERT OR IGNORE INTO keywords (kind, value) VALUES ('series', ?)").bind(series),
        audit(ctx.db, s.sub, "series.edm_upload", "series", series, key),
      ]);
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/series\/cover$/,
    async (ctx) => {
      // 系列頁用的 16:9 封面：與中心完全相同的做法（管理者在瀏覽器從 EDM 裁切、壓縮後上傳，先要有系列 EDM）。
      const s = requireSuperAdmin(ctx);
      const series = keywordText(ctx.url.searchParams.get("series"));
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const old = await ctx.db.prepare("SELECT cover_key AS k FROM series_art WHERE series = ?").bind(series).first<{ k: string | null }>();
      if (!old) fail(409, "no_edm", "請先上傳系列 EDM");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 3 * 1024 * 1024) fail(413, "invalid_size", "封面大小需在 3MB 以內（上傳時會自動壓縮）");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const key = `series/${crypto.randomUUID().slice(0, 8)}/cover-${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "general");
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([
        ctx.db.prepare("UPDATE series_art SET cover_key = ?, art_version = art_version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE series = ?").bind(key, series),
        audit(ctx.db, s.sub, "series.cover_upload", "series", series, key),
      ]);
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  [
    "PATCH",
    /^\/admin\/series\/edm$/,
    async (ctx) => {
      // 封面框（占 EDM 寬高的比例）與預設停留位置永遠同步：預設位置＝封面框上緣。
      const s = requireSuperAdmin(ctx);
      const series = keywordText(ctx.url.searchParams.get("series"));
      const body = await readJson<{ coverRect?: unknown }>(ctx.req);
      const r = body.coverRect as Partial<CoverRect> | null | undefined;
      const ok = !!r && [r.x, r.y, r.w].every((n) => typeof n === "number" && Number.isFinite(n)) && r.w! > 0 && r.w! <= 1 && r.x! >= 0 && r.x! + r.w! <= 1.0001 && r.y! >= 0 && r.y! <= 1;
      if (!ok) fail(400, "invalid_cover_rect", "封面裁切範圍不正確");
      const rect = { x: Math.round(r!.x! * 10000) / 10000, y: Math.round(r!.y! * 10000) / 10000, w: Math.round(r!.w! * 10000) / 10000 };
      const res = await ctx.db.prepare("UPDATE series_art SET cover_rect = ?, edm_view_y = ?, art_version = art_version + 1 WHERE series = ?").bind(JSON.stringify(rect), rect.y, series).run();
      if (!res.meta?.changes) fail(409, "no_edm", "請先上傳系列 EDM");
      await ctx.db.batch([audit(ctx.db, s.sub, "series.cover_rect", "series", series, JSON.stringify(rect))]);
      return { ok: true };
    },
  ],
  ["GET", /^\/admin\/courses\/([\w-]+)\/roster$/, async (ctx, [id]) => rosterOf(ctx, id)],
  ["GET", /^\/admin\/courses\/([\w-]+)\/roster\.csv$/, async (ctx, [id]) => rosterCsv(ctx, id)],
  ["GET", /^\/admin\/courses\/([\w-]+)\/subscribers$/, async (ctx, [id]) => subscribersOfCourse(ctx, id)],
  ["GET", /^\/admin\/courses\/([\w-]+)\/subscribers\.csv$/, async (ctx, [id]) => subscribersCsv(ctx, id)],
  ["DELETE", /^\/admin\/courses\/([\w-]+)\/roster\/([\w-]+)$/, async (ctx, [id, orderId]) => rosterRemove(ctx, id, orderId)],
  ["POST", /^\/admin\/series-apply$/, async (ctx) => seriesApply(ctx)],
  ["POST", /^\/admin\/series-apply-roster$/, async (ctx) => seriesRosterJoin(ctx)],
  [
    "GET",
    /^\/admin\/series-template$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const series = ctx.url.searchParams.get("series") ?? "";
      const row = await ctx.db.prepare("SELECT template FROM series_settings WHERE series = ?").bind(series).first<{ template: string }>();
      try {
        return { template: row?.template ? (JSON.parse(row.template) as Record<string, unknown>) : {} };
      } catch {
        return { template: {} };
      }
    },
  ],
  [
    "GET",
    /^\/admin\/courses\/([\w-]+)\/invite$/,
    async (ctx, [id]) => {
      await requireCourseManager(ctx, id);
      const c = await ctx.db.prepare("SELECT invite_only, invite_code FROM courses WHERE id = ?").bind(id).first<{ invite_only: number; invite_code: string }>();
      return c ? ({ inviteOnly: c.invite_only === 1, code: c.invite_code } satisfies InviteInfo) : fail(404, "not_found", "找不到這門課程");
    },
  ],
  [
    "GET",
    /^\/admin\/courses\/([\w-]+)\/review-desk$/,
    async (ctx, [id]) => {
      await requireCourseManager(ctx, id);
      return reviewDesk(ctx, id);
    },
  ],
  [
    "PUT",
    /^\/admin\/courses\/([\w-]+)\/pay-note$/,
    async (ctx, [id]) => {
      // 課程的繳費備註（杜杜龍 2026-12-06 第 3 題）：學員在報名紀錄的繳費方式下方看到。
      const s = await requireCourseManager(ctx, id);
      const raw = (await readJson<{ payNote?: unknown }>(ctx.req)).payNote;
      const note = typeof raw === "string" ? raw.trim().slice(0, 300) : fail(400, "invalid_note", "備註格式不正確");
      await ctx.db.batch([ctx.db.prepare("UPDATE courses SET pay_note = ? WHERE id = ?").bind(note, id), audit(ctx.db, s.sub, "course.pay_note", "course", id, String(note.length))]);
      return reviewDesk(ctx, id);
    },
  ],
  [
    "PUT",
    /^\/admin\/courses\/([\w-]+)\/review-roles$/,
    async (ctx, [id]) => {
      // 指定身份：主辦中心的會長／音控／小編也可以審核這門課（總部主辦的課＝各中心的該身份審核自己中心學員的報名）。
      const s = await requireCourseManager(ctx, id);
      const body = await readJson<{ roles?: unknown }>(ctx.req);
      const roles = Array.isArray(body.roles) ? [...new Set(body.roles.filter((r): r is ReviewRole => typeof r === "string" && (REVIEW_ROLES as readonly string[]).includes(r)))] : fail(400, "invalid_roles", "身份格式不正確");
      await ctx.db.batch([ctx.db.prepare("UPDATE courses SET review_roles = ? WHERE id = ?").bind(roles.join(","), id), audit(ctx.db, s.sub, "course.review_roles", "course", id, roles.join(","))]);
      return reviewDesk(ctx, id);
    },
  ],
  [
    "DELETE",
    /^\/admin\/courses\/([\w-]+)\/reviewers\/([\w:.@|-]+)$/,
    async (ctx, [id, sub]) => {
      const s = await requireCourseManager(ctx, id);
      await ctx.db.batch([ctx.db.prepare("DELETE FROM course_reviewers WHERE course_id = ? AND member_sub = ?").bind(id, sub), audit(ctx.db, s.sub, "course.reviewer_remove", "course", id, sub)]);
      return reviewDesk(ctx, id);
    },
  ],
  [
    "POST",
    /^\/admin\/courses\/([\w-]+)\/review-invites$/,
    async (ctx, [id]) => {
      // 指定特定會員：產生一次性的邀請網址（24 小時內有效），用分享功能傳給對方；對方登入後打開就成為這門課的審核人員。
      const s = await requireCourseManager(ctx, id);
      const token = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO review_invites (token_hash, course_id, created_by_sub, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256(token), id, s.sub, expiresAt),
        audit(ctx.db, s.sub, "course.reviewer_invite", "course", id),
      ]);
      return { path: `/review-invite/${token}`, expiresAt };
    },
  ],
  [
    "DELETE",
    /^\/admin\/series\/edm$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const series = keywordText(ctx.url.searchParams.get("series"));
      const old = await ctx.db.prepare("SELECT edm_key AS k, cover_key AS c FROM series_art WHERE series = ?").bind(series).first<{ k: string; c: string | null }>();
      await ctx.db.batch([ctx.db.prepare("DELETE FROM series_art WHERE series = ?").bind(series), audit(ctx.db, s.sub, "series.edm_remove", "series", series)]);
      if (old?.k) await dropImage(ctx.env, old.k);
      if (old?.c) await dropImage(ctx.env, old.c);
      return { ok: true };
    },
  ],
];
