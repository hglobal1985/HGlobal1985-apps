/** 行動大學 API 路由：中心：中心頁、中心資訊、課表、公告、訂閱（杜杜龍 2026-11-27 從 api.ts 拆出；順序會影響比對，同一檔內照原本順序）。 */
import { shrinkImage } from "../image-store.ts";
import { scheduleKey, scheduleOverride } from "../schedule-convert.ts";
import { loadConfig } from "../ui-config.ts";
import { type CenterArt, type HomeEdm, HQ_UNIT, UPGRADING_MSG } from "../contract.ts";
import { ensureCentersReconciled } from "../center-reconcile.ts";
import { searchLessonSql, viewScopeSql } from "../core/short-rules.ts";
import { HQ_KEY, hqCourseSql, reconcileCenterEdm } from "../core/media.ts";
import { centerKey, centerList } from "../central.ts";
import { sniffImage } from "../media.ts";
import { type CoverRect, HOME_BC_KEY, VIEW_BASE, audit, bcTarget, broadcastsOf, bumpView, canManageBc, fail, logNoticeSend, notifySubscribers, parseCoverRect, pubUrl, readJson, requireCenterArt, requireMember, scheduleYm, schedulesOf, seriesSubKey } from "../api-core.ts";
import type { Handler } from "../api-core.ts";

/** 超級管理員與總部秘書（課表上傳進度、課表上傳提醒；杜杜龍 2026-12-08）。 */
const requireHq = (ctx: Parameters<Handler>[0]) => {
  const s = requireMember(ctx);
  // ctx.permGrant：超級管理員把「課表上傳進度」開放給這個人（功能權限模組，core/perm.ts）。
  if (!s.roles.includes("super_admin") && !s.roles.includes("secretary") && !ctx.permGrant) fail(403, "forbidden", "只有超級管理員與總部秘書可以使用");
  return s;
};

