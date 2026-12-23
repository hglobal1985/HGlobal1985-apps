import type { D1Database } from "../d1.ts";
import { lockerCodePath } from "../core/locker-code.ts";
import { memberFaces } from "../core/member-faces.ts";
import { founderSubs, isFounder } from "../core/founder.ts";
import { cardView } from "../core/member-card.ts";
/** 行動大學 API 路由：分享者（講師）與會員綁定、我的上台（杜杜龍 2026-12-06）。規則見 docs/rules/member-central.md。 */
import { type RankBadgeInfo, badgeArtOf, restyleRank, viewerBadgeLookup, rankBadges, rankOptionList, lookupAvatar, cachedEducationSystem, lookupCenterLabels, lookupDisplayName, lookupLegalNames, lookupMemberCard, lookupPublicCodes, lookupSharerRank, lookupSharerTitles, prefetchMemberFields, lookupJoinDate, resolvePublicCodeInfo, staffSearch, mayManageStaff, PEOPLE_FIELD, peopleCall, peopleError, personKey, toPerson, forgetMember } from "../central.ts";
import { shrinkImage } from "../image-store.ts";
import { sniffImage } from "../media.ts";
import { ownLists } from "../my-lists.ts";
import { autoSharerInfo, hglobalPeople, personPhotoAlbumIds, uplineNameIndex, emptySharerDefaults, isStageLesson, parseSharerDefaults, rememberPerson, SHARER_DEFAULT_KEYS, sharerDefaultsOf, sharerPersonOf, soundCacheReset, memberPhotoMap, memberPhotoReset, stageLessonSql, type SharerDefaults } from "../core/sharers.ts";
import { changedFields, cleanAliases, personBody, requirePeopleWriter } from "../core/people-registry.ts";
import { parseExtraSharers } from "../core/course-fields.ts";
import { lessonMarkColsSql, lessonMarkFlags, type LessonMarkRow } from "../core/short-rules.ts";
import { audit, busy, fail, listCourses, nameKey, pubUrl, randomId, ranks, readJson, requireMember, requireSuperAdmin, rightsOf, sharerIndex, sharerPhotos } from "../api-core.ts";
import type { PersonCard } from "../contract.ts";
import { learnLessonSql } from "../lesson-kind.ts";
import type { D1PreparedStatement } from "../d1.ts";
import type { Ctx, Handler, Session } from "../api-core.ts";
import { dropImage } from "../core/image-store.ts";

/** 人物照可以由誰上傳／修改／移除：超級管理員、能編輯課程的人（音檔編輯頁上傳人物照＝同一個功能），以及**已綁定這個分享者名字的會員本人**（杜杜龍 2026-12-07）。 */
export async function requirePhotoEditor(ctx: Ctx, nameKeyOf: string): Promise<Session> {
  const s = requireMember(ctx);
  if (s.role === "admin" || s.roles.includes("super_admin")) return s;
  if (nameKeyOf && (await ctx.db.prepare("SELECT 1 AS ok FROM sharer_links WHERE name_key = ? AND member_sub = ?").bind(nameKeyOf, s.sub).first())) return s;
  if (!(await rightsOf(ctx)).any) fail(403, "forbidden", "只有課程管理者或分享者本人可以修改人物照");
  return s;
}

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

/**
 * 臨時網址的名字已經不在了（教材都改成別的名字、也沒綁定會員）：沿著改名紀錄（sharer_key_moves）找到最新、還在用的名字。
 * 名字還在用（有教材或已綁定）就原樣回傳；最多追 10 次，避免繞圈。
 */
export async function followMoves(db: import("../d1.ts").D1Database, key: string, idx: Map<string, unknown>): Promise<string> {
  const alive = async (k: string) => idx.has(k) || !!(await db.prepare("SELECT 1 AS ok FROM sharer_links WHERE name_key = ?").bind(k).first());
  if (await alive(key)) return key;
  let k = key;
  const seen = new Set([k]);
  for (let i = 0; i < 10; i++) {
    const next = (await db.prepare("SELECT new_key FROM sharer_key_moves WHERE old_key = ?").bind(k).first<{ new_key: string }>())?.new_key;
    if (!next || seen.has(next)) break;
    seen.add(next);
    k = next;
    if (await alive(k)) return k;
  }
  return key;
}

