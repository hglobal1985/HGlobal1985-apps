import { previewMeta } from "../preview.ts";
/** 行動大學 API 路由：系統：健康檢查、版本、設定、錯誤回報、名言、公告、使用統計回報、搜尋索引（杜杜龍 2026-11-27 從 api.ts 拆出；順序會影響比對，同一檔內照原本順序）。 */
import { DEMO_MEMBERS, type Announcement } from "../contract.ts";
import { centerKey, errorDigest, forgetMember, verifyWebhook, APP_ID } from "../central.ts";
import { autoSharerInfo, nameKey, sharerPhotos } from "../core/sharers.ts";
import { lessonMarkColsSql, lessonMarkFlags, searchLessonSql, viewScopeSql, type LessonMarkRow } from "../core/short-rules.ts";
import { loadConfig } from "../ui-config.ts";
import { isOwnerDevice, isOwnerNet, markOwnerNet, recordUsage } from "../usage.ts";
import { extraSharersView, parseExtraSharers, HOME_BC_KEY, REVIEW_FIELD_LABEL, SESSION_DAYS, type Session, audit, clientErrorHits, demoEnabled, fail, isOwnerSession, iso, memberOf, notify, notifyReviewResult, pubUrl, purgeMember, randomToken, ranks, readJson, requireSuperAdmin, sha256, usageHits, ytThumbOf } from "../api-core.ts";
import type { Handler } from "../api-core.ts";
import { bridgeNotices } from "../bridge-notices.ts";

