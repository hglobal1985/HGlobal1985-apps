/** 行動大學 API 路由：分享者（講師）與會員綁定、我的上台（杜杜龍 2026-12-06）。規則見 docs/rules/member-central.md。 */
import { lookupAvatar, lookupDisplayName, lookupLegalNames, lookupMemberCard, lookupPublicCodes, lookupSharerRank, resolvePublicCode, staffSearch } from "../central.ts";
import { ownLists } from "../my-lists.ts";
import { autoSharerInfo } from "../core/sharers.ts";
import { parseExtraSharers } from "../core/library.ts";
import { audit, fail, listCourses, nameKey, readJson, requireMember, requireSuperAdmin, sharerCourseIds, sharerIndex } from "../api-core.ts";
import type { Handler } from "../api-core.ts";

/** 未綁定會員的分享者臨時網址：speaker＋隨機數字（杜杜龍 2026-12-07 改：從 2 位數開始，某個位數用掉一半就改用多一位，永遠不會不夠用）；一個名字永遠同一組，綁定後仍保留。舊的 7 位數編號已永久撤銷（migration 0171）。 */
async function tempCodes(db: import("../d1.ts").D1Database, keys: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const r of (await db.prepare("SELECT code, name_key FROM sharer_codes").all<{ code: string; name_key: string }>()).results) out.set(r.name_key, r.code);
  const used = new Set(out.values());
  const fresh: [string, string][] = [];
  for (const k of new Set(keys)) {
    if (!k || out.has(k)) continue;
    let digits = 2;
    while ([...used].filter((u) => u.length === 7 + digits).length >= 10 ** digits / 2) digits++; // 這個位數用掉一半就多加一位
    let code = "";
    do code = `speaker${String(Math.floor((crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32) * 10 ** digits)).padStart(digits, "0")}`;
    while (used.has(code));
    used.add(code);
    out.set(k, code);
    fresh.push([code, k]);
  }
  for (let i = 0; i < fresh.length; i += 50) await db.batch(fresh.slice(i, i + 50).map(([c, k]) => db.prepare("INSERT OR IGNORE INTO sharer_codes (code, name_key) VALUES (?, ?)").bind(c, k)));
  return out;
}

type Link = { name_key: string; sharer_name: string; member_sub: string; member_name: string };

