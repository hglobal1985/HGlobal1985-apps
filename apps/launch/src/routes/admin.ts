/** 行動大學 API 路由：管理：統計、名言、AI、徽章、設定、檢舉（杜杜龍 2026-11-27 從 api.ts 拆出；順序會影響比對，同一檔內照原本順序）。 */
import { siteOverview } from "../core/overview.ts";
import { HQ_SLUG, RESERVED_SLUGS } from "../short-links.ts";
import { drawZoneVideoBadges } from "../zone-video-badges.ts";
import { AI_JOBS, AiStopped, isClaudeModel, loadStoredSelection, testConnection, loadSettings, loadSettings as loadAiSettings, todayUsed as aiTodayUsed, normalizeSelection, normalizeSettings, saveSelection, saveSettings } from "../ai-models.ts";
import { loadConfig, normalizeConfig, saveConfig } from "../ui-config.ts";
import { collectCfStats } from "../cf-stats.ts";
import { collectAppStats } from "../app-stats.ts";
import { FP_RE, netHash, ownerDevices, registerOwnerDevice, saveOwnerDevices, parseUsageQuery, usageTable } from "../usage.ts";
import { collectMuxStats } from "../mux-stats.ts";
import { achievementBody, aiModelsView, audit, canViewStats, cleanQuote, fail, keywordChoices, listAchievements, randomId, readJson, permConfigBody, requireCourseStaff, requireMember, requireSuperAdmin } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { SHORT_DEFAULT_MINUTES, applyShortRule, listTypeOf, previewShortRule, readShortRule } from "../core/short-rules.ts";
import { backupList, backupPlan, backupRestore } from "../backup-admin.ts";