export const systemRoutes: [string, RegExp, Handler][] = [
  ["GET", /^\/health$/, async () => ({ ok: true })],
  ["GET", /^\/ranks$/, async (ctx) => [...(await ranks(ctx.db)).values()]],
  ["GET", /^\/config$/, async (ctx) => ({ demoLogin: demoEnabled(ctx.env) })],
  // 正式站目前的程式版本（多個 AI 接手開發時，部署前用它確認自己的程式包含線上版本，才不會蓋掉別人的成果）。
  ["GET", /^\/version$/, async (ctx) => ({ sha: ctx.env.GIT_SHA ?? null, preview: previewMeta(ctx.env) })],
  // 前台錯誤回報（杜杜龍 2026-11-21）：使用者畫面出錯時 App 自動送來，只寫進 Cloudflare 錯誤紀錄（不存資料庫、不記會員身分），每週自動檢查會看。
  ["POST", /^\/client-errors$/, async (ctx) => {
    const ip = ctx.req.headers.get("cf-connecting-ip") ?? "";
    const now = Date.now();
    const hit = clientErrorHits.get(ip);
    if (hit && now - hit.at < 60_000 && hit.n >= 10) return { ok: true }; // 同一來源每分鐘最多 10 則，避免洗版
    clientErrorHits.set(ip, hit && now - hit.at < 60_000 ? { at: hit.at, n: hit.n + 1 } : { at: now, n: 1 });
    if (clientErrorHits.size > 500) clientErrorHits.delete(clientErrorHits.keys().next().value!);
    const b = await readJson<Record<string, unknown>>(ctx.req);
    const str = (k: string, max: number) => (typeof b[k] === "string" ? (b[k] as string).slice(0, max) : "");
    console.error("client error", JSON.stringify({ kind: str("kind", 20), message: str("message", 300), page: str("page", 200), platform: str("platform", 10), ua: str("ua", 200), extra: str("extra", 300), stack: str("stack", 1500) }));
    errorDigest.record(str("kind", 20), str("page", 200), ctx.defer); // 只累加種類＋頁面路徑＋次數，批次送中央週報（生態系統功能 3）
    return { ok: true };
  }],
  [
    "GET",
    /^\/demo-members$/,
    async (ctx) => {
      if (!demoEnabled(ctx.env)) fail(404, "not_found", "找不到這個 API");
      const rankMap = await ranks(ctx.db);
      return DEMO_MEMBERS.map((m) => ({ sub: m.sub, name: m.name, role: m.role, rank: rankMap.get(m.rankCode), demo: true }));
    },
  ],
  [
    "POST",
    /^\/auth\/demo$/,
    async (ctx) => {
      if (!demoEnabled(ctx.env)) fail(404, "not_found", "找不到這個 API");
      const { sub } = await readJson<{ sub?: string }>(ctx.req);
      const m = DEMO_MEMBERS.find((x) => x.sub === sub) ?? fail(400, "unknown_member", "請選擇測試會員");
      const token = randomToken();
      const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
      await ctx.db
        .prepare("INSERT INTO sessions (token_hash, member_sub, display_name, rank_code, role, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(await sha256(token), m.sub, m.name, m.rankCode, m.role, iso(expires))
        .run();
      const session: Session = { kind: "demo", sub: m.sub, name: m.name, rankCode: m.rankCode, role: m.role, roles: m.roles ?? [], hglobal: m.hglobal ?? false, center: m.center ? { key: centerKey(m.center), label: m.center } : null };
      return { token, member: memberOf(session, await ranks(ctx.db)) };
    },
  ],
  [
    "POST",
    /^\/auth\/logout$/,
    async (ctx) => {
      const token = /^Bearer (.+)$/.exec(ctx.req.headers.get("authorization") ?? "")?.[1];
      if (token) await ctx.db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
      return { ok: true };
    },
  ],
  // 內部橋接：繳作業系統通知頁讀行動大學指定類別的通知（APP_BRIDGE_SECRET；不走一般登入）
  ["POST", /^\/internal\/notices$/, async (ctx) => bridgeNotices(ctx)],
  // 人名網址：中央的夫妻名字關聯詞讀行動大學「還沒綁定會員的上台者」名字（串接指令 2026-12-11.4；APP_BRIDGE_SECRET，只讀、不存中央）
  ["GET", /^\/internal\/people$/, async (ctx) => (await import("../internal-people.ts")).internalPeople(ctx)],
  [
    "POST",
    /^\/central\/webhook$/,
    async (ctx) => {
      // 會員中心事件通知：驗簽 → 依事件編號去重 → 處理。5 秒內回 2xx。
      const secret = ctx.env.CENTRAL_WEBHOOK_SECRET;
      if (!secret) return fail(503, "not_configured", "尚未設定 webhook 金鑰");
      const raw = await ctx.req.text();
      if (!(await verifyWebhook(secret, ctx.req.headers.get("x-hg-timestamp"), ctx.req.headers.get("x-hg-signature"), raw))) return fail(401, "bad_signature", "簽章不正確");
      let ev: { id?: unknown; type?: unknown; member_id?: unknown; app_id?: unknown };
      try {
        ev = JSON.parse(raw);
      } catch {
        return fail(400, "invalid_request", "內容格式不正確");
      }
      if (typeof ev.id !== "string" || typeof ev.type !== "string" || (ev.app_id !== undefined && ev.app_id !== APP_ID)) return fail(400, "invalid_request", "內容格式不正確");
      const seen = await ctx.db.prepare("SELECT 1 AS x FROM central_events WHERE id = ?").bind(ev.id).first();
      if (seen) return { ok: true, duplicate: true };
      if (ev.type === "member.merged") {
        // 帳號合併（串接指令 2026-12-20.1，三、30）：把被併掉那位在行動大學的資料搬到保留的那位；可重複執行。
        const { kept, dropped } = ev as { kept?: unknown; dropped?: unknown };
        if (typeof kept === "string" && typeof dropped === "string") {
          const moved = await (await import("../core/member-merge.ts")).applyMerge(ctx.env, kept, dropped);
          await audit(ctx.db, "central", "member.merged", "member", kept, `dropped=${dropped} moved=${moved}`).run();
        }
      } else if (ev.type === "member.deleted" && typeof ev.member_id === "string") await purgeMember(ctx.db, ev.member_id, "central", "member.deleted_by_central");
      else if (ev.type === "member.profile_changed" && typeof ev.member_id === "string") {
        forgetMember(ev.member_id);
        // 獎銜、中心、系統被核准或改變時，通知本人。事件內容的欄位清單格式未確認，所以寬鬆讀取 fields／changed_fields／keys；
        // 同時把「有哪些欄位名稱」（不含值）記進稽核紀錄，方便對照中央實際格式。
        const evx = ev as Record<string, unknown>;
        const raw = [evx.fields, evx.changed_fields, evx.keys, evx.changed].flat().filter((x): x is string => typeof x === "string");
        await audit(ctx.db, "central", "webhook.profile_changed", "member", ev.member_id, Object.keys(evx).join(",").slice(0, 200) + "|" + raw.join(",").slice(0, 200)).run().catch(() => undefined);
        // 是不是寰宇（串接指令 2026-12-16.1）：hglobal 或 identity 變了就立刻重查這位（事件不帶值），相簿「非寰宇」名單下次開啟時重算。
        if (raw.some((k) => /(^|\.)(hglobal|identity)$/.test(k))) {
          const job = import("../core/member-hglobal.ts").then(async (m) => (await m.refreshHglobal(ctx.db, ctx.env, [ev.member_id as string]), await m.refreshNonHglobalCache(ctx.env))).catch(() => undefined);
          if (ctx.defer) ctx.defer(job);
          else await job;
        }
        const hit = raw.map((k) => k.replace(/^amway\./, "")).filter((k) => k in REVIEW_FIELD_LABEL);
        // 「申請有結果」通知 2 分鐘內只發一則（notifyReviewResult 內建）：配偶被連帶同步時，member.rank_synced 先到就不會再多一則。
        if (hit.length) await notifyReviewResult(ctx.db, ev.member_id, [...new Set(hit.map((k) => REVIEW_FIELD_LABEL[k]!))].join("、")).catch(() => undefined);
      } else if (ev.type === "member.rank_synced" && typeof ev.member_id === "string") {
        // 夫妻獎銜同步（串接指令 2026-12-11.4）：這位會員的獎銜因為配偶改了而被連帶同步（事件不帶值，新獎銜一律重新讀取）。
        // 只有收到這個事件才說「已與配偶同步」，不用 member.profile_changed 去猜。行動大學沒有顯示中央通知，所以這裡發一則站內通知；
        // 同一次寫入的 member.profile_changed 可能先到、已經發了「申請有結果了」，就把那一則換掉，不重複。
        forgetMember(ev.member_id);
        const since = new Date(Date.now() - 120_000).toISOString();
        await ctx.db.prepare("DELETE FROM notifications WHERE recipient_sub = ? AND type = 'apply' AND title LIKE '你的%申請有結果了' AND created_at > ?").bind(ev.member_id, since).run().catch(() => undefined);
        const dup = await ctx.db.prepare("SELECT 1 AS x FROM notifications WHERE recipient_sub = ? AND type = 'apply' AND title = '獎銜已與配偶同步' AND created_at > ?").bind(ev.member_id, since).first().catch(() => null);
        if (!dup) await notify(ctx.db, { sub: ev.member_id }, "apply", "獎銜已與配偶同步", "夫妻的獎銜一律相同：配偶的獎銜改了，您的也一起更新。到「設定」看最新的獎銜", "/settings").run().catch(() => undefined);
      } else if (ev.type === "eco.alert" && typeof ev.member_id === "string") {
        // 網站巡檢警報（串接指令 2026-11-27.8）：中央對每位超級管理員送一則；這裡發站內通知，手機推播由背景推播流程送出。
        const d = (ev as { detail?: { name?: unknown; alert?: unknown; note?: unknown } }).detail;
        if (d && typeof d.name === "string" && (d.alert === "down" || d.alert === "recovered")) {
          const title = `${d.alert === "down" ? "網站打不開" : "網站已恢復"}：${d.name.slice(0, 40)}`;
          await notify(ctx.db, { sub: ev.member_id }, "system", title, typeof d.note === "string" ? d.note.slice(0, 100) : "", "/notices").run().catch(() => undefined);
        }
      }
      // webhook.test 與不認得的事件：只回 2xx（容忍未來新增的事件）。
      await ctx.db.batch([
        ctx.db.prepare("INSERT OR IGNORE INTO central_events (id) VALUES (?)").bind(ev.id),
        ctx.db.prepare("DELETE FROM central_events WHERE received_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')"),
      ]);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/search-index$/,
    async (ctx) => {
      // 「全部課程」搜尋與「章節」模式用（另含只有附加檔案的「檔案」教材）：已上架課程每一堂的章節標題、分享者（姓名、獎銜、職稱）、日期、長度，
      // 登入時再帶「這位會員是否已完成」。公開資料（章節標題本來就顯示在課程頁），只回需要的欄位。
      const ranksP = ranks(ctx.db); // 獎銜表與下面的主查詢同時送出（2026-12-08：原本先查完獎銜表才查主資料，多一趟）
      const sub = ctx.session?.sub ?? "";
      const me = ctx.session;
      // 誰可以瀏覽：訪客只看「所有人」且沒勾「對訪客隱藏」的；登入者依身份；已報名的課程照常。
      const scopeSql = viewScopeSql(me);
      const [{ results }, rankMap] = await Promise.all([
        ctx.db
        .prepare(
          `SELECT l.id AS id, l.course_id AS courseId, l.position AS position, l.title, l.sharer, l.sharer_rank AS sharerRank, l.sharer_title AS sharerTitle, l.extra_sharers AS extra, c.show_lesson_dates AS showDates, COALESCE(l.event_date, c.event_start) AS eventDate, ${lessonMarkColsSql("l", "c")}, c.is_list AS isList, l.kind AS lessonKind, l.duration_minutes AS minutes, l.media_type AS mediaType, l.media_ref AS mediaRef, l.cover_key AS coverKey, l.frame_key AS frameKey, l.art_version AS artVersion, (SELECT p.completed_at FROM lesson_progress p WHERE p.lesson_id = l.id AND p.member_sub = ? LIMIT 1) AS doneAt, (SELECT b.id FROM lessons b WHERE b.course_id = l.course_id AND b.kind = 'section' AND b.position < l.position ORDER BY b.position DESC LIMIT 1) AS blockId, (SELECT SUM(fs.size) FROM lesson_attachments fs WHERE fs.lesson_id = l.id AND fs.kind = 'file') AS fileBytes FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND ${scopeSql} AND ${searchLessonSql()} ORDER BY l.course_id, l.position`,
        )
        .bind(...(me && me.role !== "admin" ? [sub, sub] : [sub]))
        .all<{ id: string; courseId: string; position: number; title: string; sharer: string; sharerRank: string; sharerTitle: string; extra: string; showDates: number; eventDate: string | null; isList: number; lessonKind: string; minutes: number; mediaType: string; mediaRef: string | null; coverKey: string | null; frameKey: string | null; artVersion: number; doneAt: string | null; blockId: string | null; fileBytes: number | null } & LessonMarkRow>(),
        ranksP,
      ]);
      // 分享者獎銜／頭銜（向中央讀）與人物封面照互不相依，同時查。
      // 音檔的小圖＝分享者的人物封面照，每次隨機挑一張（杜杜龍 2026-12-07：搜尋結果也要隨機，和課程頁一致）。
      const audioKeys = [...new Set(results.filter((r) => r.mediaType === "audio" && r.sharer.trim()).map((r) => nameKey(r.sharer.trim())))];
      const [auto, people] = await Promise.all([
        autoSharerInfo(ctx.db, ctx.env, results.flatMap((r) => [r.sharer, ...parseExtraSharers(r.extra).map((x) => x.name)]).filter(Boolean)).catch(() => new Map<string, { rankName: string; title: string; linked?: boolean; legal?: string }>()),
        audioKeys.length ? sharerPhotos(ctx.db, audioKeys).catch(() => null) : Promise.resolve(null),
      ]);
      const personPhoto = (r: { mediaType: string; sharer: string }) => {
        const urls = r.mediaType === "audio" && r.sharer.trim() ? people?.get(nameKey(r.sharer.trim()))?.urls : undefined;
        return urls?.length ? urls[Math.floor(Math.random() * urls.length)]! : null;
      };
      return {
        lessons: results.map((r) => ({
          id: r.id,
          courseId: r.courseId,
          position: r.position,
          title: r.title,
          sharer: r.sharer,
          sharerShown: auto.get(nameKey(r.sharer.trim()))?.legal || undefined, // 非會員上台者的真實姓名（杜杜龍 2026-12-10）
          // 已綁定會員的分享者：沒手動填獎銜／職稱就自動用中央會員資料（手動優先）。
          sharerRankName: rankMap.get(r.sharerRank)?.name || auto.get(nameKey(r.sharer.trim()))?.rankName || "",
          sharerTitle: ((a) => (a?.linked ? a.title : r.sharerTitle || a?.title || ""))(auto.get(nameKey(r.sharer.trim()))), // 已綁定會員一律顯示會員資料的職稱（杜杜龍 2026-12-10）
          extraSharers: extraSharersView(r.extra, rankMap).map((x) => ((a) => ({ ...x, title: a?.linked ? a.title : x.title || a?.title || "", ...(a?.legal ? { shown: a.legal } : {}), rankName: x.rankName || a?.rankName || "" }))(auto.get(nameKey(x.name.trim())))), // 獎銜空白＝跟著會員最新獎銜；職稱空白＝用這個人資料上的職稱（杜杜龍 2026-12-13）
          showLessonDates: r.showDates === 1,
          eventDate: r.eventDate,
          // 縮圖右上角小圖示的旗標：主題、總結、短片、檔案（沒有影音、只有附加檔案；列表「檔案」眼睛鈕也看它）、音檔——全站同一份（short-rules.ts 的 lessonMarkFlags，杜杜龍 2026-12-08）。
          ...(({ hostUnit: _h, ...f }) => f)(lessonMarkFlags(r)),
          isMaterial: true, // 章節已統一成教材（杜杜龍 2026-12-11）；欄位保留給舊版 App
          blockId: r.blockId ?? null,
          ...(r.mkFile === 1 && r.fileBytes ? { fileBytes: r.fileBytes } : {}),
          minutes: r.minutes,
          // 上傳的封面優先；再來是影片固定縮圖（指定開始時間那一秒，杜杜龍 2026-12-10）；沒有且是 YouTube 影片＝YouTube 縮圖（杜杜龍 2026-11-25）；其餘留空，畫面改用課程封面。
          coverUrl: (r.coverKey ? null : personPhoto(r)) ?? (r.coverKey ? pubUrl(r.coverKey, r.artVersion) : r.frameKey ? pubUrl(r.frameKey, 0) : ytThumbOf(r.mediaType, r.mediaRef)),
          ready: r.mkFile === 1 || (r.mediaType !== "demo" && !!r.mediaRef) || r.minutes > 0,
          completed: !!r.doneAt,
          // 看完的時間（「我」頁「已完成」依最新看完排序，杜杜龍 2026-12-08）
          ...(r.doneAt ? { completedAt: r.doneAt } : {}),
        })),
      };
    },
  ],
  ["GET", /^\/ui-config$/, async (ctx) => loadConfig(ctx.db)],
  // 編輯面板區塊順序（杜杜龍 2026-12-11）：全站一份「區塊標題」先後清單；超級管理員在任何編輯面板上移／下移區塊就改這份。公開讀取（排版用，沒有機密）。
  ["GET", /^\/block-order$/, async (ctx): Promise<{ order: string[] }> => ({ order: await loadBlockOrder(ctx.db) })],
  [
    "PUT",
    /^\/admin\/block-order$/,
    async (ctx): Promise<{ order: string[] }> => {
      const s = requireSuperAdmin(ctx);
      const body = await readJson<{ order?: unknown }>(ctx.req);
      const order = [...new Set((Array.isArray(body.order) ? body.order : []).filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 60)).filter(Boolean))].slice(0, 500);
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES ('block_order', ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(JSON.stringify(order)),
        audit(ctx.db, s.sub, "block_order.set", "ui_settings", "block_order", String(order.length)),
      ]);
      return { order };
    },
  ],
  // 使用統計（杜杜龍 2026-11-22）：App 匿名回報裝置、系統、時段與首頁卡片點閱（訪客也可；格式不對就略過）；管理員交叉查詢。
  ["POST", /^\/usage$/, async (ctx) => {
    const ip = ctx.req.headers.get("cf-connecting-ip") ?? "";
    const now = Date.now();
    const hit = usageHits.get(ip);
    if (hit && hit.t > now - 60_000 && hit.n >= 60) return { ok: true };
    usageHits.set(ip, hit && hit.t > now - 60_000 ? { t: hit.t, n: hit.n + 1 } : { t: now, n: 1 });
    if (usageHits.size > 2000) usageHits.clear();
    const body = await readJson<Record<string, unknown>>(ctx.req).catch(() => ({}) as Record<string, unknown>);
    // 杜杜龍本人的操作不列入統計（2026-11-23）：管理員帳號、管理員用過的裝置（App 帶 owner=1）、管理員用過的網路（無痕／未登入也認得）。
    const adminNow = isOwnerSession(ctx.session);
    if (adminNow) await markOwnerNet(ctx.db, ip).catch(() => undefined);
    const mine = adminNow || body.owner === 1 || (await isOwnerNet(ctx.db, ip).catch(() => false)) || (await isOwnerDevice(ctx.db, body.fp, ip).catch(() => false));
    await recordUsage(ctx.db, body, mine).catch(() => undefined);
    return { ok: true };
  }],
  // 管理員登入後，App 通知一次：記下這個網路（裝置記號由 App 自己存）。
  ["POST", /^\/usage\/owner$/, async (ctx) => {
    if (!isOwnerSession(ctx.session)) return { ok: false };
    await markOwnerNet(ctx.db, ctx.req.headers.get("cf-connecting-ip") ?? "").catch(() => undefined);
    return { ok: true };
  }],
  [
    "GET",
    /^\/quotes\/random$/,
    async (ctx) => {
      const r = await ctx.db.prepare("SELECT body FROM quotes ORDER BY RANDOM() LIMIT 1").first<{ body: string }>();
      return { text: r?.body ?? null };
    },
  ],
  [
    "GET",
    /^\/announcements$/,
    async (ctx) => {
      // 首頁跑馬燈：公開（未登入也看得到）；資料來自統一的公告表（範圍＝首頁，新的在前）。
      const { results } = await ctx.db.prepare("SELECT id, body FROM center_broadcasts WHERE center_key = ? ORDER BY created_at DESC, rowid DESC LIMIT 20").bind(HOME_BC_KEY).all<{ id: string; body: string }>();
      return results.map((r): Announcement => ({ id: r.id, text: r.body, enabled: true }));
    },
  ],
];

/** 編輯面板區塊順序（ui_settings.block_order，JSON 字串陣列）。 */
async function loadBlockOrder(db: import("../d1.ts").D1Database): Promise<string[]> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = 'block_order'").first<{ value: string }>().catch(() => null);
  try {
    const v = JSON.parse(row?.value ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