export const sharersRoutes: [string, RegExp, Handler][] = [
  // 全站會員頭像（杜杜龍 2026-12-18 永久）：一批會員的手動上傳頭像庫（人物照），畫面有就輪播、沒有才用預設頭像。人物照本來就公開，訪客也可以讀。
  ["GET", /^\/faces$/, async (ctx) => ({ faces: await memberFaces(ctx.db, (ctx.url.searchParams.get("subs") ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 200)) })],
  [
    "GET",
    /^\/people$/,
    async (ctx) => {
      // 會員個人頁（杜杜龍 2026-12-06）：?sub=會員編號（sub）或 ?name=分享者名字。需登入。
      // 分享者分頁＝他（依名字）分享過、且你看得到的教材；學員分頁＝學習中／已完成的課程、成就、留言（只列你看得到的課程、未隱藏的留言）。
      // 訪客也可以看（杜杜龍 2026-12-12）：沒登入時只列「所有人都看得到」的課程內容，獎章用預設樣式。
      const me = ctx.session ?? null;
      const url = ctx.url;
      let sub = (url.searchParams.get("sub") ?? "").trim();
      let name = (url.searchParams.get("name") ?? "").trim().slice(0, 60);
      const code = (url.searchParams.get("code") ?? "").trim();
      if (/^speaker\d{2,}$/i.test(code)) {
        // 分享者臨時網址：已綁定會員就改看會員，否則用名字。
        const k0 = (await ctx.db.prepare("SELECT name_key FROM sharer_codes WHERE code = ?").bind(code.toLowerCase()).first<{ name_key: string }>())?.name_key;
        if (!k0) fail(404, "not_found", "找不到會員");
        const idx = await sharerIndex(ctx.db);
        const k = await followMoves(ctx.db, k0!, idx); // 改過名字：轉到最新的名字（杜杜龍 2026-12-07：臨時網址永遠可以轉址）
        const lk = (await ctx.db.prepare("SELECT sharer_name, member_sub FROM sharer_links WHERE name_key = ?").bind(k).first<{ sharer_name: string; member_sub: string }>()) ?? null;
        if (lk) sub = lk.member_sub;
        else name = idx.get(k)?.name ?? "";
        if (!lk && !name) fail(404, "not_found", "找不到會員");
      } else if (code) {
        // 用公開網址代碼找會員（TW9475831）：夫妻共用同一編號時回兩位讓使用者選；查不到一律「找不到會員」、不說原因。
        const { subs, unknown } = await resolvePublicCodeInfo(ctx.env.CENTRAL_SERVICE_SECRET, code);
        if (unknown) return busy(); // 會員中心沒有回答：請稍後再試，不可以說「找不到」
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
      const profile = sub ? await ctx.db.prepare("SELECT name, avatar, avatar_set_at, number_own FROM member_profiles WHERE sub = ?").bind(sub).first<{ name: string; avatar: string; avatar_set_at: string | null; number_own: number | null }>() : null;
      if (!name) name = links.find((l) => l.member_sub === sub)?.sharer_name ?? profile?.name ?? "";
      // 本站沒存過這位會員（沒登入過行動大學）：向中央讀顯示名稱，再不行用本名，避免頁首只顯示「會員」。
      if (!name && sub) name = [...(await lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, [sub]).catch(() => new Map<string, string>())).values()][0] || ""; // 只用本名（杜杜龍 2026-12-12）
      // 以下這些查詢互不相依，全部同時送出、用到的地方再等（杜杜龍 2026-12-12 健康檢查：原本一個接一個，台灣實測中位數 0.68 秒）。
      const secret = ctx.env.CENTRAL_SERVICE_SECRET;
      const quiet = <T,>(pr: Promise<T>): Promise<T> => (pr.catch(() => undefined), pr); // 先掛上錯誤處理，前面的步驟提早失敗時不會留下「沒人接的錯誤」
      const pubP = quiet(sub ? lookupPublicCodes(secret, [sub]).catch(() => new Map<string, string>()) : Promise.resolve(new Map<string, string>()));
      const listsP = quiet(sub ? ownLists(ctx.db, sub) : Promise.resolve([] as Awaited<ReturnType<typeof ownLists>>));
      const lockerRow0P = quiet(sub ? ctx.db.prepare("SELECT visibility FROM lockers WHERE owner_sub = ?").bind(sub).first<{ visibility: string }>().catch(() => null) : Promise.resolve(null));
      const lockerCodeP = quiet(sub ? lockerCodePath(ctx.env, sub).catch(() => null) : Promise.resolve(null));
      const infoP = quiet(sub && name ? autoSharerInfo(ctx.db, ctx.env, [name]).catch(() => new Map<string, { rankName: string; title: string }>()) : Promise.resolve(null));
      // 獎章樣式只有自己看得到（串接指令 2026-12-09.13）：別人的獎章一律換成看的人自己選的那一套。
      const viewerP = me?.kind === "central" ? viewerBadgeLookup(me.token, me.sub).catch(() => null) : Promise.resolve(null);
      const cardP = quiet(Promise.all([
        sub ? lookupSharerRank(secret, sub).catch(() => null) : null,
        sub ? lookupMemberCard(secret, sub) : null,
        profile?.avatar ? profile.avatar : sub ? lookupAvatar(secret, sub).catch(() => "") : "",
      ]));
      const photosP = quiet(keys.size ? sharerPhotos(ctx.db, [...keys]) : Promise.resolve(null));
      const scopeSql = !me
        ? "c.view_scope = 'all'"
        : me.role === "admin"
          ? "c.view_scope NOT IN ('link_login', 'link_guest')"
          : `(c.view_scope IN ('all', 'members'${me.hglobal ? ", 'hglobal'" : ""}${me.center ? ", 'center'" : ""}) OR (c.view_scope NOT IN ('link_login', 'link_guest') AND c.id IN (SELECT course_id FROM enrollments WHERE member_sub = ?)))`;
      const scopeArgs = !me || me.role === "admin" ? [] : [me.sub];
      const pubUrl = (key: string | null, v: number | null) => (key ? `/api/v2/media/pub?k=${encodeURIComponent(key)}&v=${v ?? 0}` : null);
      const rows = (
        await ctx.db
          .prepare(`SELECT l.id, l.course_id AS courseId, c.title AS courseTitle, c.series AS series, l.title, l.position, (SELECT s.id FROM lessons s WHERE s.course_id = l.course_id AND s.kind = 'section' AND s.position < l.position ORDER BY s.position DESC LIMIT 1) AS blockId, l.sharer, l.extra_sharers AS extra, l.duration_minutes AS minutes, COALESCE(l.event_date, c.event_start) AS eventDate, COALESCE(l.cover_key, c.cover_key, c.edm_key) AS coverKey, COALESCE(CASE WHEN l.cover_key IS NOT NULL THEN l.art_version END, c.art_version) AS coverVer, ${lessonMarkColsSql("l", "c")} FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND ${scopeSql} AND ${stageLessonSql("l")} AND (l.sharer <> '' OR l.extra_sharers <> '[]') ORDER BY eventDate DESC, l.course_id, l.position`)
          .bind(...scopeArgs)
          .all<{ id: string; courseId: string; courseTitle: string; series: string; title: string; position: number; blockId: string | null; sharer: string; extra: string; eventDate: string | null; minutes: number | null; coverKey: string | null; coverVer: number | null } & LessonMarkRow>()
      ).results.filter((r) => [r.sharer, ...parseExtraSharers(r.extra).map((x) => x.name)].some((n) => keys.has(nameKey(n))));
      const sharer = rows.length ? { lessons: rows.map((r) => ({ coverUrl: pubUrl(r.coverKey, r.coverVer), block: r.blockId, id: r.id, courseId: r.courseId, courseTitle: r.courseTitle, series: r.series ?? "", title: r.title, minutes: r.minutes ?? 0, eventDate: r.eventDate?.slice(0, 10) ?? null, ...lessonMarkFlags(r) /* 縮圖右上角小圖示（全站同一份判斷，杜杜龍 2026-12-08） */ })), courses: new Set(rows.map((r) => r.courseId)).size } : null;
      let learner: unknown = null;
      if (sub) {
        const lessonCnt = `(SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND ${learnLessonSql("l")})`;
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
      const pub = sub ? ((await pubP).get(sub) ?? null) : null;
      const nk = [...keys][0];
      const shownCode = pub ?? (nk && sharer ? ((await tempCodes(ctx.db, [nk])).get(nk) ?? null) : null);
      const lists = await listsP;
      // 個人名片（杜杜龍 2026-12-12）：會員自己編排的自我介紹、聯絡連結、主推清單與課程；沒寫過＝null。
      const card0 = sub ? await cardView(ctx.db, sub, lists, scopeSql, scopeArgs).catch(() => null) : null;
      // Line儲存櫃入口（杜杜龍 2026-12-12）：這位會員有儲存櫃、而且不是「只有自己看」才給網址路徑（TW9475831/LINE）；進去後能不能看仍由儲存櫃的瀏覽權限決定。
      const lockerRow0 = await lockerRow0P;
      const lockerPath = sub && lockerRow0 && me ? ((await lockerCodeP) ?? `locker/${sub}`) : null; // 登入會員才有入口（杜杜龍 2026-12-12：訪客看不到儲存櫃）；進去後看得到多少由固定規則決定
      const info = (await infoP)?.get(nameKey(name));
      // 頭像資訊卡第二行（杜杜龍 2026-12-07）：年資（加入日期）・會員編號（公開網址代碼去掉國碼）・中心；讀不到的就不顯示，只放記憶體不保存。
      // 會員編號只顯示會員自己輸入的（number_own＝1，本人用行動大學時記下）；系統自動產生的、還不知道的都不顯示（杜杜龍 2026-12-10）。
      const [found, card, avatarRaw] = await cardP;
      // 沒有會員頭像（沒綁定、或會員沒設頭像）就用人物封面照（杜杜龍 2026-12-07）。
      const all = await photosP;
      // 文字大頭照（Google 沒放照片時自動產生的彩色底＋名字，例如「H」）：這個人已經有上傳的人物照，就永遠不用它（杜杜龍 2026-12-08），
      // 頁首改用人物照輪播、彈出視窗也不列；完全沒有照片的人才照舊顯示。
      const hasPhotos = !!all && [...keys].some((k) => all.get(k)?.urls?.length);
      // 有人物照就一律用人物照輪播（杜杜龍 2026-12-10）：Google 帳號預設的大頭照可能不是本人照片，不放進輪播；
      // 會員自己在行動大學換過的大頭照（avatar_set_at 有值）才一起輪播。沒有人物照的人照舊顯示會員頭像。
      const ownAvatar = profile?.avatar_set_at && profile.avatar ? profile.avatar : "";
      const avatar = hasPhotos ? ownAvatar : avatarRaw;
      const pm = hasPhotos || !avatar ? all : null;
      const photo = pm ? ([...keys].map((k) => pm.get(k)?.url).find(Boolean) ?? null) : null;
      // 頁首用人物封面照時，把這個人全部的人物照一起回（杜杜龍 2026-12-08：多張就輪播）；用會員頭像時是空的。
      const photos = pm ? [...new Set([...(ownAvatar && hasPhotos ? [ownAvatar] : []), ...[...keys].flatMap((k) => pm.get(k)?.urls ?? [])])] : [];
      // 點頭像彈出的小視窗（杜杜龍 2026-12-08）：會員頭像＋這個人所有已裁切的人物照；albumFolder＝相簿「人物封面照」裡他的資料夾（看原始照片）。
      const cropped = all ? [...new Set([...keys].flatMap((k) => all.get(k)?.urls ?? []))] : [];
      const folderKey = all ? [...keys].find((k) => all.get(k)?.urls?.length) : undefined;
      const avatarPhotos = [...new Set([...(avatar ? [avatar] : []), ...cropped])];
      const albumFolder = folderKey ? `person:${folderKey}` : null;
      // 每張人物照對應相簿裡的原始照片（點頭像直接打開那張原始大圖，杜杜龍 2026-12-13）。
      const albumPhotoOf = albumFolder ? await personPhotoAlbumIds(ctx.db, new Set(keys)).catch(() => ({})) : {};
      const viewer = await viewerP;
      const rank = restyleRank(found, viewer);
      // 沒綁定會員的分享者（杜杜龍 2026-12-07：從課程頁「人物」名片點進來也要看到獎銜、職稱）：用教材上最近一筆手動填的獎銜與職稱。
      // 已綁定但會員中心查不到獎銜（沒開 Amway 專區）時也一樣，和課程頁「人物」清單同一份資料（杜杜龍 2026-12-09）。
      let manual: { rankLabel: string; title: string } | null = null;
      if ((!sub || !rank) && name) {
        const { results } = await ctx.db.prepare("SELECT l.sharer_rank AS r, l.sharer_title AS t FROM lessons l JOIN courses c ON c.id = l.course_id WHERE replace(lower(trim(l.sharer)), ' ', '') = ? AND (l.sharer_rank <> '' OR l.sharer_title <> '') ORDER BY COALESCE(l.event_date, c.event_start, '') DESC, l.rowid DESC LIMIT 20").bind(nameKey(name)).all<{ r: string; t: string }>();
        const rankMap = results.some((x) => x.r) ? await ranks(ctx.db) : null;
        manual = { rankLabel: rankMap?.get(results.find((x) => x.r && rankMap.has(x.r))?.r ?? "")?.name ?? "", title: results.find((x) => x.t.trim())?.t.trim() ?? "" };
      }
      // 非會員上台者的預設基本資料（杜杜龍 2026-12-10）：超級管理員填過就以它為準（優先於教材上手動填的）。
      // 串接指令 2026-12-11.7：正本在中央「非會員人名簿」（sharerDefaultsOf 會查人名簿，名字也比對其他寫法）。
      const defs = !sub && nk && name ? (await sharerDefaultsOf(ctx.db, ctx.env, [name]).catch(() => undefined))?.get(nk) : undefined;
      if (defs) {
        const rankMap = await ranks(ctx.db);
        const dRank = defs.nonAmway || defs.rank === "none" ? "" : defs.rankLabel || (rankMap.get(defs.rank)?.name ?? "");
        const dTitle = defs.title.split(/[,，、]+/).map((t) => t.trim()).filter(Boolean).join("、");
        manual = { rankLabel: dRank || (defs.nonAmway ? "" : manual?.rankLabel ?? ""), title: dTitle || manual?.title || "" };
      }
      // 手動填的獎銜也顯示對應的獎章圖（杜杜龍 2026-12-09，和人物清單一致），用看的人自己選的那一套。
      const manualBadge = manual?.rankLabel && viewer ? viewer(null, manual.rankLabel) : null;
      const rankOut = rank ?? (manual?.rankLabel ? { rankLabel: manual.rankLabel, rankBadge: manualBadge?.url ?? null, rankBadgeArt: badgeArtOf(manualBadge) } : null);
      return { rank: rankOut ? { rankLabel: rankOut.rankLabel, rankBadge: rankOut.rankBadge, rankBadgeArt: rankOut.rankBadgeArt } : null, title: (info?.title && sub ? await lookupSharerTitles(secret, sub).catch(() => "") : "") || info?.title || manual?.title || "", /* 寰宇創辦人（金黃色膠囊，杜杜龍 2026-12-12） */ founder: await isFounder(ctx.db, sub), name, /* 非會員上台者的真實姓名（預設基本資料，杜杜龍 2026-12-10：改了名字重新整理要立刻看到） */ legalName: defs?.legal.trim() || null, sub: sub || null, avatar: avatar || photo || null, photos, avatarPhotos, albumFolder, albumPhotoOf, card: card ? { ...card, memberNo: profile?.number_own === 1 ? card.memberNo : null } : defs && (defs.join || defs.system || (defs.center && defs.center !== "無")) ? { joinDate: defs.join || null, memberNo: null, center: defs.center && defs.center !== "無" ? defs.center : null, system: defs.system && defs.system !== "無" ? defs.system : null } : card, self: !!me && sub === me.sub, bound: !!sub && links.some((l) => l.member_sub === sub) /* 已註冊且已綁定上台者名字（杜杜龍 2026-12-10：面板上方顯示狀態） */, code: shownCode, lists, lockerPath, sharer, learner, nameCard: card0 };
    },
  ],
  [
    "GET",
    /^\/people\/photos$/,
    async (ctx) => {
      // 全站統一頭像（杜杜龍 2026-12-18 永久）：一次查最多 100 位會員手動上傳的頭像庫；前端 MemberAvatar 用它輪播（每秒一張），沒有就用註冊頭像。照片本來就公開，訪客也能查。
      const subs = [...new Set((ctx.url.searchParams.get("subs") ?? "").split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 100);
      const map = await memberPhotoMap(ctx.db);
      return { photos: Object.fromEntries(subs.map((x) => [x, map.get(x) ?? []])) };
    },
  ],
  [
    "GET",
    /^\/people\/sound$/,
    async (ctx) => {
      // 人名同音搜尋用（杜杜龍 2026-12-10）：把搜尋文字轉成近音正規化的拼音音節，前端拿去比對人物清單的 sounds。不查資料庫、訪客也能用。
      const { soundQuery } = await import("../phonetic-search.ts");
      return { syl: soundQuery(ctx.url.searchParams.get("q") ?? "") };
    },
  ],
  [
    "GET",
    /^\/people\/list$/,
    async (ctx) => {
      // 課程頁「人物」（杜杜龍 2026-12-07）：所有分享者的名片——人物封面照、姓名、獎銜、職稱、中心、教材數量。需登入（點名片進「認識他」也要登入）。
      // 教材與課程數只算你看得到的課程（已上架、在瀏覽範圍內），和「認識他」頁的算法一致；一堂也看不到的分享者不列出。
      // 獎銜／職稱：已綁定會員用會員中心目前的資料（沒有才用教材上手動填的最近一筆）；沒綁定用教材上最近一筆手動填的。中心只有已綁定會員才有（會員中心資料，只放記憶體不保存）。
      const me = requireMember(ctx);
      const scopeSql =
        me.role === "admin"
          ? "c.view_scope NOT IN ('link_login', 'link_guest')"
          : `(c.view_scope IN ('all', 'members'${me.hglobal ? ", 'hglobal'" : ""}${me.center ? ", 'center'" : ""}) OR (c.view_scope NOT IN ('link_login', 'link_guest') AND c.id IN (SELECT course_id FROM enrollments WHERE member_sub = ?)))`;
      const scopeArgs = me.role === "admin" ? [] : [me.sub];
      // 獎章圖（杜杜龍 2026-12-08：人物清單右側放獎銜的獎章圖，不要動畫）：中央 field-definitions 的獎銜選項（名稱→徽章），用目前登入會員的 token 讀（服務 Token 讀不了），讀不到就不顯示。
      const badgeOf = (async () => {
        if (me.kind !== "central") return new Map<string, RankBadgeInfo>();
        const [opts, badges] = await Promise.all([rankOptionList(me.token), rankBadges(me.token, me.sub)]);
        return new Map(opts.flatMap((o) => { const b = badges?.get(o.value); return b ? [[o.label.trim(), b] as const] : []; }));
      })().catch(() => new Map<string, RankBadgeInfo>());
      const [rows, links, rankMap] = await Promise.all([
        ctx.db
          .prepare(`SELECT l.course_id AS courseId, l.sharer, l.sharer_rank AS rank, l.sharer_title AS title, l.extra_sharers AS extra FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.status = 'published' AND ${scopeSql} AND ${stageLessonSql("l")} AND (l.sharer <> '' OR l.extra_sharers <> '[]') ORDER BY COALESCE(l.event_date, c.event_start) DESC, l.rowid DESC`)
          .bind(...scopeArgs)
          .all<{ courseId: string; sharer: string; rank: string; title: string; extra: string }>(),
        ctx.db.prepare("SELECT name_key, member_sub FROM sharer_links").all<{ name_key: string; member_sub: string }>(),
        ranks(ctx.db),
      ]);
      const people = new Map<string, { name: string; lessons: number; courses: Set<string>; rank: string; title: string }>();
      for (const r of rows.results) {
        for (const p of [{ name: r.sharer, rank: r.rank, title: r.title }, ...parseExtraSharers(r.extra)]) {
          const name = p.name.trim();
          if (!name) continue;
          const k = nameKey(name);
          const e = people.get(k) ?? { name, lessons: 0, courses: new Set<string>(), rank: "", title: "" };
          e.lessons++;
          e.courses.add(r.courseId);
          if (!e.rank && p.rank) e.rank = rankMap.get(p.rank)?.name ?? "";
          if (!e.title && p.title) e.title = p.title.trim();
          people.set(k, e);
        }
      }
      const subOf = new Map(links.results.filter((l) => people.has(l.name_key)).map((l) => [l.name_key, l.member_sub]));
      const subs = [...new Set(subOf.values())];
      const secret = ctx.env.CENTRAL_SERVICE_SECRET;
      const [photos, info, centers, profiles, defs] = await Promise.all([
        sharerPhotos(ctx.db, [...people.keys()]),
        autoSharerInfo(ctx.db, ctx.env, [...people.values()].map((e) => e.name), 100) /* 非會員也讀預設基本資料（杜杜龍 2026-12-10） */.catch(() => new Map<string, { rankName: string; title: string }>()),
        subs.length ? lookupCenterLabels(secret, subs).catch(() => new Map<string, string>()) : new Map<string, string>(),
        subs.length ? ctx.db.prepare(`SELECT sub, avatar, name FROM member_profiles WHERE sub IN (${subs.map(() => "?").join(",")})`).bind(...subs).all<{ sub: string; avatar: string; name: string }>() : { results: [] as { sub: string; avatar: string; name: string }[] },
        sharerDefaultsOf(ctx.db, ctx.env, [...people.entries()].filter(([k]) => !subOf.has(k)).map(([, e]) => e.name)).catch(() => new Map<string, SharerDefaults>()),
      ]);
      // 沒有人物照的已綁定會員，用會員頭像（本站沒存過就向會員中心讀，最多 100 位、一次整批查，只放記憶體）。
      const avatar = new Map(profiles.results.filter((p) => p.avatar).map((p) => [p.sub, p.avatar]));
      const nickOf = new Map(profiles.results.filter((p) => p.name).map((p) => [p.sub, p.name]));
      const needAv = subs.filter((x) => !avatar.has(x) && [...subOf].some(([k, v]) => v === x && !photos.has(k))).slice(0, 100);
      await prefetchMemberFields(secret, needAv, ["avatar"]).catch(() => undefined);
      await Promise.all(needAv.map(async (x) => avatar.set(x, await lookupAvatar(secret, x).catch(() => ""))));
      // 年資（杜杜龍 2026-12-07：人物清單第二行「職稱 中心 年資」）：已綁定會員的加入日期，一次整批查，只放記憶體。
      // 教育系統一起整批讀（搜尋時比對用；是不是寰宇改看中央的 hglobal）。
      await prefetchMemberFields(secret, subs.slice(0, 100), ["join_date", "education_system"]).catch(() => undefined);
      const joins = new Map(await Promise.all(subs.slice(0, 100).map(async (x) => [x, await lookupJoinDate(secret, x).catch(() => "")] as const)));
      const badges = await badgeOf;
      // 寰宇創辦人（杜杜龍 2026-12-13）：人物清單每次都要排在第一頁、不用往下滑就看得到（位置隨機）。
      const founders = await founderSubs(ctx.db);
      // 是不是寰宇（串接指令 2026-12-16.4，杜杜龍 2026-12-16）：只用中央的 hglobal（hglobalPeople，與相簿人物封面照同一份）；中央暫時讀不到就不帶這個欄位，畫面照舊全部列出。
      const hgSet = await hglobalPeople(ctx.db, ctx.env, people.keys()).catch(() => null);
      // 人名同音／錯字搜尋（杜杜龍 2026-12-10：打「洪引淳」要找得到「洪穎淳」）：每人附上名字與暱稱的讀音（近音正規化的拼音），前端拿查詢的讀音比對。
      const { syllables } = await import("../phonetic-search.ts");
      const out: PersonCard[] = [...people.entries()].map(([k, e]) => {
        const sub = subOf.get(k);
        const auto = info.get(k);
        const rankName = auto?.rankName || e.rank;
        return {
          key: k,
          name: e.name,
          ...(sub && founders.has(sub) ? { founder: true } : {}),
          ...(hgSet ? { hglobal: hgSet.has(k) } : {}),
          ...(sub && nickOf.get(sub) && nickOf.get(sub) !== e.name ? { nick: nickOf.get(sub) } : {}),
          ...(!sub && defs.get(k)?.legal.trim() && defs.get(k)!.legal.trim() !== e.name ? { legal: defs.get(k)!.legal.trim() } : {}),
          photoUrl: photos.get(k)?.url ?? (sub ? avatar.get(sub) || null : null),
          photoUrls: photos.get(k)?.urls ?? (sub && avatar.get(sub) ? [avatar.get(sub)!] : []),
          rankName,
          rankBadge: badges.get(rankName.trim())?.url ?? null,
          rankBadgeArt: badgeArtOf(badges.get(rankName.trim())),
          title: auto?.title || e.title,
          center: sub ? (centers.get(sub) ?? "") : defs.get(k)?.center && defs.get(k)?.center !== "無" ? defs.get(k)!.center : "",
          joinDate: sub ? (joins.get(sub) ?? "") : (defs.get(k)?.join ?? ""),
          system: sub ? (cachedEducationSystem(sub) ?? "") : defs.get(k)?.system && defs.get(k)?.system !== "無" ? defs.get(k)!.system : "",
          lessons: e.lessons,
          courses: e.courses.size,
          bound: !!sub,
          sounds: [...new Set([e.name, nickOf.get(sub ?? "") ?? "", sub ? "" : (defs.get(k)?.legal.trim() ?? "")].filter(Boolean))].map((n) => syllables(n).join(" ")).filter(Boolean),
        };
      });
      out.sort((a, b) => b.lessons - a.lessons || a.name.localeCompare(b.name, "zh-Hant"));
      return { people: out };
    },
  ],
  [
    "POST",
    /^\/admin\/sharers\/sync-titles$/,
    async (ctx) => {
      // 全站手動填的職稱整批彙整到上台者的會員基本資料（杜杜龍 2026-12-10）；超級管理員專用（會員的部分要用他的登入寫中央）。
      requireSuperAdmin(ctx);
      const { syncSharerTitles } = await import("../core/title-sync.ts");
      return syncSharerTitles(ctx);
    },
  ],
  [
    "GET",
    /^\/admin\/sharers$/,
    async (ctx) => {
      // 所有出現過的分享者名字（含出現幾門課、幾堂）與綁定狀態；超級管理員專用。
      requireSuperAdmin(ctx);
      const [idx, links, dates, ups] = await Promise.all([
        sharerIndex(ctx.db),
        ctx.db.prepare("SELECT name_key, sharer_name, member_sub, member_name FROM sharer_links").all<Link>(),
        ctx.db.prepare("SELECT l.sharer, l.extra_sharers, COALESCE(l.event_date, c.event_start) AS d FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.sharer <> '' OR l.extra_sharers <> '[]'").all<{ sharer: string; extra_sharers: string; d: string | null }>(),
        // 會員自己填的上手白金、上手鑽石名字也列進來（杜杜龍 2026-12-12），才能綁定會員；沒有上台教材的不會出現在課程「人物」。
        uplineNameIndex(ctx.env, ctx.db).catch(() => new Map<string, { name: string; plat: number; diam: number }>()),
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
      for (const [k, u] of ups) if (!rows.some((r) => r.k === k)) rows.push({ k, name: u.name, courses: 0, lessons: 0 });
      const [codes, temps, photos] = await Promise.all([lookupPublicCodes(ctx.env.CENTRAL_SERVICE_SECRET, links.results.map((l) => l.member_sub)), tempCodes(ctx.db, rows.map((r) => r.k)), sharerPhotos(ctx.db)]);
      const { syllables } = await import("../phonetic-search.ts");
      const sharers = rows
        .map(({ k, name, courses, lessons }) => ({ key: k, name, /* 名字與綁定會員暱稱的讀音（同音／錯字搜尋，杜杜龍 2026-12-10） */ sounds: [...new Set([name, linked.get(k)?.member_name ?? ""].filter(Boolean))].map((x) => syllables(x).join(" ")), courses, lessons, lastDate: lastDates.get(k)?.slice(0, 10) ?? null, code: (linked.has(k) ? codes.get(linked.get(k)!.member_sub) : null) ?? temps.get(k) ?? null, tempCode: temps.get(k) ?? null, photo: photos.get(k) ?? null, ...(ups.has(k) ? { upline: { plat: ups.get(k)!.plat, diam: ups.get(k)!.diam } } : {}), link: linked.has(k) ? { memberSub: linked.get(k)!.member_sub, memberName: linked.get(k)!.member_name } : null }))
        .sort((a, b) => Number(!!a.link) - Number(!!b.link) || b.lessons - a.lessons || a.name.localeCompare(b.name, "zh-Hant"));
      return { sharers };
    },
  ],
  [
    "POST",
    /^\/admin\/account-merge\/related$/,
    async (ctx) => {
      // 會員帳號合併頁（串接指令 2026-12-20.1，三、30）：中央不比同音字，行動大學用全站人名規則（nameTypoMatch：同音字或 3 字以上錯 1 字）補上建議。
      // 前端把中央回的會員名字（暱稱、本名）送過來，這裡只做比對、不存也不寫日誌。只有超級管理員。
      requireSuperAdmin(ctx);
      const body = await readJson<{ members?: unknown }>(ctx.req);
      const list = (Array.isArray(body.members) ? body.members : []).slice(0, 5000).flatMap((m) => {
        const x = m as { id?: unknown; names?: unknown };
        const names = (Array.isArray(x.names) ? x.names : []).filter((n): n is string => typeof n === "string" && !!n.trim()).map((n) => n.trim().slice(0, 40));
        return typeof x.id === "string" && names.length ? [{ id: x.id, names: [...new Set(names)] }] : [];
      });
      const pairs = await typoPairs(list);
      const skipped = await mergeSkipped(ctx.db);
      return { pairs, skipped: [...skipped] };
    },
  ],
  [
    "POST",
    /^\/admin\/account-merge\/skip$/,
    async (ctx) => {
      // 「不是同一個人，先略過」永久記住（杜杜龍 2026-12-22：按過還一直重複出現）。只存兩個會員編號，不存名字。
      requireSuperAdmin(ctx);
      const b = await readJson<{ a?: unknown; b?: unknown }>(ctx.req);
      if (typeof b.a !== "string" || typeof b.b !== "string" || !b.a || !b.b || b.a === b.b) fail(400, "bad_request", "缺少兩個會員");
      const set = await mergeSkipped(ctx.db);
      set.add(mergePairKey(b.a as string, b.b as string));
      await ctx.db.prepare("INSERT INTO ui_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(MERGE_SKIP_KEY, JSON.stringify([...set].slice(-5000))).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/admin\/sharers\/suggestions$/,
    async (ctx) => {
      // 自動比對（方案四）：還沒綁定的分享者名字和會員的本名比對（杜杜龍 2026-12-12 起不比暱稱），完全相同者列成建議，由超級管理員確認。
      // 本名只在這一次比對時向會員中心讀（不存、不寫日誌）。
      requireSuperAdmin(ctx);
      return { suggestions: await sharerSuggestions(ctx) };
    },
  ],
  [
    "POST",
    /^\/admin\/sharers\/link$/,
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ name?: unknown; memberSub?: unknown; memberName?: unknown; take?: unknown }>(ctx.req);
      const name = String(b.name ?? "").trim().slice(0, 60);
      const sub = String(b.memberSub ?? "").trim().slice(0, 80);
      const mname = String(b.memberName ?? "").trim().slice(0, 60);
      if (!name || !sub) fail(400, "invalid_input", "請選擇上台者與會員");
      const k = nameKey(name);
      // 非會員人名簿（串接指令 2026-12-11.7）：這位上台者在人名簿上時，先請中央綁定成會員 POST /v1/people/<id>/merge（不能復原；畫面要打字輸入 ok），
      // take＝比對時選「非會員」的欄位（中央用人名簿的值蓋掉會員的；只有年份的加入日期不能帶，422 year_only）。中央成功後才記本地綁定。
      const person = (await sharerDefaultsOf(ctx.db, ctx.env, [name], true).catch(() => new Map<string, never>())).get(k);
      if (person?.personId) {
        const w = requirePeopleWriter(s);
        const take = (Array.isArray(b.take) ? b.take : []).map((x) => PEOPLE_FIELD[String(x)]).filter((x): x is string => !!x && x !== "display_name" && x !== "aliases");
        const r = await peopleCall(w.token, `/${encodeURIComponent(person.personId)}/merge`, { method: "POST", body: JSON.stringify({ member_id: sub, take_from_person: [...new Set(take)] }) });
        if ((r.status < 200 || r.status >= 300) && !(r.status === 409 && (r.body?.error as { code?: unknown } | undefined)?.code === "already_merged")) {
          const e = await peopleError(ctx.env.CENTRAL_SERVICE_SECRET, r);
          fail(e.status, e.code, e.message);
        }
        forgetMember(sub); // 會員資料可能被中央改了：下次讀最新的
      }
      await ctx.db.batch([
        ctx.db
          .prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name, created_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(name_key) DO UPDATE SET member_sub = ?3, member_name = ?4, created_by = ?5, created_at = datetime('now')")
          .bind(k, name, sub, mname, s.sub),
        audit(ctx.db, s.sub, person?.personId ? "sharer.merge" : "sharer.link", "sharer", k, person?.personId ? `${person.personId} → ${sub}` : sub),
        // 人名簿的人已經併進會員：名字對照改指向會員編號（2026-12-14：陳秋玲合併後對照還留著舊的人名簿編號）。
        ...(person?.personId ? [ctx.db.prepare("UPDATE sharer_people SET person_id = ?1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE name_key = ?2").bind(sub, k)] : []),
      ]);
      memberPhotoReset();
      return { ok: true, merged: !!person?.personId };
    },
  ],
  [
    "PUT",
    /^\/admin\/sharers\/photo$/,
    async (ctx) => {
      // 分享者的正式人物封面照（杜杜龍 2026-12-07：在「分享者與會員綁定」設定頁直接修改；同一人可以多張，每次顯示隨機挑一張）。圖片已在瀏覽器裁切；伺服器再依「設定 › 儲存空間管理」壓縮：
      // part=original：原始照片，保留原始尺寸（不縮長邊），畫質依一般圖片設定；內容空白＝只更新這張的裁切範圍（crop=x,y,w,h，原圖像素）。
      // part=cover：裁切後的正方形封面，長邊與畫質依一般圖片設定。前端先傳 original 再傳 cover；cover 存好才會顯示。
      // id：要修改哪一張；original 不帶 id＝新增一張（回傳新的 id，cover 再帶這個 id）。
      const s = await requirePhotoEditor(ctx, nameKey((ctx.url.searchParams.get("name") ?? "").trim())); // 超級管理員、課程管理者、分享者本人（杜杜龍 2026-12-07）
      const name = (ctx.url.searchParams.get("name") ?? "").trim().slice(0, 60);
      const part = ctx.url.searchParams.get("part");
      if (!name || (part !== "original" && part !== "cover")) fail(400, "invalid_input", "請指定分享者與照片類型");
      const k = nameKey(name);
      const askId = (ctx.url.searchParams.get("id") ?? "").trim().slice(0, 40);
      const cur = askId ? await ctx.db.prepare("SELECT photo_key, cover_key FROM sharer_photos WHERE id = ? AND name_key = ?").bind(askId, k).first<{ photo_key: string | null; cover_key: string | null }>() : null;
      if (askId && !cur) return fail(404, "not_found", "找不到這張人物照");
      if (!askId && part === "cover") return fail(400, "invalid_input", "請指定要修改哪一張人物照");
      const data = new Uint8Array(await ctx.req.arrayBuffer());
      const m = (ctx.url.searchParams.get("crop") ?? "").split(",").map(Number);
      const crop = m.length === 4 && m.every((n) => Number.isFinite(n) && n >= 0) && m[2]! > 0 && m[3]! > 0 ? JSON.stringify({ x: Math.round(m[0]!), y: Math.round(m[1]!), w: Math.round(m[2]!), h: Math.round(m[3]!) }) : null;
      if (part === "original" && !data.byteLength) {
        if (!cur?.photo_key) return fail(409, "no_photo", "還沒有上傳人物照");
        await ctx.db.prepare("UPDATE sharer_photos SET photo_crop = ? WHERE id = ?").bind(crop, askId).run();
        return { ok: true, id: askId };
      }
      const max = part === "original" ? 20 : 3;
      if (!data.byteLength || data.byteLength > max * 1024 * 1024) fail(413, "invalid_size", `照片需在 ${max}MB 以內`);
      const bucket = ctx.env.MEDIA ?? fail(503, "storage_not_ready", "圖片儲存空間尚未啟用");
      const img = sniffImage(data) ?? fail(400, "invalid_image", "請上傳 JPG、PNG 或 WebP 圖片");
      const shrunk = await shrinkImage(ctx.env, data.buffer as ArrayBuffer, img.type, part === "original" ? "photo" : "general");
      const key = `lesson/sharer/${part === "original" ? "orig-" : ""}${crypto.randomUUID()}.${shrunk.type === img.type ? img.ext : "jpg"}`;
      await bucket.put(key, shrunk.data, { httpMetadata: { contentType: shrunk.type } });
      const id = askId || randomId(12);
      await ctx.db.batch([
        askId
          ? part === "original"
            ? ctx.db.prepare("UPDATE sharer_photos SET sharer_name = ?, photo_key = ?, photo_crop = ?, updated_by = ?, art_version = art_version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(name, key, crop, s.sub, id)
            : ctx.db.prepare("UPDATE sharer_photos SET sharer_name = ?, cover_key = ?, updated_by = ?, art_version = art_version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(name, key, s.sub, id)
          : ctx.db.prepare(`INSERT INTO sharer_photos (id, name_key, sharer_name, photo_key, photo_crop, updated_by) VALUES (?, ?, ?, ?, ?, ?)`).bind(id, k, name, key, crop, s.sub),
        audit(ctx.db, s.sub, `sharer.photo_${part}`, "sharer", k, key),
      ]);
      memberPhotoReset(); // 頭像庫改了：全站統一頭像馬上換
      const old = part === "original" ? cur?.photo_key : cur?.cover_key;
      if (old) await dropImage(ctx.env, old);
      return { ok: true, id, url: pubUrl(key, 0) };
    },
  ],
  [
    "DELETE",
    /^\/admin\/sharers\/photo$/,
    async (ctx) => {
      // 移除正式人物照：id 指定哪一張（不帶 id＝這個人全部）；原始照片與裁切後的封面一起刪掉。全部刪光後改用這位分享者最近一堂音檔的封面（沒有就用會員頭像）。
      const s = await requirePhotoEditor(ctx, nameKey((ctx.url.searchParams.get("name") ?? "").trim())); // 超級管理員、課程管理者、分享者本人（杜杜龍 2026-12-07）
      const k = nameKey((ctx.url.searchParams.get("name") ?? "").trim());
      if (!k) return fail(400, "invalid_input", "請指定分享者");
      const id = (ctx.url.searchParams.get("id") ?? "").trim();
      const { results } = await (id ? ctx.db.prepare("SELECT id, photo_key, cover_key FROM sharer_photos WHERE name_key = ? AND id = ?").bind(k, id) : ctx.db.prepare("SELECT id, photo_key, cover_key FROM sharer_photos WHERE name_key = ?").bind(k)).all<{ id: string; photo_key: string | null; cover_key: string | null }>();
      if (!results.length) return { ok: true };
      await ctx.db.batch([...results.map((r) => ctx.db.prepare("DELETE FROM sharer_photos WHERE id = ?").bind(r.id)), audit(ctx.db, s.sub, "sharer.photo_remove", "sharer", k, id || "all")]);
      memberPhotoReset(); // 頭像庫改了：全站統一頭像馬上換
      for (const r of results) for (const key of [r.photo_key, r.cover_key]) if (key) await dropImage(ctx.env, key);
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/admin\/sharers\/rename$/,
    async (ctx) => {
      // 分享者改名（杜杜龍 2026-12-08）：只有超級管理員（綁定的會員本人不能改）。一次改掉所有教材的分享者／其他分享者、
      // 綁定、臨時網址、人物封面照（相簿裡的人物名稱跟著變），並記下改名紀錄讓舊的 /speaker 臨時網址照樣轉得到。
      // 新名字已經是另一位分享者＝合併成同一人；兩邊綁定不同會員時不能合併。
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ from?: unknown; to?: unknown }>(ctx.req);
      const from = String(b.from ?? "").trim();
      const to = String(b.to ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
      if (!from || !to) fail(400, "invalid_input", "請輸入新的名字");
      const fk = nameKey(from);
      const tk = nameKey(to);
      if (from === to) return { ok: true, lessons: 0 };
      const [fl, tl] = await Promise.all([
        ctx.db.prepare("SELECT member_sub, member_name FROM sharer_links WHERE name_key = ?").bind(fk).first<{ member_sub: string; member_name: string }>(),
        fk === tk ? Promise.resolve(null) : ctx.db.prepare("SELECT member_sub FROM sharer_links WHERE name_key = ?").bind(tk).first<{ member_sub: string }>(),
      ]);
      if (fl && tl && fl.member_sub !== tl.member_sub) fail(409, "sharer_conflict", `「${to}」已經綁定另一位會員，不能合併；請先解除其中一邊的綁定`);
      // 非會員人名簿（串接指令 2026-12-11.7）：改名先寫回中央——舊名字是正式名字就改 display_name（中央會把舊名字加進其他寫法，
      // 已存的上手值與夫妻名單一起換）；舊名字只是其他寫法就把那個寫法換成新名字。新名字已經是人名簿上另一個人＝兩邊合併，人名簿不動、回報給畫面。
      let note: string | null = null;
      const person = !fl && fk !== tk ? (await sharerDefaultsOf(ctx.db, ctx.env, [from], true)).get(fk) : undefined;
      if (person?.personId) {
        const w = requirePeopleWriter(s);
        const main = personKey(person.displayName) === personKey(from);
        const body = main ? { display_name: to } : { aliases: [...person.aliases.filter((a) => personKey(a) !== personKey(from)), to] };
        const r = await peopleCall(w.token, `/${encodeURIComponent(person.personId)}`, { method: "PUT", body: JSON.stringify(body) });
        if (r.status === 409) note = "新名字在人名簿已經是另一個人：行動大學已合併，人名簿上的兩個人請到會員中心後台「人名簿」處理";
        else if (r.status < 200 || r.status >= 300) {
          const e = await peopleError(ctx.env.CENTRAL_SERVICE_SECRET, r);
          fail(e.status, e.code, e.message);
        }
      }
      const rows = (await ctx.db.prepare("SELECT id, sharer, extra_sharers FROM lessons WHERE sharer <> '' OR extra_sharers <> '[]'").all<{ id: string; sharer: string; extra_sharers: string }>()).results;
      const stmts: D1PreparedStatement[] = [];
      let n = 0;
      for (const r of rows) {
        const extra = parseExtraSharers(r.extra_sharers);
        const hitMain = nameKey(r.sharer) === fk;
        const hitExtra = extra.some((x) => nameKey(x.name) === fk);
        if (!hitMain && !hitExtra) continue;
        n++;
        const next = extra.map((x) => (nameKey(x.name) === fk ? { ...x, name: to } : x));
        stmts.push(ctx.db.prepare("UPDATE lessons SET sharer = ?, extra_sharers = ? WHERE id = ?").bind(hitMain ? to : r.sharer, hitExtra ? JSON.stringify(next) : r.extra_sharers, r.id));
      }
      stmts.push(ctx.db.prepare("UPDATE sharer_photos SET name_key = ?, sharer_name = ? WHERE name_key = ?").bind(tk, to, fk));
      if (fk !== tk) {
        stmts.push(ctx.db.prepare("UPDATE OR IGNORE sharer_defaults SET name_key = ? WHERE name_key = ?").bind(tk, fk)); // 過渡期的本地舊資料跟著搬（新名字已經有就保留新名字的）
        // 人名簿對照跟著搬（新名字已經有對照就保留新名字的）
        stmts.push(ctx.db.prepare("UPDATE OR IGNORE sharer_people SET name_key = ?1, sharer_name = ?2 WHERE name_key = ?3").bind(tk, to, fk));
        stmts.push(ctx.db.prepare("DELETE FROM sharer_people WHERE name_key = ?").bind(fk));
      }
      if (fl && !tl) stmts.push(ctx.db.prepare("UPDATE OR REPLACE sharer_links SET name_key = ?, sharer_name = ? WHERE name_key = ?").bind(tk, to, fk));
      else if (fl) stmts.push(ctx.db.prepare("DELETE FROM sharer_links WHERE name_key = ?").bind(fk)); // 同一位會員：留新名字那筆
      if (fk !== tk) {
        // 臨時網址：新名字還沒有代碼就沿用舊的；已經有就保留新名字的，舊網址靠改名紀錄轉過去。
        stmts.push(ctx.db.prepare("UPDATE OR IGNORE sharer_codes SET name_key = ? WHERE name_key = ?").bind(tk, fk));
        stmts.push(ctx.db.prepare("INSERT INTO sharer_key_moves (old_key, new_key) VALUES (?1, ?2) ON CONFLICT(old_key) DO UPDATE SET new_key = ?2, moved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(fk, tk));
        stmts.push(ctx.db.prepare("DELETE FROM sharer_key_moves WHERE old_key = ?").bind(tk)); // 改回舊名字時不要轉圈
      }
      stmts.push(audit(ctx.db, s.sub, "sharer.rename", "sharer", fk, `${from} → ${to}`));
      for (let i = 0; i < stmts.length; i += 80) await ctx.db.batch(stmts.slice(i, i + 80));
      soundCacheReset();
      return { ok: true, lessons: n, ...(note ? { note } : {}) };
    },
  ],
  [
    "GET",
    /^\/admin\/sharers\/defaults$/,
    async (ctx) => {
      // 非會員上台者的基本資料（串接指令 2026-12-11.7：正本在中央「非會員人名簿」，這裡只讀寫中央）：只有超級管理員。
      // 已綁定會員的請改用「代填會員資料」（以會員中心為準）。上手白金／鑽石的夫妻寫法中央會自動轉，這裡不再自己轉。
      const s = requireSuperAdmin(ctx);
      const name = (ctx.url.searchParams.get("name") ?? "").trim().slice(0, 60);
      if (!name) fail(400, "invalid_input", "請指定上台者");
      const k = nameKey(name);
      const [linked, defs, rankMap, opts] = await Promise.all([
        ctx.db.prepare("SELECT member_sub FROM sharer_links WHERE name_key = ?").bind(k).first<{ member_sub: string }>(),
        sharerDefaultsOf(ctx.db, ctx.env, [name], true),
        ranks(ctx.db),
        s.kind === "central" ? rankOptionList(s.token).catch(() => []) : Promise.resolve([]),
      ]);
      if (linked) fail(409, "sharer_linked", "這位上台者已經綁定會員，請改用代填會員資料");
      const found = defs.get(k);
      let vals: SharerDefaults;
      if (found) {
        const { personId: _p, displayName: _d, aliases: _a, rankLabel: _r, ...rest } = found;
        vals = rest;
      } else {
        // 人名簿還沒有這個人：先帶入教材上最近一筆手動填的獎銜與職稱（和人物頁現在顯示的一樣），不要一打開都是空白。
        vals = emptySharerDefaults();
        const { results } = await ctx.db.prepare("SELECT l.sharer_rank AS r, l.sharer_title AS t FROM lessons l JOIN courses c ON c.id = l.course_id WHERE replace(lower(trim(l.sharer)), ' ', '') = ? AND (l.sharer_rank <> '' OR l.sharer_title <> '') ORDER BY COALESCE(l.event_date, c.event_start, '') DESC, l.rowid DESC LIMIT 20").bind(k).all<{ r: string; t: string }>();
        vals.rank = results.find((x) => x.r && rankMap.has(x.r))?.r ?? "";
        vals.title = results.find((x) => x.t.trim())?.t.trim() ?? "";
      }
      // 獎銜選項以中央為準（人名簿用中央的選項檢查）；讀不到才用本站的獎銜表。
      const rankOptions = opts.length ? opts : [...rankMap.values()].filter((r) => r.order > 0 && r.order < 1000000).map((r) => ({ value: r.code, label: r.name }));
      return { name, vals, rankOptions, personId: found?.personId ?? null, displayName: found?.displayName || null, aliases: found?.aliases ?? [] };
    },
  ],
  [
    "PUT",
    /^\/admin\/sharers\/defaults$/,
    async (ctx) => {
      // 寫回中央人名簿（串接指令 2026-12-11.7）：有 person_id 就 PUT 只送改了的欄位；沒有就 POST 新增。用超級管理員本人的 Token。
      // 錯誤：409 duplicate_name「這個名字已經是○○的名字或其他寫法」；422 標出欄位（code＝invalid_field:<欄位>）；其他非 200 一律當作沒有權限。
      const s = requirePeopleWriter(requireSuperAdmin(ctx));
      const b = await readJson<{ name?: unknown; vals?: unknown; aliases?: unknown }>(ctx.req);
      const name = String(b.name ?? "").trim().slice(0, 60);
      if (!name) fail(400, "invalid_input", "請指定上台者");
      const k = nameKey(name);
      if (await ctx.db.prepare("SELECT 1 FROM sharer_links WHERE name_key = ?").bind(k).first()) fail(409, "sharer_linked", "這位上台者已經綁定會員，請改用代填會員資料");
      const v = parseSharerDefaults(JSON.stringify(b.vals ?? {}));
      for (const key of SHARER_DEFAULT_KEYS) v[key] = v[key].trim();
      const cur = (await sharerDefaultsOf(ctx.db, ctx.env, [name], true)).get(k);
      const secret = ctx.env.CENTRAL_SERVICE_SECRET;
      let r;
      if (cur?.personId) {
        const aliases = b.aliases === undefined ? undefined : cleanAliases(b.aliases, cur.displayName || name);
        const body = changedFields(cur, v, aliases);
        if (!Object.keys(body).length) return { ok: true, vals: v, personId: cur.personId, aliases: cur.aliases };
        r = await peopleCall(s.token, `/${encodeURIComponent(cur.personId)}`, { method: "PUT", body: JSON.stringify(body) });
      } else {
        const extra = b.aliases === undefined ? [] : cleanAliases(b.aliases, "");
        r = await peopleCall(s.token, "", { method: "POST", body: JSON.stringify(personBody(name, v, { aliases: extra })) });
      }
      if (r.status < 200 || r.status >= 300) {
        const e = await peopleError(secret, r);
        fail(e.status, e.code, e.message);
      }
      const p = toPerson((r.body?.person as unknown) ?? r.body);
      const personId = p?.personId ?? cur?.personId ?? null;
      await ctx.db.batch([...(personId ? [rememberPerson(ctx.db, name, personId)] : []), audit(ctx.db, s.sub, "sharer.defaults", "sharer", k, personId ?? "")]);
      soundCacheReset();
      return { ok: true, vals: p ? sharerPersonOf(p) : v, personId, aliases: p?.aliases ?? [] }; // 中央存好的值（上手可能已換成夫妻 display），畫面用它更新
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
      memberPhotoReset(); // 頭像庫改了：全站統一頭像馬上換
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/my\/sharer-names$/,
    async (ctx) => {
      // 我被綁定的分享者名字（杜杜龍 2026-12-07：分享者本人可以在「我 › 上台」自己管理人物照）。
      const s = requireMember(ctx);
      const { results } = await ctx.db.prepare("SELECT sharer_name, name_key FROM sharer_links WHERE member_sub = ? ORDER BY sharer_name").bind(s.sub).all<{ sharer_name: string; name_key: string }>();
      // 本人的人物照（杜杜龍 2026-12-10）：個人資訊卡（首頁、「我」、至尊模式頁）用這些照片輪播，不用 Google 預設大頭照。
      const keys = [...new Set(results.map((r) => r.name_key))];
      const pm = keys.length ? await sharerPhotos(ctx.db, keys) : null;
      const photos = pm ? [...new Set(keys.flatMap((k) => pm.get(k)?.urls ?? []))] : [];
      return { names: results.map((r) => r.sharer_name), photos };
    },
  ],
  [
    "GET",
    /^\/my\/success-path$/,
    async (ctx) => {
      // 我的上台：這位會員本人分享過的課程卡（每門課一張，同系列不合併）；沒有綁定就是空的，前端不顯示這一條。
      const s = requireMember(ctx);
      // 資料庫來回趟數（2026-12-08 深度健康檢查，平均 850ms）：綁定名字只查一次；有綁定時，分享者索引與課程清單同時查（原本一個等一個，還重複查了綁定表）。
      const keys = new Set((await ctx.db.prepare("SELECT name_key FROM sharer_links WHERE member_sub = ?").bind(s.sub).all<{ name_key: string }>()).results.map((r) => r.name_key));
      if (!keys.size) return { courses: [] };
      // 哪幾門課＝本人上台過「上台教材」（stageLessonSql，和「我」頁上台同一份判斷，杜杜龍 2026-12-10 兩邊同步）的課。
      const isMine = (r: { sharer: string; extra_sharers: string }) => [r.sharer, ...parseExtraSharers(r.extra_sharers).map((x) => x.name)].some((n) => n.trim() && keys.has(nameKey(n)));
      const [shared, everyCourse] = await Promise.all([
        ctx.db.prepare(`SELECT l.course_id, l.sharer, l.extra_sharers FROM lessons l WHERE (l.sharer <> '' OR l.extra_sharers <> '[]') AND ${stageLessonSql("l")}`).all<{ course_id: string; sharer: string; extra_sharers: string }>(),
        listCourses(ctx, false),
      ]);
      const ids = new Set(shared.results.filter(isMine).map((r) => r.course_id));
      if (!ids.size) return { courses: [] };
      // 和「我」頁上台一樣只列已上架、不是私密連結的課（私密連結不出現在前台任何清單）。
      const all = everyCourse.filter((c) => ids.has(c.id) && c.status === "published" && c.viewScope !== "link_login" && c.viewScope !== "link_guest");
      // 每門課附上「他分享的第一堂」所在的區塊編號（shareBlock）與那一堂的編號（shareLesson）：前端點卡片直接跳到那一堂，
      // 只把那一列教材標成金色（杜杜龍 2026-12-05：不要框整個區塊）。
      const blockOf = new Map<string, string>();
      const lessonOf = new Map<string, string>();
      // 這門課裡本人上台的每一堂（照課程裡的順序）：兩堂以上時，點卡片彈出上拉選單列出這幾堂（杜杜龍 2026-12-10）。
      const lessonsOf = new Map<string, string[]>();
      if (all.length) {
        const mark = all.map(() => "?").join(",");
        const { results } = await ctx.db
          .prepare(`SELECT id, course_id, kind, media_type, sharer, extra_sharers FROM lessons WHERE course_id IN (${mark}) ORDER BY course_id, position`)
          .bind(...all.map((c) => c.id))
          .all<{ id: string; course_id: string; kind: string; media_type: string; sharer: string; extra_sharers: string }>();
        const head = new Map<string, string>();
        for (const r of results) {
          if (r.kind === "section") head.set(r.course_id, r.id);
          if (!isStageLesson(r) || !isMine(r)) continue;
          lessonsOf.set(r.course_id, [...(lessonsOf.get(r.course_id) ?? []), r.id]);
          if (lessonOf.has(r.course_id)) continue;
          lessonOf.set(r.course_id, r.id);
          if (head.has(r.course_id)) blockOf.set(r.course_id, head.get(r.course_id)!);
        }
      }
      return { courses: all.map((c) => ({ ...c, shareBlock: blockOf.get(c.id) ?? null, shareLesson: lessonOf.get(c.id) ?? null, shareLessons: lessonsOf.get(c.id) ?? [] })) };
    },
  ],
];

/** 帳號合併頁按過「不是同一個人」的組合（兩個會員編號，小的在前）。 */
/** 同音字或 3 字以上錯 1 字的兩個帳號（全站人名規則 nameTypoMatch）：帳號合併頁與「主動提醒」共用。只比對、不存名字。 */
export async function typoPairs(list: { id: string; names: string[] }[]): Promise<{ a: string; b: string }[]> {
  const { nameTypoMatch } = await import("../phonetic-search.ts");
  // 同音字／錯字一定字數相同：先照字數分組，只比同一組
  const byLen = new Map<number, { id: string; name: string }[]>();
  for (const m of list) for (const n of m.names) { const k = [...n.replace(/\s+/g, "")].length; byLen.set(k, [...(byLen.get(k) ?? []), { id: m.id, name: n }]); }
  const seen = new Set<string>();
  const pairs: { a: string; b: string }[] = [];
  for (const group of byLen.values())
    for (let i = 0; i < group.length && pairs.length < 200; i++)
      for (let j = i + 1; j < group.length; j++) {
        const x = group[i]!, y = group[j]!;
        if (x.id === y.id || !nameTypoMatch(x.name, y.name)) continue;
        const key = x.id < y.id ? `${x.id}|${y.id}` : `${y.id}|${x.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pairs.push({ a: x.id, b: y.id });
      }
  return pairs;
}

type SharerSuggestion = { key: string; name: string; lessons: number; candidates: { sub: string; name: string; legalName: string; avatar: string | null; by: "legal" | "nick" }[] };
/** 還沒綁定的上台者名字和會員本名完全相同的建議（綁定頁與「主動提醒」共用；要超級管理員本人的登入才查得到還沒用過行動大學的會員）。 */
export async function sharerSuggestions(ctx: Pick<Ctx, "db" | "env" | "session">): Promise<SharerSuggestion[]> {
  const [shIdx, links, pool, ups] = await Promise.all([
    sharerIndex(ctx.db),
    ctx.db.prepare("SELECT name_key FROM sharer_links").all<{ name_key: string }>(),
    ctx.db.prepare("SELECT sub, name, avatar FROM member_profiles WHERE name <> '' ORDER BY updated_at DESC LIMIT 2000").all<{ sub: string; name: string; avatar: string }>(),
    uplineNameIndex(ctx.env, ctx.db).catch(() => new Map<string, { name: string; plat: number; diam: number }>()),
  ]);
  // 比對名單＝分享者＋會員自己填的上手白金、上手鑽石名字（杜杜龍 2026-12-12；上手名字沒有教材，堂數算 0）。
  const idx = new Map<string, { name: string; lessons: number }>([...ups].map(([k, u]) => [k, { name: u.name, lessons: 0 }]));
  for (const [k, e] of shIdx) idx.set(k, { name: e.name, lessons: e.lessons });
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
      // 只比對本名（杜杜龍 2026-12-12 全站不用暱稱）；本站記的名稱也已經是本名。
      const by = nameKey(ln || p.name) === k ? "legal" : null;
      if (by) cands.push({ sub: p.sub, name: ln || p.name, legalName: ln || p.name, avatar: p.avatar || null, by });
    }
    // 優先核對「本名」（杜杜龍 2026-12-06）：有本名相符的會員就只列他們；完全沒有才退而求其次列暱稱相符的。
    const legalHits = cands.filter((x) => x.by === "legal");
    const use = legalHits.length ? legalHits : cands;
    if (use.length) out.push({ key: k, name: idx.get(k)!.name, lessons: idx.get(k)!.lessons, candidates: use.slice(0, 5) });
  }
  // 還沒用過行動大學的會員不在本站名單：沒有找到建議的分享者名字，再向會員中心依暱稱查（完全相同才列；暱稱與本名都以會員中心為準，不存）。
  // 一次最多查 60 個名字（出現堂數多的優先）、同時 10 個，避免拖慢；已用本站名單找到的不再查。
  const token = ctx.session?.kind === "central" && mayManageStaff(ctx.session.roles) ? ctx.session.token : null;
  if (token) {
    const found = new Set(out.map((o) => o.key));
    const todo = [...wanted].filter((k) => !found.has(k) && [...idx.get(k)!.name].length >= 2).sort((a, b) => idx.get(b)!.lessons - idx.get(a)!.lessons).slice(0, 60);
    const hits: { key: string; m: { memberId: string; name: string; center: string } }[] = [];
    for (let i = 0; i < todo.length; i += 10) {
      const part = await Promise.all(
        todo.slice(i, i + 10).map(async (k) => {
          const st = await staffSearch(token, idx.get(k)!.name).catch(() => null);
          return (st?.members ?? []).map((m) => ({ key: k, m }));
        }),
      );
      for (const h of part.flat()) hits.push(h);
    }
    const names = hits.length ? await lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, [...new Set(hits.map((h) => h.m.memberId))].slice(0, 200)).catch(() => new Map<string, string>()) : new Map<string, string>();
    const by = new Map<string, { sub: string; name: string; legalName: string; avatar: string | null; by: "legal" | "nick" }[]>();
    for (const h of hits) {
      const ln = names.get(h.m.memberId) ?? "";
      if (nameKey(ln) !== h.key) continue; // 本名完全相同才列（不用暱稱）
      const list = by.get(h.key) ?? [];
      if (list.length < 5) list.push({ sub: h.m.memberId, name: ln, legalName: ln, avatar: null, by: "legal" });
      by.set(h.key, list);
    }
    for (const [k, cands] of by) out.push({ key: k, name: idx.get(k)!.name, lessons: idx.get(k)!.lessons, candidates: cands });
  }
  return out.sort((a, b) => a.candidates.length - b.candidates.length || b.lessons - a.lessons);
}

const MERGE_SKIP_KEY = "account_merge_skipped";
export const mergePairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export async function mergeSkipped(db: D1Database): Promise<Set<string>> {
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(MERGE_SKIP_KEY).first<{ value: string }>().catch(() => null);
  try {
    const v = JSON.parse(row?.value ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}