export const adminRoutes: [string, RegExp, Handler][] = [
  // 教材自動分類規則（杜杜龍 2026-12-07）：短片門檻、目前設為短片類／主題類的系列與教材卡、重新掃描（先預覽、手動改過的另外詢問保留或覆蓋）。
  [
    "GET",
    /^\/admin\/short-rule$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const [rule, courses, counts] = await Promise.all([
        readShortRule(ctx.db),
        ctx.db.prepare("SELECT id, title, series, list_type AS listType FROM courses WHERE list_type <> 'mixed' AND status <> 'archived' ORDER BY title").all<{ id: string; title: string; series: string; listType: string }>(),
        ctx.db.prepare("SELECT SUM(is_short = 1) AS shorts, SUM(short_manual = 1) AS manual FROM lessons").first<{ shorts: number | null; manual: number | null }>(),
      ]);
      return {
        maxMinutes: rule.maxMinutes,
        defaultMinutes: SHORT_DEFAULT_MINUTES,
        shorts: counts?.shorts ?? 0,
        manual: counts?.manual ?? 0,
        courses: courses.results.map((r) => ({ id: r.id, title: r.title, series: r.series, listType: listTypeOf(r.listType) })),
      };
    },
  ],
  [
    "GET",
    /^\/admin\/short-rule\/preview$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const n = Number(ctx.url.searchParams.get("minutes") ?? "");
      const minutes = Number.isInteger(n) && n >= 1 && n <= 600 ? n : (await readShortRule(ctx.db)).maxMinutes;
      return previewShortRule(ctx.db, minutes);
    },
  ],
  [
    "POST",
    /^\/admin\/short-rule\/apply$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ maxMinutes?: unknown; overwriteManual?: unknown; confirm?: unknown }>(ctx.req);
      // 高度危險動作（重算全站）：一定要打字輸入 ok（杜杜龍 2026-11-28）。
      if (typeof body.confirm !== "string" || body.confirm.trim().toLowerCase() !== "ok") return fail(400, "confirm_required", "請輸入 ok 確認");
      const n = Number(body.maxMinutes);
      if (!Number.isInteger(n) || n < 1 || n > 600) return fail(400, "invalid_minutes", "分鐘數請輸入 1～600 的整數");
      const res = await applyShortRule(ctx.db, n, body.overwriteManual === true);
      await audit(ctx.db, s.sub, "short_rule.apply", "setting", "short_rule", JSON.stringify({ maxMinutes: n, overwriteManual: body.overwriteManual === true, ...res })).run();
      return { ok: true, ...res };
    },
  ],
  // 備份還原（超級管理員；還原正式資料須杜杜龍核准，見 backup-admin.ts）
  ["GET", /^\/admin\/backups$/, async (ctx) => backupList(ctx)],
  ["GET", /^\/admin\/backups\/(\d{4}-\d{2}-\d{2})$/, async (ctx, [date]) => backupPlan(ctx, date!)],
  ["POST", /^\/admin\/backups\/(\d{4}-\d{2}-\d{2})\/restore$/, async (ctx, [date]) => backupRestore(ctx, date!)],
  [
    "PUT",
    /^\/admin\/ui-config$/,
    async (ctx) => {
      // 超級管理員可以改全部；被開放設定頁的人（功能權限模組）只能改那一頁負責的欄位，其餘欄位一律忽略（core/perm.ts）。
      const s = requireMember(ctx);
      const body = await permConfigBody(ctx, s, await readJson<Record<string, unknown>>(ctx.req));
      // 只更新有傳的欄位，其餘保留目前設定。
      const cur = await loadConfig(ctx.db);
      const bodyApp = (body.app && typeof body.app === "object" ? body.app : {}) as object;
      const next = normalizeConfig({ ...cur, ...body, ribbons: { ...cur.ribbons, ...((body.ribbons as object) ?? {}) }, app: { ...cur.app, ...bodyApp }, share: { ...cur.share, ...((body.share as object) ?? {}) } });
      // 食譜短網址前綴改名（杜杜龍 2026-11-26）：新前綴不能撞到網站頁面或別人的短網址；舊前綴自動存成別名，已分享出去的網址照樣打得開。
      if (next.share.recipePrefix !== cur.share.recipePrefix) {
        const np = next.share.recipePrefix;
        if (RESERVED_SLUGS.has(np) || np === HQ_SLUG || np === "series" || np === "recipe") return fail(400, "slug_reserved", `「${np}」是網站保留的路徑，請換一個`);
        const used = (await ctx.db.prepare("SELECT 1 AS ok FROM short_links WHERE slug = ? COLLATE NOCASE UNION SELECT 1 FROM short_link_aliases WHERE slug = ? COLLATE NOCASE").bind(np, np).first()) !== null;
        if (used) return fail(409, "slug_taken", `「${np}」已經是別的短網址，請換一個`);
        next.share.recipeAliases = [...new Set([cur.share.recipePrefix, ...cur.share.recipeAliases])].filter((x) => x !== np).slice(0, 20);
      }
      await saveConfig(ctx.db, next);
      await audit(ctx.db, s.sub, "ui_config.update", "ui_config", "ui_config", Object.keys(body).join(",")).run();
      return next;
    },
  ],
  [
    "GET",
    /^\/admin\/stats\/mux$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (!(await canViewStats(ctx, s))) fail(403, "forbidden", "沒有查看統計分析的權限");
      return collectMuxStats(ctx.env);
    },
  ],
  // 本人裝置登記（杜杜龍 2026-11-26，超級管理員）：在那台裝置上按「登記這台裝置」，之後相同特徵的操作一律算本人。
  ["GET", /^\/admin\/usage\/devices$/, async (ctx) => {
    requireSuperAdmin(ctx);
    const here = await netHash(ctx.req.headers.get("cf-connecting-ip") ?? "");
    return { devices: (await ownerDevices(ctx.db)).map((d) => ({ fp: d.fp, label: d.label, at: d.at, nets: d.nets.length, here: d.nets.includes(here) })) };
  }],
  ["POST", /^\/admin\/usage\/devices$/, async (ctx) => {
    const s = requireSuperAdmin(ctx);
    const body = await readJson<{ fp?: unknown; label?: unknown }>(ctx.req);
    if (typeof body.fp !== "string" || !FP_RE.test(body.fp)) return fail(400, "invalid_device", "讀不到這台裝置的特徵");
    const ip = ctx.req.headers.get("cf-connecting-ip") ?? "";
    if (!ip) return fail(400, "no_network", "讀不到目前的網路位置");
    const list = await registerOwnerDevice(ctx.db, body.fp, (typeof body.label === "string" ? body.label.trim() : "").slice(0, 40), ip);
    await audit(ctx.db, s.sub, "usage.owner_device.add", "usage", "device", body.fp).run();
    return { devices: list.map((d) => ({ fp: d.fp, label: d.label, at: d.at, nets: d.nets.length, here: true })) };
  }],
  ["POST", /^\/admin\/usage\/devices\/remove$/, async (ctx) => {
    const s = requireSuperAdmin(ctx);
    const body = await readJson<{ fp?: unknown }>(ctx.req);
    const list = (await ownerDevices(ctx.db)).filter((d) => d.fp !== body.fp);
    await saveOwnerDevices(ctx.db, list);
    await audit(ctx.db, s.sub, "usage.owner_device.remove", "usage", "device", String(body.fp ?? "")).run();
    return { devices: list };
  }],
  // 全站統計總覽（杜杜龍 2026-12-22）：課程、會員、使用、觀看、按讚、訂閱…一頁看懂；?days=1|7|30|90。
  // 設定 › 額度與花費（杜杜龍 2026-12-24）：各種雲端服務用了多少、免費包含多少、多花了多少。fresh＝不用 1 分鐘內的快取。
  ["GET", /^\/admin\/cloud-usage$/, async (ctx) => {
    requireSuperAdmin(ctx);
    return (await import("../core/cloud-usage.ts")).cloudUsage(ctx.env, ctx.db, new Date(), ctx.url.searchParams.has("fresh"));
  }],
  ["GET", /^\/admin\/overview$/, async (ctx) => {
    const s = requireMember(ctx);
    if (!(await canViewStats(ctx, s))) fail(403, "forbidden", "沒有查看統計分析的權限");
    return siteOverview(ctx.db, Number(ctx.url.searchParams.get("days") ?? 30));
  }],
  ["GET", /^\/admin\/usage$/, async (ctx) => {
    const s = requireMember(ctx);
    if (!(await canViewStats(ctx, s))) fail(403, "forbidden", "沒有查看統計分析的權限");
    return usageTable(ctx.db, parseUsageQuery(ctx.url));
  }],
  [
    "GET",
    /^\/admin\/stats\/app$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (!(await canViewStats(ctx, s))) fail(403, "forbidden", "沒有查看統計分析的權限");
      return collectAppStats(ctx.db);
    },
  ],
  [
    "GET",
    /^\/admin\/stats\/cloudflare$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (!(await canViewStats(ctx, s))) fail(403, "forbidden", "沒有查看統計分析的權限");
      return collectCfStats(ctx.env);
    },
  ],
  [
    "POST",
    /^\/admin\/achievements\/draw-videos$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const r = await drawZoneVideoBadges(ctx.db);
      await ctx.db.batch([audit(ctx.db, s.sub, "achievement.draw_videos", "achievement", "-", `added=${r.added}`)]);
      return r;
    },
  ],
  [
    "GET",
    /^\/admin\/achievement-targets$/,
    async (ctx) => {
      // 成就「指定學習」的搜尋：依關鍵字找教材（章節或有影片的教材）、課程卡、系列卡，最多 20 筆。
      requireSuperAdmin(ctx);
      const q = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 40);
      const kind = ctx.url.searchParams.get("kind");
      const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      if (kind === "lesson") {
        const { results } = await ctx.db.prepare("SELECT l.id, l.title, c.title AS sub FROM lessons l JOIN courses c ON c.id = l.course_id WHERE (l.kind <> 'section' AND COALESCE(l.media_ref, '') <> '') AND (l.title LIKE ?1 ESCAPE '\\' OR c.title LIKE ?1 ESCAPE '\\') ORDER BY c.title, l.position LIMIT 20").bind(like).all<{ id: string; title: string; sub: string }>();
        return results;
      }
      if (kind === "course") {
        const { results } = await ctx.db.prepare("SELECT id, title, COALESCE(series, '') AS sub FROM courses WHERE title LIKE ?1 ESCAPE '\\' ORDER BY title LIMIT 20").bind(like).all<{ id: string; title: string; sub: string }>();
        return results;
      }
      if (kind === "series") {
        const { results } = await ctx.db.prepare("SELECT series AS id, series AS title, COUNT(*) || ' 門課程' AS sub FROM courses WHERE COALESCE(series, '') <> '' AND series LIKE ?1 ESCAPE '\\' GROUP BY series ORDER BY series LIMIT 20").bind(like).all<{ id: string; title: string; sub: string }>();
        return results;
      }
      fail(400, "invalid_kind", "搜尋種類不正確");
    },
  ],
  ["GET", /^\/admin\/achievements$/, async (ctx) => (requireSuperAdmin(ctx), listAchievements(ctx))],
  [
    "POST",
    /^\/admin\/achievements$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const sets = await achievementBody(ctx, body, true);
      if (sets.find(([c]) => c === "condition_type")?.[1] === "course_completed" && !sets.find(([c]) => c === "course_id")?.[1]) fail(400, "course_required", "請選擇要學完的課程");
      const id = `ach-${randomId(8)}`;
      const max = await ctx.db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM achievements").first<{ m: number }>();
      const cols = ["id", "sort_order", ...sets.map(([c]) => c)];
      await ctx.db.batch([
        ctx.db.prepare(`INSERT INTO achievements (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).bind(id, (max?.m ?? 0) + 1, ...sets.map(([, v]) => v)),
        audit(ctx.db, s.sub, "achievement.create", "achievement", id, String(body.name ?? "")),
      ]);
      return listAchievements(ctx);
    },
  ],
  [
    "PATCH",
    /^\/admin\/achievements\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const sets = await achievementBody(ctx, await readJson<Record<string, unknown>>(ctx.req), false);
      if (!sets.length) fail(400, "nothing_to_update", "沒有要更新的欄位");
      const [res] = await ctx.db.batch([ctx.db.prepare(`UPDATE achievements SET ${sets.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`).bind(...sets.map(([, v]) => v), id), audit(ctx.db, s.sub, "achievement.update", "achievement", id, sets.map(([c]) => c).join(","))]);
      if (res.meta?.changes === 0) return fail(404, "not_found", "找不到這個徽章");
      return listAchievements(ctx);
    },
  ],
  [
    "DELETE",
    /^\/admin\/achievements\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = requireSuperAdmin(ctx);
      const [, , res] = await ctx.db.batch([ctx.db.prepare("DELETE FROM member_achievements WHERE achievement_id = ?").bind(id), audit(ctx.db, s.sub, "achievement.delete", "achievement", id), ctx.db.prepare("DELETE FROM achievements WHERE id = ?").bind(id)]);
      if (res.meta?.changes === 0) return fail(404, "not_found", "找不到這個徽章");
      return listAchievements(ctx);
    },
  ],
  [
    "GET",
    /^\/admin\/quotes$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { results } = await ctx.db.prepare("SELECT id, body AS text FROM quotes ORDER BY created_at DESC").all<{ id: string; text: string }>();
      return results;
    },
  ],
  [
    "POST",
    /^\/admin\/quotes$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const text = cleanQuote((await readJson<{ text?: unknown }>(ctx.req)).text);
      if (!text) return fail(400, "text_required", "請輸入金句（120 字以內）");
      const id = crypto.randomUUID();
      await ctx.db.prepare("INSERT INTO quotes (id, body, created_by) VALUES (?, ?, ?)").bind(id, text, s.sub).run();
      return { id, text };
    },
  ],
  [
    "PATCH",
    /^\/admin\/quotes\/([\w-]+)$/,
    async (ctx, [id]) => {
      requireSuperAdmin(ctx);
      const text = cleanQuote((await readJson<{ text?: unknown }>(ctx.req)).text);
      if (!text) return fail(400, "text_required", "請輸入金句（120 字以內）");
      const r = await ctx.db.prepare("UPDATE quotes SET body = ? WHERE id = ?").bind(text, id).run();
      if (r.meta?.changes === 0) return fail(404, "not_found", "找不到這則金句");
      return { id, text };
    },
  ],
  [
    "DELETE",
    /^\/admin\/quotes\/([\w-]+)$/,
    async (ctx, [id]) => {
      requireSuperAdmin(ctx);
      await ctx.db.prepare("DELETE FROM quotes WHERE id = ?").bind(id).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/admin\/ai\/run-now$/,
    async (ctx) => {
      // 設定 › AI 文字辨識「立即開始辨識」（杜杜龍 2026-11-26）：不等每 10 分鐘的排程，馬上在這個請求裡跑一輪（最多約 70 秒（Cloudflare 連線上限約 100 秒），依「辨識優先順序與開關」）；
      // 前端會連續呼叫直到沒有待辨識或額度用完。
      const s = requireSuperAdmin(ctx);
      const { runAiBatch } = await import("../ai-batch.ts");
      const r = await runAiBatch(ctx.env, ctx.db, { budgetSec: 70 });
      await audit(ctx.db, s.sub, "ai.run_now", "setting", "ai_batch", `done=${r.done} stopped=${r.stopped}`).run();
      return r;
    },
  ],
  [
    "GET",
    /^\/admin\/ai\/progress$/,
    async (ctx) => {
      // 設定 › AI 文字辨識：中心 EDM 文字辨識、相簿場景辨識的完成張數與進度，以及今天的 AI 額度（已用、剩餘）。
      requireSuperAdmin(ctx);
      const [ocr, scene, photoOcr, st, used, lockerOcr, stamp] = await Promise.all([
        ctx.db
          .prepare("SELECT center_key AS grp, COUNT(*) AS total, SUM(ocr_status = 'done') AS done, SUM(ocr_status = 'failed') AS failed FROM cover_media WHERE owner_kind = 'center' AND scope = 'edm' AND kind = 'image' GROUP BY center_key ORDER BY total DESC")
          .all<{ grp: string | null; total: number; done: number; failed: number }>(),
        ctx.db
          .prepare("SELECT * FROM (SELECT cm.owner_key AS grp, c.title || ' › ' || l.title AS label, COUNT(*) AS total, SUM(cm.scene_status = 'done') AS done, SUM(cm.scene_status = 'failed') AS failed FROM cover_media cm JOIN lessons l ON l.id = cm.owner_key AND l.kind = 'section' JOIN courses c ON c.id = l.course_id WHERE cm.owner_kind = 'course' AND cm.kind = 'image' GROUP BY cm.owner_key UNION ALL SELECT 'recipes' AS grp, '食譜（全部食譜照片）' AS label, COUNT(*) AS total, SUM(cm.scene_status = 'done') AS done, SUM(cm.scene_status = 'failed') AS failed FROM cover_media cm WHERE cm.owner_kind = 'course' AND cm.owner_key LIKE 'rcp:%' AND cm.kind = 'image' HAVING COUNT(*) > 0) ORDER BY total DESC")
          .all<{ grp: string; label: string; total: number; done: number; failed: number }>(),
        ctx.db
          .prepare("SELECT cm.owner_key AS grp, c.title || ' › ' || l.title AS label, COUNT(*) AS total, SUM(cm.ocr_status = 'done') AS done, SUM(cm.ocr_status = 'failed') AS failed FROM cover_media cm JOIN lessons l ON l.id = cm.owner_key AND l.kind = 'section' JOIN courses c ON c.id = l.course_id WHERE cm.owner_kind = 'course' AND cm.kind = 'image' GROUP BY cm.owner_key ORDER BY total DESC")
          .all<{ grp: string; label: string; total: number; done: number; failed: number }>(),
        loadAiSettings(ctx.db),
        aiTodayUsed(ctx.db),
        ctx.db
          .prepare("SELECT l.owner_name AS label, COUNT(*) AS total, SUM(i.ocr_status = 'done') AS done, SUM(i.ocr_status = 'failed') AS failed FROM locker_items i JOIN lockers l ON l.owner_sub = i.owner_sub WHERE i.source = 'line' AND i.kind = 'image' GROUP BY i.owner_sub ORDER BY total DESC")
          .all<{ label: string; total: number; done: number; failed: number }>()
          .catch(() => ({ results: [] as { label: string; total: number; done: number; failed: number }[] })),
        // 日期浮水印（杜杜龍 2026-12-16）：done＝讀到日期、none／skip＝檢查過（沒有浮水印或不需要），都算處理完。
        ctx.db
          .prepare("SELECT l.owner_name AS label, COUNT(*) AS total, SUM(i.stamp_status IN ('done', 'none', 'skip')) AS done, SUM(i.stamp_status = 'failed') AS failed, SUM(i.stamp_status = 'done') AS found FROM locker_items i JOIN lockers l ON l.owner_sub = i.owner_sub WHERE i.kind IN ('image', 'video') AND i.r2_key IS NOT NULL GROUP BY i.owner_sub ORDER BY total DESC")
          .all<{ label: string; total: number; done: number; failed: number; found: number }>()
          .catch(() => ({ results: [] as { label: string; total: number; done: number; failed: number; found: number }[] })),
      ]);
      const pack = (rows: { label: string; total: number; done: number; failed: number }[]) => {
        const total = rows.reduce((n, r) => n + r.total, 0);
        const done = rows.reduce((n, r) => n + (r.done ?? 0), 0);
        const failed = rows.reduce((n, r) => n + (r.failed ?? 0), 0);
        return { total, done, failed, pending: total - done - failed, groups: rows.map((r) => ({ label: r.label, total: r.total, done: r.done ?? 0, failed: r.failed ?? 0 })) };
      };
      return {
        ocr: pack(ocr.results.map((r) => ({ label: r.grp || "（未知中心）", total: r.total, done: r.done, failed: r.failed }))),
        scene: pack(scene.results),
        photoOcr: pack(photoOcr.results),
        locker: pack(lockerOcr.results),
        stamp: { ...pack(stamp.results), found: stamp.results.reduce((n, r) => n + (r.found ?? 0), 0) },
        ai: { capEnabled: st.capEnabled, dailyCap: st.dailyCap, used, remaining: Math.max(0, st.dailyCap - used) },
        jobs: await (async () => {
          const ss = await (await import("../search-settings.ts")).loadSearchSettings(ctx.db);
          return [
            { key: "edm", label: "中心 EDM 文字辨識", on: ss.aiOnEdm !== false, prio: Number(ss.aiPrioEdm ?? 1) },
            { key: "photoOcr", label: "相簿照片文字辨識（OCR）", on: ss.photoOcrEnabled !== false, prio: Number(ss.aiPrioPhotoOcr ?? 2) },
            { key: "scene", label: "相簿場景標籤辨識", on: ss.aiOnScene !== false, prio: Number(ss.aiPrioScene ?? 3) },
            { key: "locker", label: "Line儲存櫃的活動海報", on: ss.aiOnLocker !== false, prio: Number(ss.aiPrioLocker ?? 4) },
            { key: "stamp", label: "Line儲存櫃的日期浮水印", on: ss.aiOnStamp !== false, prio: Number(ss.aiPrioStamp ?? 5) },
          ].sort((a, b) => a.prio - b.prio);
        })(),
      };
    },
  ],
  [
    "GET",
    /^\/admin\/(categories|series|locations)$/,
    async (ctx, [what]) => {
      const who = await requireCourseStaff(ctx);
      const kind = what === "categories" ? "category" : what === "series" ? "series" : "location";
      return keywordChoices(ctx, kind, who.role !== "admin" ? (who.center?.key ?? "") : null);
    },
  ],
  ["GET", /^\/admin\/ai-models$/, async (ctx) => (requireSuperAdmin(ctx), aiModelsView(ctx))],
  [
    "PUT",
    /^\/admin\/ai-models$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      const cur = await loadSettings(ctx.db);
      const inSt = { ...((body.settings ?? {}) as Record<string, unknown>) };
      // 舊版畫面送 freeOnly：換成模式
      if (inSt.mode === undefined && typeof inSt.freeOnly === "boolean") inSt.mode = inSt.freeOnly ? "cloudflare" : "claude";
      let st = normalizeSettings({ ...cur, ...inSt, autoOffAt: cur.autoOffAt, autoOffReason: cur.autoOffReason, probeAt: cur.probeAt }, cur);
      // 杜杜龍手動切換模式：清掉「自動切走」的紀錄（手動切回 Cloudflare 就不會再自動切回 Claude）
      if (st.mode !== cur.mode) st = { ...st, autoOffAt: "", autoOffReason: "" };
      if (st.mode === "claude" && !ctx.env.ANTHROPIC_API_KEY) fail(409, "no_key", "還沒設定 Claude 金鑰（ANTHROPIC_API_KEY），不能切到 Claude 模式");
      // Claude 模型由模式統一決定，各工作只存 Cloudflare 模型（loadStoredSelection 會濾掉 Claude）
      const sel = normalizeSelection({ ...(await loadStoredSelection(ctx.db)), ...(body.selection as object) });
      for (const j of AI_JOBS) if (isClaudeModel(sel[j.key] ?? "")) sel[j.key] = j.default;
      await saveSelection(ctx.db, sel);
      await saveSettings(ctx.db, st);
      await audit(ctx.db, s.sub, "ai_models.set", "ui_settings", "ai_models", JSON.stringify({ sel, st })).run();
      return aiModelsView(ctx);
    },
  ],
  [
    "POST",
    /^\/admin\/ai-models\/test$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const body = await readJson<Record<string, unknown>>(ctx.req);
      try {
        return { ok: true, message: await testConnection(ctx.env, ctx.db, String(body.target ?? "")), view: await aiModelsView(ctx) };
      } catch (e) {
        if (e instanceof AiStopped) fail(429, "ai_stopped", e.message);
        fail(502, "ai_test_failed", (e as Error).message);
      }
    },
  ],
  [
    "GET",
    /^\/admin\/search-settings$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { loadSearchSettings, PARAMS, GROUPS } = await import("../search-settings.ts");
      return { values: await loadSearchSettings(ctx.db), params: PARAMS, groups: GROUPS };
    },
  ],
  [
    "PUT",
    /^\/admin\/search-settings$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ values?: unknown; reset?: unknown }>(ctx.req);
      const { saveSearchSettings, defaultSearchSettings } = await import("../search-settings.ts");
      const values = await saveSearchSettings(ctx.db, body.reset === true ? defaultSearchSettings() : body.values);
      await audit(ctx.db, s.sub, "search_settings.save", "setting", "search_settings", body.reset === true ? "reset" : Object.keys((body.values ?? {}) as object).join(",")).run();
      return { values };
    },
  ],
  [
    "GET",
    /^\/admin\/search-settings\/test$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { semanticDebug } = await import("../semantic-search.ts");
      return semanticDebug(ctx.env, ctx.db, ctx.url.searchParams.get("q") ?? "");
    },
  ],
  [
    "GET",
    /^\/admin\/search-synonyms$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { synonymsToText } = await import("../synonyms.ts");
      const { results } = await ctx.db.prepare("SELECT terms FROM search_synonyms ORDER BY id").all<{ terms: string }>();
      return { text: synonymsToText(results.map((r) => JSON.parse(r.terms) as string[])) };
    },
  ],
  [
    "PUT",
    /^\/admin\/search-synonyms$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ text?: unknown }>(ctx.req);
      const { parseSynonymText } = await import("../synonyms.ts");
      const groups = parseSynonymText(typeof body.text === "string" ? body.text.slice(0, 20000) : "");
      await ctx.db.batch([
        ctx.db.prepare("DELETE FROM search_synonyms"),
        ...groups.map((g) => ctx.db.prepare("INSERT INTO search_synonyms (terms) VALUES (?)").bind(JSON.stringify(g))),
        audit(ctx.db, s.sub, "search_synonyms.save", "setting", "search_synonyms", String(groups.length)),
      ]);
      (await import("../phonetic-search.ts")).resetSynonymCache();
      return { ok: true, groups: groups.length };
    },
  ],
  // 設定 › 人名關聯規則的「特殊關聯詞」（杜杜龍 2026-12-15）：一行一組、名字用＝隔開（和搜尋關聯詞同一種寫法）。
  [
    "GET",
    /^\/admin\/name-aliases$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { synonymsToText } = await import("../synonyms.ts");
      const { loadNameAliases } = await import("../core/name-aliases.ts");
      return { text: synonymsToText(await loadNameAliases(ctx.db)) };
    },
  ],
  [
    "PUT",
    /^\/admin\/name-aliases$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ text?: unknown }>(ctx.req);
      const { parseSynonymText } = await import("../synonyms.ts");
      const { saveNameAliases } = await import("../core/name-aliases.ts");
      const groups = parseSynonymText(typeof body.text === "string" ? body.text.slice(0, 20000) : "");
      await saveNameAliases(ctx.db, groups);
      await audit(ctx.db, s.sub, "name_aliases.save", "setting", "name_aliases", String(groups.length)).run();
      return { ok: true, groups: groups.length };
    },
  ],
];