export const sharersRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/people$/,
    async (ctx) => {
      // 會員個人頁（杜杜龍 2026-12-06）：?sub=會員編號（sub）或 ?name=分享者名字。需登入。
      // 分享者分頁＝他（依名字）分享過、且你看得到的教材；學員分頁＝學習中／已完成的課程、成就、留言（只列你看得到的課程、未隱藏的留言）。
      const me = requireMember(ctx);
      const url = ctx.url;
      let sub = (url.searchParams.get("sub") ?? "").trim();
      let name = (url.searchParams.get("name") ?? "").trim().slice(0, 60);
      const code = (url.searchParams.get("code") ?? "").trim();
      if (/^speaker\d{2,}$/i.test(code)) {
        // 分享者臨時網址：已綁定會員就改看會員，否則用名字。
        const k = (await ctx.db.prepare("SELECT name_key FROM sharer_codes WHERE code = ?").bind(code.toLowerCase()).first<{ name_key: string }>())?.name_key;
        if (!k) fail(404, "not_found", "找不到會員");
        const lk = (await ctx.db.prepare("SELECT sharer_name, member_sub FROM sharer_links WHERE name_key = ?").bind(k).first<{ sharer_name: string; member_sub: string }>()) ?? null;
        if (lk) sub = lk.member_sub;
        else name = (await sharerIndex(ctx.db)).get(k!)?.name ?? "";
        if (!lk && !name) fail(404, "not_found", "找不到會員");
      } else if (code) {
        // 用公開網址代碼找會員（TW9475831）：夫妻共用同一編號時回兩位讓使用者選；查不到一律「找不到會員」、不說原因。
        const subs = await resolvePublicCode(ctx.env.CENTRAL_SERVICE_SECRET, code);
        if (!subs.length) fail(404, "not_found", "找不到會員");
        if (subs.length > 1) {
          const ph = subs.map(() => "?").join(",");
          const pr = (await ctx.db.prepare(`SELECT sub, name, avatar FROM member_profiles WHERE sub IN (${ph})`).bind(...subs).all<{ sub: string; name: string; avatar: string }>()).results;
          return { choices: subs.map((x) => ({ sub: x, name: pr.find((p) => p.sub === x)?.name ?? "會員", avatar: pr.find((p) => p.sub === x)?.avatar || null })) };
        }
        sub = subs[0]!;
      }
      const links = (await ctx.db.prepare("SELECT name_key, sharer_name, member_sub FROM sharer_links").all<{ name_key: string; sharer_name: string; member_sub: string }>()).results;
      if (!sub && name) sub = links.find((l) => l.name_key === nameKey(name))?.member_sub ?? "";
      if (!sub && !name) fail(400, "bad_request", "請指定會員或上台者");
      const keys = new Set(links.filter((l) => l.member_sub === sub && sub).map((l) => l.name_key));
      if (name) keys.add(nameKey(name));
      const profile = sub ? await ctx.db.prepare("SELECT name, avatar FROM member_profiles WHERE sub = ?").bind(sub).first<{ name: string; avatar: string }>() : null;
      if (!name) name = links.find((l) => l.member_sub === sub)?.sharer_name ?? profile?.name ?? "";
      // 本站沒存過這位會員（沒登入過行動大學）：向中央讀顯示名稱，再不行用本名，避免頁首只顯示「會員」。
      if (!name && sub) name = (await lookupDisplayName(ctx.env.CENTRAL_SERVICE_SECRET, sub)) || [...(await lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => new Map<string, string>())).values()][0] || "";
      const scopeSql =
        me.role === "admin"
          ? "c.view_scope NOT IN ('link_login', 'link_guest')"
          : `(c.view_scope IN ('all', 'members'${me.hglobal ? ", 'hglobal'" : ""}${me.center ? ", 'center'" : ""}) OR (c.view_scope NOT IN ('link_login', 'link_guest') AND c.id IN (SELECT course_id FROM enrollments WHERE member_sub = ?)))`;
      const scopeArgs = me.role === "admin" ? [] : [me.sub];
      const pubUrl = (key: string | null, v: number | null) => (key ? `/api/v2/media/pub?k=${encodeURIComponent(key)}&v=${v ?? 0}` : null);
      const rows = (
        await ctx.db
          .prepare(`SELECT l.id, l.course_id AS courseId, c.title AS courseTitle, l.title, l.position, (SELECT s.id FROM lessons s WHERE s.course_id = l.course_id AND s.kind = 'section' AND s.position < l.position ORDER BY s.position DESC LIMIT 1) AS blockId, l.sharer, l.extra_sharers AS extra, l.duration_minutes AS minutes, COALESCE(l.event_date, c.event_start) AS eventDate, COALESCE(l.cover_key, c.cover_key, c.edm_key) AS coverKey, COALESCE(CASE WHEN l.cover_key IS NOT NULL THEN l.art_version END, c.art_version) AS coverVer FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND ${scopeSql} AND (l.kind = 'chapter' OR (l.kind = 'material' AND l.media_type <> 'demo')) AND (l.sharer <> '' OR l.extra_sharers <> '[]') ORDER BY eventDate DESC, l.course_id, l.position`)
          .bind(...scopeArgs)
          .all<{ id: string; courseId: string; courseTitle: string; title: string; position: number; blockId: string | null; sharer: string; extra: string; eventDate: string | null; minutes: number | null; coverKey: string | null; coverVer: number | null }>()
      ).results.filter((r) => [r.sharer, ...parseExtraSharers(r.extra).map((x) => x.name)].some((n) => keys.has(nameKey(n))));
      const sharer = rows.length ? { lessons: rows.map((r) => ({ coverUrl: pubUrl(r.coverKey, r.coverVer), block: r.blockId, id: r.id, courseId: r.courseId, courseTitle: r.courseTitle, title: r.title, minutes: r.minutes ?? 0, eventDate: r.eventDate?.slice(0, 10) ?? null })), courses: new Set(rows.map((r) => r.courseId)).size } : null;
      let learner: unknown = null;
      if (sub) {
        const lessonCnt = `(SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND (l.kind = 'chapter' OR (l.kind = 'material' AND l.is_full = 0 AND l.media_ref IS NOT NULL AND l.media_type <> 'demo' AND c.is_list = 1)))`;
        const [courses, ach, cm] = await Promise.all([
          ctx.db
            .prepare(`SELECT c.id, c.title, ${lessonCnt} AS total, (SELECT COUNT(*) FROM lesson_progress p WHERE p.course_id = c.id AND p.member_sub = ?) AS done, (SELECT MAX(completed_at) FROM lesson_progress p WHERE p.course_id = c.id AND p.member_sub = ?) AS last, COALESCE(c.cover_key, c.edm_key) AS coverKey, c.art_version AS coverVer FROM courses c WHERE c.status = 'published' AND c.is_list = 0 AND ${scopeSql} AND EXISTS (SELECT 1 FROM lesson_progress p WHERE p.course_id = c.id AND p.member_sub = ?) ORDER BY last DESC LIMIT 100`)
            .bind(sub, sub, ...scopeArgs, sub)
            .all<{ id: string; title: string; total: number; done: number; last: string; coverKey: string | null; coverVer: number | null }>(),
          ctx.db.prepare("SELECT a.id, a.name, a.icon, a.description, a.condition_type AS type, a.threshold, a.feature, (SELECT title FROM courses WHERE id = a.course_id) AS courseTitle, (SELECT title FROM lessons WHERE id = a.lesson_id) AS lessonTitle, m.earned_at AS earnedAt FROM member_achievements m JOIN achievements a ON a.id = m.achievement_id WHERE m.member_sub = ? AND a.active = 1 ORDER BY m.earned_at DESC").bind(sub).all<{ id: string; name: string; icon: string; description: string; type: string; threshold: number; feature: string | null; courseTitle: string | null; lessonTitle: string | null; earnedAt: string }>(),
          ctx.db
            .prepare(`SELECT k.id, k.course_id AS courseId, c.title AS courseTitle, k.body, k.created_at AS at FROM course_comments k JOIN courses c ON c.id = k.course_id WHERE k.member_sub = ? AND k.status = 'visible' AND c.status = 'published' AND ${scopeSql} ORDER BY k.created_at DESC LIMIT 100`)
            .bind(sub, ...scopeArgs)
            .all<{ id: string; courseId: string; courseTitle: string; body: string; at: string }>(),
        ]);
        const c = courses.results.map((r) => ({ coverUrl: pubUrl(r.coverKey, r.coverVer), id: r.id, title: r.title, total: r.total, done: r.done, last: r.last }));
        learner = { learning: c.filter((x) => !(x.total > 0 && x.done >= x.total)), completed: c.filter((x) => x.total > 0 && x.done >= x.total), achievements: ach.results, comments: cm.results };
      }
      // 網址：有會員編號用會員代碼；否則用臨時網址（speaker＋亂數）。
      const pub = sub ? ((await lookupPublicCodes(ctx.env.CENTRAL_SERVICE_SECRET, [sub])).get(sub) ?? null) : null;
      const nk = [...keys][0];
      const shownCode = pub ?? (nk && sharer ? ((await tempCodes(ctx.db, [nk])).get(nk) ?? null) : null);
      const lists = sub ? await ownLists(ctx.db, sub) : [];
      const bookcase = sub ? ((await ctx.db.prepare("SELECT number FROM libraries WHERE member_sub = ?").bind(sub).first<{ number: string }>())?.number ?? null) : null;
      const info = sub && name ? (await autoSharerInfo(ctx.db, ctx.env, [name]).catch(() => new Map<string, { rankName: string; title: string }>())).get(nameKey(name)) : undefined;
      const secret = ctx.env.CENTRAL_SERVICE_SECRET;
      // 頭像資訊卡第二行（杜杜龍 2026-12-07）：年資（加入日期）・會員編號（公開網址代碼去掉國碼）・中心；讀不到的就不顯示，只放記憶體不保存。
      const [rank, card, avatar] = await Promise.all([
        sub ? lookupSharerRank(secret, sub).catch(() => null) : null,
        sub ? lookupMemberCard(secret, sub) : null,
        profile?.avatar ? profile.avatar : sub ? lookupAvatar(secret, sub).catch(() => "") : "",
      ]);
      return { rank, title: info?.title ?? "", name, sub: sub || null, avatar: avatar || null, card, self: sub === me.sub, code: shownCode, lists, bookcase, sharer, learner };
    },
  ],
  [
    "GET",
    /^\/admin\/sharers$/,
    async (ctx) => {
      // 所有出現過的分享者名字（含出現幾門課、幾堂）與綁定狀態；超級管理員專用。
      requireSuperAdmin(ctx);
      const [idx, links, dates] = await Promise.all([
        sharerIndex(ctx.db),
        ctx.db.prepare("SELECT name_key, sharer_name, member_sub, member_name FROM sharer_links").all<Link>(),
        ctx.db.prepare("SELECT l.sharer, l.extra_sharers, COALESCE(l.event_date, c.event_start) AS d FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.sharer <> '' OR l.extra_sharers <> '[]'").all<{ sharer: string; extra_sharers: string; d: string | null }>(),
      ]);
      // 每位分享者最近一次出現的日期（教材日期，沒有就用課程開始日）。
      const lastDates = new Map<string, string>();
      for (const r of dates.results) {
        if (!r.d) continue;
        for (const n of [r.sharer, ...parseExtraSharers(r.extra_sharers).map((x) => x.name)]) {
          const k = nameKey(n);
          if (k && (lastDates.get(k) ?? "") < r.d) lastDates.set(k, r.d);
        }
      }
      const linked = new Map(links.results.map((l) => [l.name_key, l]));
      // 已綁定、但教材還沒存這個名字（例如編輯中先按「綁定會員」）的也要列出，畫面才會立刻顯示「已綁定」（杜杜龍 2026-12-05 回報要儲存重進才顯示）。
      const rows = [...idx.entries()].map(([k, e]) => ({ k, name: e.name, courses: e.courses.size, lessons: e.lessons }));
      for (const l of links.results) if (!idx.has(l.name_key)) rows.push({ k: l.name_key, name: l.sharer_name, courses: 0, lessons: 0 });
      const [codes, temps] = await Promise.all([lookupPublicCodes(ctx.env.CENTRAL_SERVICE_SECRET, links.results.map((l) => l.member_sub)), tempCodes(ctx.db, rows.map((r) => r.k))]);
      const sharers = rows
        .map(({ k, name, courses, lessons }) => ({ key: k, name, courses, lessons, lastDate: lastDates.get(k)?.slice(0, 10) ?? null, code: (linked.has(k) ? codes.get(linked.get(k)!.member_sub) : null) ?? temps.get(k) ?? null, tempCode: temps.get(k) ?? null, link: linked.has(k) ? { memberSub: linked.get(k)!.member_sub, memberName: linked.get(k)!.member_name } : null }))
        .sort((a, b) => Number(!!a.link) - Number(!!b.link) || b.lessons - a.lessons || a.name.localeCompare(b.name, "zh-Hant"));
      return { sharers };
    },
  ],
  [
    "GET",
    /^\/admin\/sharers\/suggestions$/,
    async (ctx) => {
      // 自動比對（方案四）：還沒綁定的分享者名字，優先和「用過行動大學的會員」的本名比對（本名沒有人相符才看暱稱），完全相同者列成建議，由超級管理員確認。
      // 本名只在這一次比對時向會員中心讀（不存、不寫日誌）。
      requireSuperAdmin(ctx);
      const [idx, links, pool] = await Promise.all([
        sharerIndex(ctx.db),
        ctx.db.prepare("SELECT name_key FROM sharer_links").all<{ name_key: string }>(),
        ctx.db.prepare("SELECT sub, name, avatar FROM member_profiles WHERE name <> '' ORDER BY updated_at DESC LIMIT 2000").all<{ sub: string; name: string; avatar: string }>(),
      ]);
      const done = new Set(links.results.map((l) => l.name_key));
      const wanted = new Set([...idx.keys()].filter((k) => !done.has(k)));
      const legal = new Map<string, string>();
      const chunks: string[][] = [];
      for (let i = 0; i < pool.results.length; i += 100) chunks.push(pool.results.slice(i, i + 100).map((p) => p.sub));
      for (const m of await Promise.all(chunks.map((c) => lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, c).catch(() => new Map<string, string>())))) for (const [k, v] of m) legal.set(k, v);
      const out: { key: string; name: string; lessons: number; candidates: { sub: string; name: string; legalName: string; avatar: string | null; by: "legal" | "nick" }[] }[] = [];
      for (const k of wanted) {
        const cands: { sub: string; name: string; legalName: string; avatar: string | null; by: "legal" | "nick" }[] = [];
        for (const p of pool.results) {
          const ln = legal.get(p.sub) ?? "";
          const by = nameKey(ln) === k ? "legal" : nameKey(p.name) === k ? "nick" : null;
          if (by) cands.push({ sub: p.sub, name: p.name, legalName: ln, avatar: p.avatar || null, by });
        }
        // 優先核對「本名」（杜杜龍 2026-12-06）：有本名相符的會員就只列他們；完全沒有才退而求其次列暱稱相符的。
        const legalHits = cands.filter((x) => x.by === "legal");
        const use = legalHits.length ? legalHits : cands;
        if (use.length) out.push({ key: k, name: idx.get(k)!.name, lessons: idx.get(k)!.lessons, candidates: use.slice(0, 5) });
      }
      // 還沒用過行動大學的會員不在本站名單：沒有找到建議的分享者名字，再向會員中心依暱稱查（完全相同才列；暱稱與本名都以會員中心為準，不存）。
      // 一次最多查 60 個名字（出現堂數多的優先）、同時 10 個，避免拖慢；已用本站名單找到的不再查。
      const token = ctx.session?.kind === "central" ? ctx.session.token : null;
      if (token) {
        const found = new Set(out.map((o) => o.key));
        const todo = [...wanted].filter((k) => !found.has(k) && [...idx.get(k)!.name].length >= 2).sort((a, b) => idx.get(b)!.lessons - idx.get(a)!.lessons).slice(0, 60);
        const hits: { key: string; m: { memberId: string; name: string; center: string } }[] = [];
        for (let i = 0; i < todo.length; i += 10) {
          const part = await Promise.all(
            todo.slice(i, i + 10).map(async (k) => {
              const st = await staffSearch(token, idx.get(k)!.name).catch(() => null);
              return (st?.members ?? []).filter((m) => nameKey(m.name) === k).map((m) => ({ key: k, m }));
            }),
          );
          for (const h of part.flat()) hits.push(h);
        }
        const names = hits.length ? await lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, [...new Set(hits.map((h) => h.m.memberId))].slice(0, 200)).catch(() => new Map<string, string>()) : new Map<string, string>();
        const by = new Map<string, { sub: string; name: string; legalName: string; avatar: string | null; by: "legal" | "nick" }[]>();
        for (const h of hits) {
          const list = by.get(h.key) ?? [];
          if (list.length < 5) list.push({ sub: h.m.memberId, name: h.m.name, legalName: names.get(h.m.memberId) ?? "", avatar: null, by: "nick" });
          by.set(h.key, list);
        }
        for (const [k, cands] of by) out.push({ key: k, name: idx.get(k)!.name, lessons: idx.get(k)!.lessons, candidates: cands });
      }
      return { suggestions: out.sort((a, b) => a.candidates.length - b.candidates.length || b.lessons - a.lessons) };
    },
  ],
  [
    "POST",
    /^\/admin\/sharers\/link$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ name?: unknown; memberSub?: unknown; memberName?: unknown }>(ctx.req);
      const name = String(b.name ?? "").trim().slice(0, 60);
      const sub = String(b.memberSub ?? "").trim().slice(0, 80);
      const mname = String(b.memberName ?? "").trim().slice(0, 60);
      if (!name || !sub) fail(400, "invalid_input", "請選擇上台者與會員");
      await ctx.db
        .prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name, created_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(name_key) DO UPDATE SET member_sub = ?3, member_name = ?4, created_by = ?5, created_at = datetime('now')")
        .bind(nameKey(name), name, sub, mname, s.sub)
        .run();
      await audit(ctx.db, s.sub, "sharer.link", "sharer", nameKey(name), sub).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/admin\/sharers\/unlink$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ name?: unknown }>(ctx.req);
      const name = String(b.name ?? "").trim();
      if (!name) fail(400, "invalid_input", "請選擇上台者");
      await ctx.db.prepare("DELETE FROM sharer_links WHERE name_key = ?").bind(nameKey(name)).run();
      await audit(ctx.db, s.sub, "sharer.unlink", "sharer", nameKey(name)).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/my\/success-path$/,
    async (ctx) => {
      // 我的上台：這位會員本人分享過的課程卡（每門課一張，同系列不合併）；沒有綁定就是空的，前端不顯示這一條。
      const s = requireMember(ctx);
      const ids = await sharerCourseIds(ctx.db, s.sub);
      if (!ids.size) return { courses: [] };
      const all = (await listCourses(ctx, false)).filter((c) => ids.has(c.id));
      // 每門課附上「他分享的第一堂」所在的區塊編號（shareBlock）與那一堂的編號（shareLesson）：前端點卡片直接跳到那一堂，
      // 只把那一列教材標成金色（杜杜龍 2026-12-05：不要框整個區塊）。
      const keys = new Set((await ctx.db.prepare("SELECT name_key FROM sharer_links WHERE member_sub = ?").bind(s.sub).all<{ name_key: string }>()).results.map((r) => r.name_key));
      const blockOf = new Map<string, string>();
      const lessonOf = new Map<string, string>();
      if (all.length) {
        const mark = all.map(() => "?").join(",");
        const { results } = await ctx.db
          .prepare(`SELECT id, course_id, kind, sharer, extra_sharers FROM lessons WHERE course_id IN (${mark}) ORDER BY course_id, position`)
          .bind(...all.map((c) => c.id))
          .all<{ id: string; course_id: string; kind: string; sharer: string; extra_sharers: string }>();
        const head = new Map<string, string>();
        for (const r of results) {
          if (r.kind === "section") head.set(r.course_id, r.id);
          if (lessonOf.has(r.course_id) || r.kind === "section") continue;
          if (![r.sharer, ...parseExtraSharers(r.extra_sharers).map((x) => x.name)].some((n) => n.trim() && keys.has(nameKey(n)))) continue;
          lessonOf.set(r.course_id, r.id);
          if (head.has(r.course_id)) blockOf.set(r.course_id, head.get(r.course_id)!);
        }
      }
      return { courses: all.map((c) => ({ ...c, shareBlock: blockOf.get(c.id) ?? null, shareLesson: lessonOf.get(c.id) ?? null })) };
    },
  ],
];