export const centersRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/home\/edms$/,
    async (ctx): Promise<HomeEdm[]> => {
      // 首頁「推薦課程」（杜杜龍 2026-12-15）：一律只顯示「和會員相同中心」的中心 EDM；沒有設定中心的會員與訪客（不帶 center）＝各中心的 EDM 隨機挑。
      // 綁了課程的 EDM 點了進課程；只有圖片的點了進那個中心的頁面（前端處理）。不公開的私密連結課程、沒上架的課程不列。
      const key = centerKey((ctx.url.searchParams.get("center") ?? "").slice(0, 100));
      if (key) await reconcileCenterEdm(ctx.db, key).catch(() => undefined); // 課程 EDM 自動併入中心 EDM 空間（和中心頁同一套）
      const { results } = await ctx.db
        .prepare(
          `SELECT cm.id, cm.r2_key, cm.width, cm.height, cm.center_key, cm.course_id,
             CASE WHEN cm.course_id IS NOT NULL AND c.event_start IS NOT NULL AND c.event_start <> '' THEN substr(COALESCE(NULLIF(c.event_end, ''), c.event_start), 1, 10) ELSE cm.event_date END AS event_date
           FROM cover_media cm LEFT JOIN courses c ON c.id = cm.course_id
           WHERE cm.owner_kind = 'center' AND cm.scope = 'edm' AND cm.kind = 'image' AND cm.center_key IS NOT NULL AND cm.center_key <> ''
             AND (cm.course_id IS NULL OR (c.status = 'published' AND c.view_scope NOT LIKE 'link_%'))
             ${key ? "AND cm.center_key = ?1 ORDER BY cm.created_at DESC LIMIT 120" : "ORDER BY RANDOM() LIMIT 40"}`,
        )
        .bind(...(key ? [key] : []))
        .all<{ id: string; r2_key: string; width: number; height: number; center_key: string; course_id: string | null; event_date: string | null }>();
      return results.map((r) => ({ id: r.id, url: pubUrl(r.r2_key, 0), width: r.width, height: r.height, centerKey: r.center_key, courseId: r.course_id, eventDate: r.event_date }));
    },
  ],
  [
    "GET",
    /^\/center-counts$/,
    async (ctx) => {
      // 課程頁「中心」卡右下角的數字（杜杜龍 2026-12-09）：每個中心的 EDM 張數＋列表單元數＋課表張數，數字越大排越前面。
      // 列表單元＝和中心頁「列表」分頁同一個條件（searchLessonSql＋瀏覽權限 viewScopeSql；有勾指導單位的卡不算中心的課）；
      // EDM＝中心 EDM 空間自己上傳的＋已發佈課程的 EDM（和 reconcileCenterEdm 自動併入的條件相同，沒進過中心頁也算得到）。
      const me = ctx.session;
      const [lessons, edm, sch, hq, hqEdm] = await Promise.all([
        ctx.db
          .prepare(`SELECT c.host_center_key AS k, COUNT(*) AS n FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND c.host_center_key IS NOT NULL AND COALESCE(c.guidance_unit, '') = '' AND ${viewScopeSql(me)} AND ${searchLessonSql()} GROUP BY c.host_center_key`)
          .bind(...(me && me.role !== "admin" ? [me.sub] : []))
          .all<{ k: string; n: number }>(),
        ctx.db
          .prepare("SELECT k, SUM(n) AS n FROM (SELECT center_key AS k, COUNT(*) AS n FROM cover_media WHERE owner_kind = 'center' AND scope = 'edm' AND course_id IS NULL GROUP BY center_key UNION ALL SELECT host_center_key AS k, COUNT(*) AS n FROM courses WHERE host_center_key IS NOT NULL AND status = 'published' AND edm_key IS NOT NULL GROUP BY host_center_key) GROUP BY k")
          .all<{ k: string; n: number }>(),
        ctx.db.prepare("SELECT center_key AS k, COUNT(*) AS n FROM center_schedules GROUP BY center_key").all<{ k: string; n: number }>(),
        // 「寰宇總部」中心卡（杜杜龍 2026-12-09）：列表單元＝指導單位或主辦單位是寰宇總部的課（和前端 center-list-ids.ts 的 isHqCard 同條件）。
        ctx.db
          .prepare(`SELECT COUNT(*) AS n FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND (c.guidance_unit = '${HQ_UNIT}' OR ('、' || REPLACE(REPLACE(c.host_unit, ',', '、'), '，', '、') || '、') LIKE '%、${HQ_UNIT}、%') AND ${viewScopeSql(me)} AND ${searchLessonSql()}`)
          .bind(...(me && me.role !== "admin" ? [me.sub] : []))
          .first<{ n: number }>(),
        // 寰宇總部的 EDM 張數＝自己上傳的＋所有寰宇總部課程的 EDM（和 coverItems 同條件）。
        ctx.db
          .prepare(`SELECT (SELECT COUNT(*) FROM cover_media WHERE owner_kind = 'center' AND scope = 'edm' AND course_id IS NULL AND center_key = ?) + (SELECT COUNT(*) FROM courses c WHERE c.status = 'published' AND c.edm_key IS NOT NULL AND ${hqCourseSql("c")}) AS n`)
          .bind(HQ_KEY)
          .first<{ n: number }>(),
      ]);
      const out: Record<string, { lessons: number; edm: number; schedules: number }> = {};
      const at = (k: string) => (out[k] ??= { lessons: 0, edm: 0, schedules: 0 });
      for (const r of lessons.results) at(r.k).lessons = r.n;
      for (const r of edm.results) at(r.k).edm = r.n;
      for (const r of sch.results) at(r.k).schedules = r.n;
      at(centerKey(HQ_UNIT)).lessons = hq?.n ?? 0;
      at(centerKey(HQ_UNIT)).edm = hqEdm?.n ?? 0;
      return out;
    },
  ],
  [
    "GET",
    /^\/center-schedules$/,
    async (ctx) => {
      // 中心每月課表（公開）：新的月份在前。
      const label = (ctx.url.searchParams.get("center") ?? "").trim().slice(0, 60);
      if (!label) fail(400, "invalid_center", "請指定中心");
      return schedulesOf(ctx.db, centerKey(label));
    },
  ],
  [
    "GET",
    /^\/admin\/schedule-progress$/,
    async (ctx) => {
      // 課表上傳進度與歷年紀錄（杜杜龍 2026-12-08）：超級管理員與總部秘書看「每個中心、每個月」有沒有上傳課表。
      // 中心清單以中央為準（最近一次成功的副本；沒有才即時向中央要）；已不在中央清單、但有歷史課表的中心排在最後（gone）。
      const s = requireHq(ctx);
      const [snap, rows] = await Promise.all([
        ctx.db.prepare("SELECT value FROM central_snapshots WHERE key = 'centers'").first<{ value: string }>(),
        ctx.db
          .prepare("SELECT s.center_key AS k, s.center_label AS label, s.ym AS ym, s.image_key AS img, s.version AS v, s.updated_at AS at, COALESCE(p.name, '') AS by FROM center_schedules s LEFT JOIN member_profiles p ON p.sub = s.edited_by ORDER BY s.ym")
          .all<{ k: string; label: string; ym: string; img: string; v: number; at: string; by: string }>(),
      ]);
      let labels: string[] = [];
      try {
        const v = JSON.parse(snap?.value ?? "[]") as unknown;
        if (Array.isArray(v)) labels = v.filter((x): x is string => typeof x === "string");
      } catch {
        labels = [];
      }
      if (!labels.length) labels = s.kind === "central" ? await centerList(s.token).catch(() => []) : ["台北中心", "台中中心", "高雄中心"]; // 測試身分：和 /centers 同一份假清單
      const centers = new Map<string, { key: string; label: string; gone?: boolean; months: Record<string, { url: string; at: string; by: string }> }>();
      for (const label of labels) centers.set(centerKey(label), { key: centerKey(label), label, months: {} });
      for (const r of rows.results) {
        const c = centers.get(r.k) ?? { key: r.k, label: r.label || r.k, gone: true, months: {} };
        c.months[r.ym] = { url: pubUrl(r.img, r.v), at: r.at, by: r.by };
        centers.set(r.k, c);
      }
      const thisMonth = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 7); // 台灣時間的這個月
      return { thisMonth, firstMonth: rows.results[0]?.ym ?? thisMonth, centers: [...centers.values()] };
    },
  ],
  [
    "GET",
    /^\/admin\/schedule-reminder$/,
    async (ctx) => {
      // 課表上傳提醒的設定＋這次會提醒哪些中心（杜杜龍 2026-12-08，超級管理員與總部秘書）。
      requireHq(ctx);
      const m = await import("../schedule-reminders.ts");
      const settings = await m.getRemind(ctx.db);
      const ym = ctx.url.searchParams.get("ym");
      return { settings, preview: await m.remindPreview(ctx.db, ym && /^\d{4}-\d{2}$/.test(ym) ? ym : m.targetYm(settings)) };
    },
  ],
  [
    "PUT",
    /^\/admin\/schedule-reminder$/,
    async (ctx) => {
      const s = requireHq(ctx);
      const m = await import("../schedule-reminders.ts");
      const v = m.cleanRemind(await readJson<unknown>(ctx.req));
      await m.setRemind(ctx.db, v);
      await audit(ctx.db, s.sub, "schedule_remind.update", "ui_settings", "schedule_remind", v.on ? `on ${v.target} ${v.startDay}/${v.everyDays} ${v.hour}h` : "off").run();
      return { settings: v, preview: await m.remindPreview(ctx.db, m.targetYm(v)) };
    },
  ],
  [
    "POST",
    /^\/admin\/schedule-reminder\/send$/,
    async (ctx) => {
      // 立即提醒一次（不管開關與日期）：ym 沒給＝設定裡的月份。
      const s = requireHq(ctx);
      const m = await import("../schedule-reminders.ts");
      const body = await readJson<{ ym?: unknown }>(ctx.req);
      const ym = typeof body.ym === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(body.ym) ? body.ym : m.targetYm(await m.getRemind(ctx.db));
      const r = await m.sendScheduleReminders(ctx.db, ym);
      await audit(ctx.db, s.sub, "schedule_remind.send", "center_schedules", ym, `${r.centers}/${r.people}`).run();
      return { ym, ...r };
    },
  ],
  [
    "PUT",
    /^\/admin\/center-schedules$/,
    async (ctx) => {
      // 上傳（或更換）某個月的課表圖：?center=中心&ym=2026-11，內文是圖片檔。新月份上架時通知訂閱者。
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const ym = scheduleYm(ctx.url.searchParams.get("ym"));
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 8 * 1024 * 1024) fail(413, "invalid_size", "圖片大小需在 8MB 以內（上傳時會自動壓縮）");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const old = await ctx.db.prepare("SELECT image_key AS k FROM center_schedules WHERE center_key = ? AND ym = ?").bind(center.key, ym).first<{ k: string }>();
      // 課表有小字，長邊用 EDM 的上限；格式與畫質套用「相簿存檔格式」（預設 AVIF 60，杜杜龍 2026-12-09，見 schedule-convert.ts）
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "edm", false, scheduleOverride((await loadConfig(ctx.db)).app));
      const key = scheduleKey(shrunk.type);
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([
        ctx.db
          .prepare("INSERT INTO center_schedules (center_key, ym, center_label, image_key, edited_by) VALUES (?, ?, ?, ?, ?) ON CONFLICT(center_key, ym) DO UPDATE SET image_key = excluded.image_key, center_label = excluded.center_label, edited_by = excluded.edited_by, version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
          .bind(center.key, ym, center.label, key, s.sub),
        audit(ctx.db, s.sub, "center.schedule_upload", "center", center.key, ym),
      ]);
      if (old?.k) await bucket.delete(old.k).catch(() => undefined);
      // 新月份才通知訂閱者（更換同月的圖不重複通知）；上傳的人自己不再收到確認通知，改寫進發送紀錄（杜杜龍 2026-12-06）。
      if (!old) {
        const link = `/courses?center=${encodeURIComponent(center.label)}`;
        const title = `${center.label}${ym.replace("-", "年")}月課表上架`;
        const sent = await notifySubscribers(ctx.db, center.key, "broadcast", title, "點進中心頁查看本月課程安排", link, s.sub);
        await logNoticeSend(ctx.db, s, title, link, sent);
      }
      return schedulesOf(ctx.db, center.key);
    },
  ],
  [
    "DELETE",
    /^\/admin\/center-schedules$/,
    async (ctx) => {
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const ym = scheduleYm(ctx.url.searchParams.get("ym"));
      const old = await ctx.db.prepare("SELECT image_key AS k FROM center_schedules WHERE center_key = ? AND ym = ?").bind(center.key, ym).first<{ k: string }>();
      await ctx.db.batch([ctx.db.prepare("DELETE FROM center_schedules WHERE center_key = ? AND ym = ?").bind(center.key, ym), audit(ctx.db, s.sub, "center.schedule_remove", "center", center.key, ym)]);
      if (old?.k) await ctx.env.MEDIA?.delete(old.k).catch(() => undefined);
      return schedulesOf(ctx.db, center.key);
    },
  ],
  [
    "GET",
    /^\/broadcasts$/,
    async (ctx) => {
      // 公告（公開）：?home=1＝首頁；?center=中心名稱 與／或 ?series=系列名稱＝該中心＋該系列的公告（中心課程頁、系列頁都用這支）。新的在前。
      const q = ctx.url.searchParams;
      const keys: string[] = [];
      if (q.get("home")) keys.push(HOME_BC_KEY);
      const center = (q.get("center") ?? "").trim().slice(0, 60);
      if (center) keys.push(centerKey(center));
      const series = (q.get("series") ?? "").trim().slice(0, 100);
      if (series) keys.push(seriesSubKey(series));
      return broadcastsOf(ctx, keys);
    },
  ],
  [
    "POST",
    /^\/admin\/broadcasts$/,
    async (ctx) => {
      // 新增一則公告：scope＝center／series／home；中心與系列公告新增時通知訂閱者。
      const body = await readJson<{ scope?: unknown; name?: unknown; text?: unknown }>(ctx.req);
      const t = await bcTarget(ctx, body.scope, body.name);
      const text = typeof body.text === "string" ? body.text.trim().slice(0, 300) : "";
      if (!text) fail(400, "text_required", "請輸入公告內容");
      const id = crypto.randomUUID();
      await ctx.db.batch([ctx.db.prepare("INSERT INTO center_broadcasts (id, center_key, body, edited_by) VALUES (?, ?, ?, ?)").bind(id, t.key, text, t.s.sub), audit(ctx.db, t.s.sub, `broadcast.add.${t.scope}`, "broadcast", t.key, id)]);
      if (t.scope === "center" || t.scope === "series") {
        const link = t.scope === "center" ? `/courses?center=${encodeURIComponent(t.label)}` : `/series/${encodeURIComponent(t.label)}`;
        const sent = await notifySubscribers(ctx.db, t.key, "broadcast", `${t.label}廣播公告`, text.slice(0, 80), link, t.s.sub);
        await logNoticeSend(ctx.db, t.s, `${t.label}廣播公告`, link, sent);
      }
      return broadcastsOf(ctx, [t.key]);
    },
  ],
  [
    "PATCH",
    /^\/admin\/broadcasts\/([\w-]+)$/,
    async (ctx, [id]) => {
      const row = await ctx.db.prepare("SELECT center_key AS k FROM center_broadcasts WHERE id = ?").bind(id).first<{ k: string }>();
      if (!row) return fail(404, "not_found", "找不到這則公告");
      requireMember(ctx);
      if (!(await canManageBc(ctx, row.k))) fail(403, "forbidden", "沒有修改這則公告的權限");
      const body = await readJson<{ text?: unknown }>(ctx.req);
      const text = typeof body.text === "string" ? body.text.trim().slice(0, 300) : "";
      if (!text) fail(400, "text_required", "請輸入公告內容");
      await ctx.db.prepare("UPDATE center_broadcasts SET body = ?, edited_by = ? WHERE id = ?").bind(text, ctx.session!.sub, id).run();
      return broadcastsOf(ctx, [row.k]);
    },
  ],
  [
    "DELETE",
    /^\/admin\/broadcasts\/([\w-]+)$/,
    async (ctx, [id]) => {
      const row = await ctx.db.prepare("SELECT center_key AS k FROM center_broadcasts WHERE id = ?").bind(id).first<{ k: string }>();
      if (!row) return fail(404, "not_found", "找不到這則公告");
      requireMember(ctx);
      if (!(await canManageBc(ctx, row.k))) fail(403, "forbidden", "沒有刪除這則公告的權限");
      await ctx.db.prepare("DELETE FROM center_broadcasts WHERE id = ?").bind(id).run();
      return broadcastsOf(ctx, [row.k]);
    },
  ],
  [
    "PUT",
    /^\/admin\/center-broadcast-seconds$/,
    async (ctx) => {
      const body = await readJson<{ center?: unknown; seconds?: unknown }>(ctx.req);
      const { center } = await requireCenterArt(ctx, typeof body.center === "string" ? body.center : null);
      const n = Number(body.seconds);
      if (!Number.isFinite(n) || n < 1 || n > 60) fail(400, "invalid_seconds", "輪播秒數請填 1～60");
      await ctx.db.prepare("INSERT INTO center_broadcast_cfg (center_key, seconds) VALUES (?, ?) ON CONFLICT(center_key) DO UPDATE SET seconds = excluded.seconds").bind(center.key, Math.round(n)).run();
      return broadcastsOf(ctx, [center.key]);
    },
  ],
  [
    "POST",
    /^\/center-views$/,
    async (ctx) => {
      // 中心專屬頁點閱計數：每進入一次就 +1（杜杜龍 2026-11-16：不分是否同一人；2026-11-17：訪客也算、重新整理也算）；回傳累計次數。
      const body = await readJson<{ center?: unknown }>(ctx.req);
      const label = typeof body.center === "string" ? body.center.trim().slice(0, 60) : "";
      if (!label) fail(400, "invalid_center", "請指定中心");
      const key = centerKey(label);
      return { total: VIEW_BASE + (await bumpView(ctx.db, "center", key)) };
    },
  ],
  [
    "GET",
    /^\/center-views$/,
    async (ctx) => {
      requireMember(ctx);
      const label = (ctx.url.searchParams.get("center") ?? "").trim();
      const n = label ? await ctx.db.prepare("SELECT total AS n FROM page_views WHERE kind = 'center' AND key = ?").bind(centerKey(label)).first<{ n: number }>() : null;
      return { total: VIEW_BASE + (n?.n ?? 0) };
    },
  ],
  [
    "GET",
    /^\/centers$/,
    async (ctx) => {
      // 只用會員中心的清單（正本）。不混入本地資料；中央暫時查不到時，用最近一次成功的清單（存在 central_snapshots），還是沒有就回報錯誤。
      // 沒登入的訪客（只能看公開課程）讀的是最近一次成功的副本，所以「所有中心」清單不會是空白（杜杜龍 2026-11-17）。
      const s = ctx.session;
      if (s && s.kind !== "central") return ["台北中心", "台中中心", "高雄中心"];
      const snap = await ctx.db.prepare("SELECT value FROM central_snapshots WHERE key = 'centers'").first<{ value: string }>();
      const saved = (() => {
        try {
          const v = JSON.parse(snap?.value ?? "[]") as unknown;
          return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
        } catch {
          return [];
        }
      })();
      if (!s) {
        if (!saved.length) fail(503, "central_unavailable", UPGRADING_MSG);
        await ensureCentersReconciled(ctx.db, saved);
        return saved;
      }
      const refresh = async (): Promise<string[]> => {
        const list = await centerList(s.token);
        if (!list.length) {
          if (saved.length) return saved;
          fail(503, "central_unavailable", UPGRADING_MSG);
        }
        await ensureCentersReconciled(ctx.db, list);
        if (JSON.stringify(list) !== JSON.stringify(saved)) await ctx.db.prepare("INSERT INTO central_snapshots (key, value) VALUES ('centers', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(JSON.stringify(list)).run();
        return list;
      };
      // 速度（杜杜龍 2026-11-20：寰宇大學「教育中心」區塊比其他區塊晚約 2 秒才出現）：已有最近一次成功的副本就立刻回傳，
      // 向中央確認最新清單、同步改名等工作放到背景（下次進來就是新的）；還沒有副本（第一次）才等中央。
      if (saved.length && ctx.defer) {
        ctx.defer(refresh().catch((e) => console.error("centers refresh", e instanceof Error ? e.message : "error")));
        return saved;
      }
      return refresh();
    },
  ],
  // ---------- 中心 EDM（全部課程頁選了中心才顯示） ----------
  [
    "GET",
    /^\/center-art$/,
    async (ctx): Promise<CenterArt[]> => {
      // 中心封面（杜杜龍 2026-11-23）：每次讀取，從該中心「封面上傳庫」（cover_media 的封面區照片）隨機挑一張；沒有任何封面照片才退回舊的單張首頁圖。
      const [arts, pics] = await Promise.all([
        ctx.db
          .prepare("SELECT center_key, center_label, edm_key, art_version, cover_key, cover_rect, edm_view_y FROM center_art ORDER BY center_label")
          .all<{ center_key: string; center_label: string; edm_key: string; art_version: number; cover_key: string | null; cover_rect: string | null; edm_view_y: number }>(),
        ctx.db
          .prepare("SELECT center_key, owner_key, r2_key FROM cover_media WHERE owner_kind = 'center' AND scope = 'cover' AND kind = 'image' AND center_key IS NOT NULL")
          .all<{ center_key: string; owner_key: string; r2_key: string }>(),
      ]);
      const byKey = new Map<string, { label: string; keys: string[] }>();
      for (const p of pics.results) {
        const e = byKey.get(p.center_key) ?? { label: p.owner_key || p.center_key, keys: [] };
        e.keys.push(p.r2_key);
        byKey.set(p.center_key, e);
      }
      const pick = (keys: string[]) => pubUrl(keys[Math.floor(Math.random() * keys.length)]!, 0);
      const out: CenterArt[] = arts.results.map((r) => {
        const lib = byKey.get(r.center_key);
        byKey.delete(r.center_key);
        const url = lib ? pick(lib.keys) : null;
        return {
          centerKey: r.center_key,
          center: r.center_label,
          edmUrl: url ?? pubUrl(r.edm_key, r.art_version),
          coverUrl: url ?? (r.cover_key ? pubUrl(r.cover_key, r.art_version) : null),
          coverRect: url ? null : parseCoverRect(r.cover_rect),
          edmViewY: url ? 0 : r.edm_view_y,
        };
      });
      for (const [k, lib] of byKey) {
        const url = pick(lib.keys);
        out.push({ centerKey: k, center: lib.label, edmUrl: url, coverUrl: url, coverRect: null, edmViewY: 0 });
      }
      return out;
    },
  ],
  [
    "PUT",
    /^\/admin\/center-art$/,
    async (ctx) => {
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      const max = 8 * 1024 * 1024;
      if (!data.byteLength || data.byteLength > max) fail(413, "invalid_size", `圖片大小需在 ${max / 1024 / 1024}MB 以內（上傳時會自動壓縮）`);
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const old = await ctx.db.prepare("SELECT edm_key AS k FROM center_art WHERE center_key = ?").bind(center.key).first<{ k: string }>();
      const key = `center/${crypto.randomUUID().slice(0, 8)}/${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "center");
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([
        ctx.db
          .prepare("INSERT INTO center_art (center_key, center_label, edm_key) VALUES (?, ?, ?) ON CONFLICT(center_key) DO UPDATE SET edm_key = excluded.edm_key, center_label = excluded.center_label, cover_rect = NULL, edm_view_y = 0, art_version = art_version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
          .bind(center.key, center.label, key),
        audit(ctx.db, s.sub, "center.edm_upload", "center", center.key, key),
      ]);
      if (old?.k) await bucket.delete(old.k).catch(() => undefined);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/center-info$/,
    async (ctx): Promise<Record<string, string>> => {
      // 各教育中心的地址（沒有設定的中心不在裡面）。登入會員都能讀。
      requireMember(ctx);
      const { results } = await ctx.db.prepare("SELECT center_key, address FROM center_info WHERE address <> ''").all<{ center_key: string; address: string }>();
      return Object.fromEntries(results.map((r) => [r.center_key, r.address]));
    },
  ],
  [
    "GET",
    /^\/center-parking$/,
    async (ctx): Promise<Record<string, string>> => {
      // 各教育中心的停車資訊（杜杜龍 2026-12-11；沒有設定的中心不在裡面）。權限同地址：登入會員都能讀。
      requireMember(ctx);
      const { results } = await ctx.db.prepare("SELECT center_key, parking FROM center_info WHERE parking <> ''").all<{ center_key: string; parking: string }>();
      return Object.fromEntries(results.map((r) => [r.center_key, r.parking]));
    },
  ],
  [
    "GET",
    /^\/center-address-url$/,
    async (ctx): Promise<Record<string, string>> => {
      // 各教育中心地址的地圖網址（杜杜龍 2026-12-11；沒有設定的中心不在裡面）。
      requireMember(ctx);
      const { results } = await ctx.db.prepare("SELECT center_key, address_url FROM center_info WHERE address_url <> ''").all<{ center_key: string; address_url: string }>();
      return Object.fromEntries(results.map((r) => [r.center_key, r.address_url]));
    },
  ],
  [
    "PUT",
    /^\/admin\/center-info$/,
    async (ctx) => {
      // 設定教育中心的地址／停車資訊（權限同中心 EDM）。只改有帶的欄位；空白＝清除；兩個都空就整列刪掉。
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const body = await readJson<{ address?: unknown; addressUrl?: unknown; parking?: unknown }>(ctx.req);
      const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
      const hasAddr = "address" in body || "addressUrl" in body;
      const hasPark = "parking" in body;
      if (!hasAddr && !hasPark) return { ok: true };
      const cur = await ctx.db.prepare("SELECT address, address_url, parking FROM center_info WHERE center_key = ?").bind(center.key).first<{ address: string; parking: string; address_url: string }>();
      const address = "address" in body ? clean(body.address, 120) : (cur?.address ?? "");
      // 地址的地圖網址：只收 https 開頭。
      const addressUrl = "addressUrl" in body ? (/^https:\/\/\S+$/i.test(clean(body.addressUrl, 300)) ? clean(body.addressUrl, 300) : "") : (cur?.address_url ?? "");
      // 停車資訊可以多筆（杜杜龍 2026-12-11）：收字串陣列或換行分隔的字串；每筆最多 400 字（名稱｜網址）、最多 10 筆，存成換行分隔。
      const parkList = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : []).map((x) => clean(x, 400)).filter(Boolean).slice(0, 10).join("\n");
      const parking = hasPark ? parkList(body.parking) : (cur?.parking ?? "");
      const what = hasAddr && hasPark ? "info" : hasAddr ? "address" : "parking";
      const val = hasAddr && hasPark ? `${address}｜${parking}` : hasAddr ? address : parking;
      // 地址相同的中心共用停車資訊（杜杜龍 2026-12-16：例如南京、自強、寰宇總部同一個地址，改其中一邊，其他一起同步）。
      // 比對時忽略括號裡的補充說明、空白、「臺／台」差異（addressKey）。
      const key = addressKey(address);
      const siblings = key ? (await ctx.db.prepare("SELECT center_key, address, parking FROM center_info WHERE center_key <> ? AND address <> ''").bind(center.key).all<{ center_key: string; address: string; parking: string }>()).results.filter((r) => addressKey(r.address) === key) : [];
      // 只改地址、自己還沒有停車資訊：直接沿用同地址中心的停車資訊。
      const adopted = !hasPark && !parking ? (siblings.find((r) => r.parking)?.parking ?? "") : "";
      const finalParking = adopted || parking;
      const syncTo = hasPark || adopted ? siblings.filter((r) => r.parking !== finalParking) : [];
      if (!address && !addressUrl && !finalParking) {
        await ctx.db.batch([ctx.db.prepare("DELETE FROM center_info WHERE center_key = ?").bind(center.key), audit(ctx.db, s.sub, `center.${what}_clear`, "center", center.key)]);
      } else {
        await ctx.db.batch([
          ctx.db
            .prepare("INSERT INTO center_info (center_key, center_label, address, address_url, parking) VALUES (?, ?, ?, ?, ?) ON CONFLICT(center_key) DO UPDATE SET address = excluded.address, address_url = excluded.address_url, parking = excluded.parking, center_label = excluded.center_label, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
            .bind(center.key, center.label, address, addressUrl, finalParking),
          audit(ctx.db, s.sub, val ? `center.${what}_set` : `center.${what}_clear`, "center", center.key, val),
          ...syncTo.flatMap((r) => [
            ctx.db.prepare("UPDATE center_info SET parking = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE center_key = ?").bind(finalParking, r.center_key),
            audit(ctx.db, s.sub, "center.parking_sync", "center", r.center_key, `同地址：${center.key}`),
          ]),
        ]);
      }
      return { ok: true, synced: syncTo.map((r) => r.center_key), adopted: !!adopted };
    },
  ],
  [
    "GET",
    /^\/center-names$/,
    async (ctx): Promise<Record<string, string>> => {
      // 教育中心的自訂顯示名稱（沒有設定的中心不在裡面，前端用預設格式）。登入會員都能讀。
      requireMember(ctx);
      const { results } = await ctx.db.prepare("SELECT center_key, display_name FROM center_names").all<{ center_key: string; display_name: string }>();
      return Object.fromEntries(results.map((r) => [r.center_key, r.display_name]));
    },
  ],
  [
    "PUT",
    /^\/admin\/center-name$/,
    async (ctx) => {
      // 自訂教育中心的顯示名稱（權限同中心 EDM）。空白＝還原預設。整個行動大學顯示中心名稱的地方都會跟著變。
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const body = await readJson<{ name?: unknown }>(ctx.req);
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 30) : "";
      if (!name) {
        await ctx.db.batch([ctx.db.prepare("DELETE FROM center_names WHERE center_key = ?").bind(center.key), audit(ctx.db, s.sub, "center.name_reset", "center", center.key)]);
      } else {
        await ctx.db.batch([
          ctx.db
            .prepare("INSERT INTO center_names (center_key, center_label, display_name) VALUES (?, ?, ?) ON CONFLICT(center_key) DO UPDATE SET display_name = excluded.display_name, center_label = excluded.center_label, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
            .bind(center.key, center.label, name),
          audit(ctx.db, s.sub, "center.name_set", "center", center.key, name),
        ]);
      }
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/center-art\/cover$/,
    async (ctx) => {
      // 中心卡用的 16:9 封面：管理者在瀏覽器從中心 EDM 裁切、壓縮後上傳（先要有中心 EDM）。
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const old = await ctx.db.prepare("SELECT cover_key AS k FROM center_art WHERE center_key = ?").bind(center.key).first<{ k: string | null }>();
      if (!old) fail(409, "no_edm", "請先上傳中心 EDM");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      if (!data.byteLength || data.byteLength > 8 * 1024 * 1024) fail(413, "invalid_size", "封面大小需在 8MB 以內（上傳時會自動壓縮）"); // 中心封面照片畫質高，上限放寬
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const key = `center/${crypto.randomUUID().slice(0, 8)}/cover-${crypto.randomUUID()}.${img.ext}`;
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, "center");
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      await ctx.db.batch([
        ctx.db.prepare("UPDATE center_art SET cover_key = ?, art_version = art_version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE center_key = ?").bind(key, center.key),
        audit(ctx.db, s.sub, "center.cover_upload", "center", center.key, key),
      ]);
      if (old?.k) await bucket.delete(old.k).catch(() => undefined);
      return { ok: true };
    },
  ],
  [
    "PATCH",
    /^\/admin\/center-art$/,
    async (ctx) => {
      // 封面框（占 EDM 寬高的比例）與預設停留位置永遠同步：預設位置＝封面框上緣。
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const body = await readJson<{ coverRect?: unknown }>(ctx.req);
      const r = body.coverRect as Partial<CoverRect> | null | undefined;
      const ok = !!r && [r.x, r.y, r.w].every((n) => typeof n === "number" && Number.isFinite(n)) && r.w! > 0 && r.w! <= 1 && r.x! >= 0 && r.x! + r.w! <= 1.0001 && r.y! >= 0 && r.y! <= 1;
      if (!ok) fail(400, "invalid_cover_rect", "封面裁切範圍不正確");
      const rect = { x: Math.round(r!.x! * 10000) / 10000, y: Math.round(r!.y! * 10000) / 10000, w: Math.round(r!.w! * 10000) / 10000 };
      const res = await ctx.db.prepare("UPDATE center_art SET cover_rect = ?, edm_view_y = ?, art_version = art_version + 1 WHERE center_key = ?").bind(JSON.stringify(rect), rect.y, center.key).run();
      if (!res.meta?.changes) fail(409, "no_edm", "請先上傳中心 EDM");
      await ctx.db.batch([audit(ctx.db, s.sub, "center.cover_rect", "center", center.key, JSON.stringify(rect))]);
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/admin\/center-art$/,
    async (ctx) => {
      const { s, center } = await requireCenterArt(ctx, ctx.url.searchParams.get("center"));
      const old = await ctx.db.prepare("SELECT edm_key AS k, cover_key AS c FROM center_art WHERE center_key = ?").bind(center.key).first<{ k: string; c: string | null }>();
      await ctx.db.batch([ctx.db.prepare("DELETE FROM center_art WHERE center_key = ?").bind(center.key), audit(ctx.db, s.sub, "center.edm_remove", "center", center.key)]);
      if (old?.k) await ctx.env.MEDIA?.delete(old.k).catch(() => undefined);
      if (old?.c) await ctx.env.MEDIA?.delete(old.c).catch(() => undefined);
      return { ok: true };
    },
  ],
];

/** 比對「同一個地址」用（杜杜龍 2026-12-16 停車資訊同步）：拿掉括號裡的補充說明、空白，「臺」當「台」，全形數字轉半形。 */
export function addressKey(address: string): string {
  return address
    .replace(/[（(][^（()）]*[)）]/g, "")
    .replace(/\s+/g, "")
    .replace(/臺/g, "台")
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
    .toLowerCase();
}
