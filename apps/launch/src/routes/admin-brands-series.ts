/** 行動大學 API 路由：品牌標誌、系列設定、系列隱藏與排序、專區搬移（杜杜龍 2026-12-04 從 routes/admin-courses.ts 拆出，在 adminCoursesRoutes 裡原位展開，順序不變）。 */
import { ensureBrandCards } from "../brand-cards.ts";
import { shrinkImage } from "../image-store.ts";
import { type BrandLogo, HQ_UNIT, ZONES } from "../contract.ts";
import { sniffImage } from "../media.ts";
import { type BrandRow, audit, brandUrl, fail, randomId, readJson, requireSuperAdmin, text } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { applyChildMode, applySeriesGuidanceAll } from "../core/course-admin.ts";
import { applySeriesHostAll, seriesHostValue } from "../core/series.ts";
import { dropImage } from "../core/image-store.ts";
import { saveTagLink, syncFileCats, tagLinkRows } from "../core/files.ts";
import type { FileBrand, FileTagLinks } from "../contract/files.ts";
import { keywordChoices } from "../core/keywords.ts";

export const adminBrandSeriesRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/admin\/brand-logos$/,
    async (ctx): Promise<BrandLogo[]> => {
      requireSuperAdmin(ctx);
      const { results } = await ctx.db.prepare("SELECT id, name, logo_key, bg_key, bg_color, bg_color_dark, categories, art_version FROM brand_logos ORDER BY sort_order, created_at").all<BrandRow>();
      return results.map((r) => ({ id: r.id, name: r.name, logoUrl: r.logo_key ? brandUrl(r.logo_key, r.art_version) : null, bgColor: r.bg_color, bgColorDark: r.bg_color_dark, bgUrl: r.bg_key ? brandUrl(r.bg_key, r.art_version) : null}));
    },
  ],
  [
    "POST",
    /^\/admin\/brand-logos$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ name?: unknown }>(ctx.req);
      const name = text(body.name, 40);
      if (!name) return fail(400, "name_required", "請輸入品牌名稱");
      const id = `b${randomId(7)}`;
      const max = await ctx.db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM brand_logos").first<{ m: number }>();
      await ctx.db.batch([ctx.db.prepare("INSERT INTO brand_logos (id, name, sort_order) VALUES (?, ?, ?)").bind(id, name, (max?.m ?? 0) + 1), audit(ctx.db, s.sub, "brand.create", "brand", id, name)]);
      await ensureBrandCards(ctx.env, id).catch(() => undefined); // 新品牌自動有一張資訊卡（杜杜龍 2026-11-18）
      return { id };
    },
  ],
  [
    "PATCH",
    /^\/admin\/brand-logos\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ name?: unknown; bgColor?: unknown; bgColorDark?: unknown }>(ctx.req);
      const sets: [string, unknown][] = [];
      if (body.name !== undefined) {
        const n = text(body.name, 40);
        if (!n) return fail(400, "name_required", "請輸入品牌名稱");
        sets.push(["name", n]);
        await ctx.db.prepare("UPDATE courses SET title = ? WHERE id = ? AND zone = 'amway_brand'").bind(n, `cb${id}`).run(); // 品牌改名，資訊卡跟著改
      }
      if (body.bgColor !== undefined) {
        if (body.bgColor === null || body.bgColor === "") sets.push(["bg_color", null]);
        else if (typeof body.bgColor === "string" && /^#[0-9a-fA-F]{6}$/.test(body.bgColor)) sets.push(["bg_color", body.bgColor.toUpperCase()]);
        else return fail(400, "invalid_color", "底色請用 #RRGGBB 格式");
      }
      if (body.bgColorDark !== undefined) {
        // 深色模式底色（杜杜龍 2026-11-18）：空白＝不設定（深色模式照原本的底色或底圖）。
        if (body.bgColorDark === null || body.bgColorDark === "") sets.push(["bg_color_dark", null]);
        else if (typeof body.bgColorDark === "string" && /^#[0-9a-fA-F]{6}$/.test(body.bgColorDark)) sets.push(["bg_color_dark", body.bgColorDark.toUpperCase()]);
        else return fail(400, "invalid_color", "深色模式底色請用 #RRGGBB 格式");
      }
      if (!sets.length) return { ok: true };
      const r = await ctx.db.prepare(`UPDATE brand_logos SET ${sets.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`).bind(...sets.map(([, v]) => v), id).run();
      if (r.meta?.changes === 0) return fail(404, "not_found", "找不到這個品牌");
      await audit(ctx.db, s.sub, "brand.update", "brand", id, sets.map(([c]) => c).join(",")).run();
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/brand-logos\/([\w-]+)\/(logo|bg)$/,
    async (ctx, [id, part]) => {
      const s = requireSuperAdmin(ctx);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      const max = 8 * 1024 * 1024;
      if (!data.byteLength || data.byteLength > max) fail(413, "invalid_size", `圖片大小需在 ${max / 1024 / 1024}MB 以內`);
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const col = part === "logo" ? "logo_key" : "bg_key";
      const old = await ctx.db.prepare(`SELECT ${col} AS k FROM brand_logos WHERE id = ?`).bind(id).first<{ k: string | null }>();
      if (!old) return fail(404, "not_found", "找不到這個品牌");
      const key = `brand/${id}/${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "general", true); // 品牌 logo 不轉格式（透明背景要保留）
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([ctx.db.prepare(`UPDATE brand_logos SET ${col} = ?, art_version = art_version + 1 WHERE id = ?`).bind(key, id), audit(ctx.db, s.sub, `brand.${part}_upload`, "brand", id, key)]);
      if (old.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/admin\/brand-logos\/([\w-]+)\/bg$/,
    async (ctx, [id]) => {
      requireSuperAdmin(ctx);
      const old = await ctx.db.prepare("SELECT bg_key AS k FROM brand_logos WHERE id = ?").bind(id).first<{ k: string | null }>();
      await ctx.db.prepare("UPDATE brand_logos SET bg_key = NULL, art_version = art_version + 1 WHERE id = ?").bind(id).run();
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/admin\/brand-logos\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const old = await ctx.db.prepare("SELECT logo_key, bg_key FROM brand_logos WHERE id = ?").bind(id).first<{ logo_key: string | null; bg_key: string | null }>();
      await ctx.db.batch([...["courses", "lessons"].flatMap((t) => [
          // 品牌可複選（杜杜龍 2026-12-07）：從每張卡／區塊的品牌清單拿掉這個品牌，第一個品牌（封面 logo）改成剩下的第一個。
          ctx.db.prepare(`UPDATE ${t} SET brand_ids = TRIM(REPLACE(',' || brand_ids || ',', ',' || ?1 || ',', ','), ',') WHERE instr(',' || brand_ids || ',', ',' || ?1 || ',') > 0`).bind(id),
          ctx.db.prepare(`UPDATE ${t} SET brand_id = CASE WHEN instr(brand_ids, ',') > 0 THEN substr(brand_ids, 1, instr(brand_ids, ',') - 1) ELSE NULLIF(brand_ids, '') END WHERE brand_id = ?1`).bind(id),
        ]), ctx.db.prepare("DELETE FROM brand_logos WHERE id = ?").bind(id), ctx.db.prepare("UPDATE file_tag_links SET slug = NULL, emoji = NULL WHERE id = ?").bind(id), audit(ctx.db, s.sub, "brand.delete", "brand", id)]);
      for (const k of [old?.logo_key, old?.bg_key]) if (k) await dropImage(ctx.env, k);
      return { ok: true };
    },
  ],
  // ---------- 分類圖片（杜杜龍 2026-12-20：檔案下載的分類標籤，比照品牌 Logo 的圖片管理）----------
  // 分類名稱照課程分類詞庫自動同步，這裡不能新增、改名、刪除，只管圖片與底色。
  [
    "GET",
    /^\/admin\/file-cats$/,
    async (ctx): Promise<BrandLogo[]> => {
      requireSuperAdmin(ctx);
      await syncFileCats(ctx.db, await keywordChoices(ctx, "category", null), true);
      const { results } = await ctx.db.prepare("SELECT id, name, logo_key, bg_key, bg_color, bg_color_dark, art_version FROM file_cats ORDER BY name").all<BrandRow>();
      return results.map((r) => ({ id: r.id, name: r.name, logoUrl: r.logo_key ? brandUrl(r.logo_key, r.art_version) : null, bgColor: r.bg_color, bgColorDark: r.bg_color_dark, bgUrl: r.bg_key ? brandUrl(r.bg_key, r.art_version) : null }));
    },
  ],
  [
    "PATCH",
    /^\/admin\/file-cats\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ bgColor?: unknown; bgColorDark?: unknown }>(ctx.req);
      const sets: [string, unknown][] = [];
      for (const [k, col] of [["bgColor", "bg_color"], ["bgColorDark", "bg_color_dark"]] as const) {
        const v = body[k];
        if (v === undefined) continue;
        if (v === null || v === "") sets.push([col, null]);
        else if (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v)) sets.push([col, v.toUpperCase()]);
        else return fail(400, "invalid_color", "底色請用 #RRGGBB 格式");
      }
      if (!sets.length) return { ok: true };
      const r = await ctx.db.prepare(`UPDATE file_cats SET ${sets.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`).bind(...sets.map(([, v]) => v), id).run();
      if (r.meta?.changes === 0) return fail(404, "not_found", "找不到這個分類");
      await audit(ctx.db, s.sub, "file_cat.update", "file_cat", id, sets.map(([c]) => c).join(",")).run();
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/file-cats\/([\w-]+)\/(logo|bg)$/,
    async (ctx, [id, part]) => {
      const s = requireSuperAdmin(ctx);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      const max = 8 * 1024 * 1024;
      if (!data.byteLength || data.byteLength > max) fail(413, "invalid_size", `圖片大小需在 ${max / 1024 / 1024}MB 以內`);
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const col = part === "logo" ? "logo_key" : "bg_key";
      const old = await ctx.db.prepare(`SELECT ${col} AS k FROM file_cats WHERE id = ?`).bind(id).first<{ k: string | null }>();
      if (!old) return fail(404, "not_found", "找不到這個分類");
      const key = `brand/${id}/${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "general", true);
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([ctx.db.prepare(`UPDATE file_cats SET ${col} = ?, art_version = art_version + 1 WHERE id = ?`).bind(key, id), audit(ctx.db, s.sub, `file_cat.${part}_upload`, "file_cat", id, key)]);
      if (old.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/admin\/file-cats\/([\w-]+)\/(logo|bg)$/,
    async (ctx, [id, part]) => {
      requireSuperAdmin(ctx);
      const col = part === "logo" ? "logo_key" : "bg_key";
      const old = await ctx.db.prepare(`SELECT ${col} AS k FROM file_cats WHERE id = ?`).bind(id).first<{ k: string | null }>();
      await ctx.db.prepare(`UPDATE file_cats SET ${col} = NULL, art_version = art_version + 1 WHERE id = ?`).bind(id).run();
      if (old?.k) await dropImage(ctx.env, old.k);
      return { ok: true };
    },
  ],
  // ---------- 檔案標籤的圖示與網址（杜杜龍 2026-12-21）：品牌、分類分開列；永久編號自動、短網址與 emoji 自訂 ----------
  [
    "GET",
    /^\/admin\/file-tags$/,
    async (ctx): Promise<FileTagLinks> => {
      requireSuperAdmin(ctx);
      await syncFileCats(ctx.db, await keywordChoices(ctx, "category", null), true);
      return tagLinkRows(ctx.db);
    },
  ],
  [
    "PUT",
    /^\/admin\/file-tags\/([\w-]+)$/,
    async (ctx, [id]): Promise<FileBrand> => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ slug?: unknown; emoji?: unknown }>(ctx.req);
      const r = await saveTagLink(ctx.db, id!, body);
      await audit(ctx.db, s.sub, "file_tag.link", "file_tag", id!, `${r.slug ?? ""} ${r.emoji ?? ""}`).run();
      return r;
    },
  ],
  [
    "PUT",
    /^\/admin\/series-settings$/,
    async (ctx) => {
      // 系列的標題（只改顯示）與是否顯示在「所有系列」：只有超級管理員（杜杜龍 2026-11-19）。
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ series?: unknown; title?: unknown; showInAll?: unknown; sheetTitle?: unknown; sheetOrder?: unknown; sheetStrip?: unknown; childUrl?: unknown; guidanceUnit?: unknown; hostUnit?: unknown }>(ctx.req);
      const series = typeof body.series === "string" ? body.series.trim().slice(0, 60) : "";
      if (!series) return fail(400, "invalid_request", "請指定系列");
      const title = body.title === undefined ? undefined : String(body.title).trim().slice(0, 60);
      const show = body.showInAll === undefined ? undefined : body.showInAll === true ? 1 : 0;
      const sheetTitle = ["number", "year", "month", "date", "name"].includes(body.sheetTitle as string) ? (body.sheetTitle as string) : undefined;
      const sheetOrder = body.sheetOrder === "asc" ? "asc" : body.sheetOrder === "desc" ? "desc" : body.sheetOrder === "manual" ? "manual" : undefined;
      const childUrl = body.childUrl === "year" || body.childUrl === "month" || body.childUrl === "day" || body.childUrl === "number" ? body.childUrl : undefined;
      // 系列的指導單位：只有「寰宇總部」或空字串（不管）。
      const guidanceUnit = body.guidanceUnit === HQ_UNIT ? HQ_UNIT : body.guidanceUnit === "" ? "" : undefined;
      // 系列的主辦單位（杜杜龍 2026-12-08）：空字串＝不管（教材卡各自設定）；中心要在中央清單內。
      const hostUnit = await seriesHostValue(ctx, body.hostUnit);
      const sheetStrip = typeof body.sheetStrip === "string" ? body.sheetStrip.trim().slice(0, 100) : undefined;
      await ctx.db.batch([
        ctx.db.prepare("INSERT OR IGNORE INTO series_settings (series) VALUES (?)").bind(series),
        ...(sheetStrip !== undefined ? [ctx.db.prepare("UPDATE series_settings SET sheet_strip = ? WHERE series = ?").bind(sheetStrip, series)] : []),
        ...(childUrl ? [ctx.db.prepare("UPDATE series_settings SET child_url_mode = ? WHERE series = ?").bind(childUrl, series)] : []),
        ...(guidanceUnit !== undefined ? [ctx.db.prepare("UPDATE series_settings SET guidance_unit = ? WHERE series = ?").bind(guidanceUnit, series)] : []),
        ...(hostUnit !== undefined ? [ctx.db.prepare("UPDATE series_settings SET host_unit = ? WHERE series = ?").bind(hostUnit, series)] : []),
        ...(sheetTitle ? [ctx.db.prepare("UPDATE series_settings SET sheet_title = ? WHERE series = ?").bind(sheetTitle, series)] : []),
        ...(sheetOrder ? [ctx.db.prepare("UPDATE series_settings SET sheet_order = ? WHERE series = ?").bind(sheetOrder, series)] : []),
        ...(title !== undefined ? [ctx.db.prepare("UPDATE series_settings SET title = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE series = ?").bind(title, series)] : []),
        ...(show !== undefined ? [ctx.db.prepare("UPDATE series_settings SET show_in_all = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE series = ?").bind(show, series)] : []),
        audit(ctx.db, s.sub, "series.settings", "series", series, JSON.stringify({ title, showInAll: show, sheetTitle, sheetOrder, sheetStrip, childUrl, guidanceUnit, hostUnit })),
      ]);
      // 子課程網址編號方式：同系列全體一起重排（舊編號存別名、舊網址照樣能開）。
      if (childUrl) await applyChildMode(ctx.db, series, childUrl);
      // 系列指導單位：同系列新舊課程一起改（杜杜龍 2026-12-07）。
      if (guidanceUnit) await applySeriesGuidanceAll(ctx.db, series);
      // 系列主辦單位：同系列新舊教材卡一起改。
      const hostChanged = hostUnit ? await applySeriesHostAll(ctx, series, hostUnit) : 0;
      return { ok: true, hostChanged };
    },
  ],
  [
    "POST",
    /^\/admin\/series-hide$/,
    async (ctx) => {
      // 系列頁單獨隱藏／顯示某張卡（只影響系列頁）：只有超級管理員。
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ id?: unknown; hidden?: unknown }>(ctx.req);
      const id = typeof body.id === "string" ? body.id : "";
      const res = await ctx.db.prepare("UPDATE courses SET series_hidden = ? WHERE id = ?").bind(body.hidden === true ? 1 : 0, id).run();
      if (res.meta?.changes === 0) return fail(404, "not_found", "找不到這張卡");
      await ctx.db.batch([audit(ctx.db, s.sub, "series.hide", "course", id, body.hidden === true ? "hide" : "show")]);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/admin\/series-order$/,
    async (ctx) => {
      // 素材系列內的手動排序：只有超級管理員（系列只有他能設定）。ids＝這個系列全部項目的新順序。
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ series?: unknown; ids?: unknown }>(ctx.req);
      const series = typeof body.series === "string" ? body.series.trim() : "";
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
      if (!series || !ids.length || ids.length > 500) return fail(400, "invalid_request", "排序內容不正確");
      const { results } = await ctx.db.prepare(`SELECT id FROM courses WHERE series = ? AND id IN (${ids.map(() => "?").join(",")})`).bind(series, ...ids).all<{ id: string }>();
      if (results.length !== new Set(ids).size) return fail(400, "invalid_request", "有項目不屬於這個系列");
      await ctx.db.batch([...ids.map((id, i) => ctx.db.prepare("UPDATE courses SET series_order = ? WHERE id = ?").bind(i + 1, id)), audit(ctx.db, s.sub, "series.order", "series", series, String(ids.length))]);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/admin\/zone-move$/,
    async (ctx) => {
      // 跨專區移動（杜杜龍 2026-11-18）：ids＝要搬的課程或清單；同系列的一起搬。只有超級管理員。
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ zone?: unknown; ids?: unknown }>(ctx.req);
      const zone = typeof body.zone === "string" ? body.zone : "";
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
      if (!ZONES.some((z) => z.id === zone) || !ids.length || ids.length > 500) return fail(400, "invalid_request", "移動內容不正確");
      const marks = ids.map(() => "?").join(",");
      await ctx.db.batch([
        ctx.db.prepare(`UPDATE courses SET zone = ? WHERE id IN (${marks}) OR (series <> '' AND series IN (SELECT series FROM courses WHERE id IN (${marks})))`).bind(zone, ...ids, ...ids),
        audit(ctx.db, s.sub, "zone.move", "zone", zone, String(ids.length)),
      ]);
      return { ok: true };
    },
  ],
];
