/** 行動大學 API 路由：我的：會員資料、我的最愛、通知、推播、搜尋（杜杜龍 2026-11-27 從 api.ts 拆出；順序會影響比對，同一檔內照原本順序）。 */
import { lockerShareCard } from "../core/locker-code.ts";
import { resolveShareMeta } from "../og.ts";
import { isFounder } from "../core/founder.ts";
import { saveArtRight } from "../line-actions.ts";
import { gated, gateText, loadGate } from "../core/content-gate.ts";
import { homeworkTotal, loadHomeworkNotices, readHomeworkNotices } from "../homework-notices.ts";
import { vapidPublicKey } from "../push.ts";
import { type Duty, type Notice, type NoticeLogItem, type NoticeType, NOTICE_TYPES, isNoticeType, FEATURES, LIST_COVER_COLORS, UPGRADING_MSG, cleanDeviceRaw, describeDevice, deviceKey, MEMBER_DEVICES_MAX, type DeviceInfo, type MemberDevice } from "../contract.ts";
import { checkTitle, copyList, createList, moveOwnerNumber, listStats, ownDetail, ownLists, ownedList, readItem, recordEvent, recordItemHit, setItem, refreshOwner, setNote, setSlug, viewPublic } from "../my-lists.ts";
import { rememberPlatinumBadge } from "../core/locker-badge.ts";
import { lookupAvatar, centralCardInfo, centralSetAvatar, centralDeleteAccount, lastSharerError, lookupMemberCard, lookupSharerRank, lookupSharerTitles, memberNumberOf, rankBadges, centerKey, centralProfileView, centralSetNumberUnknown, centralSuggest, centralWriteField, centralSetAmway, centralWriteMemberNumber, badgeSetView, centralSetBadgeSet, badgeArtOf, lookupLegalNames, restyleRank, viewerBadgeLookup, profileDoc, resolveCouple, couplePartner, forgetMember, profileGaps, rankOptions, rankValue, saveContactEmail, validEmail } from "../central.ts";
import { loadPermRules } from "../core/perm.ts";
import { type ClickIdentity, cleanClickPath, claimInvite, inviteNameOf, inviteStats, inviterFields, inviterOf, myInviteCode, recordInviteVisit, referrerFor, validInviteCode } from "../core/invite.ts";
import { watchOnOpen } from "../core/owner-watch.ts";
import { busy, requireSuperAdmin, syncRanks, profMemo, REVIEW_FIELD_LABEL, canCreateCourse, canViewStats, contactSettings, courseSubKey, fail, grantAchievements, iso, json, listGuard, memberPermOf, memberUrlNumber, listNumber, listQuota, lockStatesOf, memberOf, badgeNotice, myTasks, reviewLog, noticeScope, notify, pubUrl, purgeMember, rankLabelOf, ranks, readJson, requireMember, rightsOf, seriesSubKey, subscriptionState, syncContact } from "../api-core.ts";
import { cardMine, saveCard } from "../core/member-card.ts";
import { TYPO_BELOW, centralTypoHints, diamondHintsFor, friendHints, nearNorm, popularJobTitles, rankBySameCenter } from "../core/upline-hints.ts";
import { loadConfig } from "../ui-config.ts";
import { lessonMarkColsSql, lessonMarkFlags, type LessonMarkRow } from "../core/short-rules.ts";
import type { Handler } from "../api-core.ts";

/** 「我」頁的教材列（播放紀錄、說讚共用）：FROM 要有 lessons l、courses c。 */
const MY_ROW_COLS = `l.id, l.course_id AS courseId, c.title AS courseTitle, c.series AS series, l.title, (SELECT b.id FROM lessons b WHERE b.course_id = l.course_id AND b.kind = 'section' AND b.position < l.position ORDER BY b.position DESC LIMIT 1) AS blockId, l.duration_minutes AS minutes, COALESCE(l.event_date, c.event_start) AS eventDate, COALESCE(l.cover_key, c.cover_key, c.edm_key) AS coverKey, COALESCE(CASE WHEN l.cover_key IS NOT NULL THEN l.art_version END, c.art_version) AS coverVer, ${lessonMarkColsSql("l", "c")}`;
type MyRow = { id: string; courseId: string; courseTitle: string; series: string | null; title: string; blockId: string | null; minutes: number | null; eventDate: string | null; coverKey: string | null; coverVer: number | null } & LessonMarkRow;
const myRow = (r: MyRow) => ({ coverUrl: r.coverKey ? pubUrl(r.coverKey, r.coverVer ?? 0) : null, block: r.blockId, id: r.id, courseId: r.courseId, courseTitle: r.courseTitle, series: r.series ?? "", title: r.title, minutes: r.minutes ?? 0, eventDate: r.eventDate?.slice(0, 10) ?? null, ...lessonMarkFlags(r) });

export const myRoutes: [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/my\/history$/,
    async (ctx) => {
      // 播放紀錄（杜杜龍 2026-12-15）：「我」頁學習中下方的清單改成「單一教材列」，最近播放的在最上面，
      // 每列有系列 › 課程麵包屑、最近一次播放的日期時間、看到幾 %（lesson_watch 的 ratio）；點了進課程頁、捲到那一列並高光（同「我的上台」）。
      const s = requireMember(ctx);
      const { results } = await ctx.db
        .prepare(`SELECT ${MY_ROW_COLS}, w.ratio AS ratio, w.updated_at AS watchedAt FROM lesson_watch w JOIN lessons l ON l.id = w.lesson_id JOIN courses c ON c.id = l.course_id WHERE w.member_sub = ? AND c.status = 'published' AND l.kind <> 'section' ORDER BY w.updated_at DESC LIMIT 100`)
        .bind(s.sub)
        .all<MyRow & { ratio: number; watchedAt: string }>();
      return results.map((r) => ({ ...myRow(r), percent: Math.max(0, Math.min(100, Math.round((r.ratio ?? 0) * 100))), watchedAt: r.watchedAt }));
    },
  ],
  [
    "GET",
    /^\/my\/likes$/,
    async (ctx) => {
      // 說讚（杜杜龍 2026-12-23）：我按過讚的教材，最近按的在最上面；和播放紀錄同一種列。
      const s = requireMember(ctx);
      const { results } = await ctx.db
        .prepare(`SELECT ${MY_ROW_COLS} FROM lesson_likes k JOIN lessons l ON l.id = k.lesson_id JOIN courses c ON c.id = l.course_id WHERE k.member_sub = ? AND c.status = 'published' ORDER BY k.created_at DESC LIMIT 200`)
        .bind(s.sub)
        .all<MyRow>();
      return results.map(myRow);
    },
  ],
  // 個人名片（杜杜龍 2026-12-12）：「我 › 我的名片」讀目前內容與可選項目、存檔。
  ["GET", /^\/me\/card$/, async (ctx) => {
    const s = requireMember(ctx);
    const { lookupPublicCodes } = await import("../central-lookups.ts");
    const code = (await lookupPublicCodes(ctx.env.CENTRAL_SERVICE_SECRET, [s.sub]).catch(() => new Map<string, string>())).get(s.sub) ?? null;
    return cardMine(ctx.db, s.sub, code);
  }],
  ["PUT", /^\/me\/card$/, async (ctx) => {
    const s = requireMember(ctx);
    return { card: await saveCard(ctx.db, s.sub, await readJson<unknown>(ctx.req)) };
  }],
  // 「我」頁的快捷按鈕（杜杜龍 2026-12-11）：選了哪 4 個存在雲端，所有裝置同步。沒設定過回空陣列（畫面用預設）。
  ["GET", /^\/me\/quick$/, async (ctx) => {
    const s = requireMember(ctx);
    const row = await ctx.db.prepare("SELECT me_quick FROM member_prefs WHERE member_sub = ?").bind(s.sub).first<{ me_quick: string }>().catch(() => null);
    let keys: unknown = [];
    try {
      keys = row?.me_quick ? JSON.parse(row.me_quick) : [];
    } catch {
      keys = [];
    }
    // 預設順序依身份（杜杜龍 2026-12-15，取代獎銜門檻；不再依點擊次數排序）：非安麗會員／安麗會員消費者／安麗事業經營者各一組，
    // 在「我」頁右上角「編輯」設定。會員自訂過（keys 有值）就照自己的。讀不到會員中心時用事業經營者那組。
    const app = (await loadConfig(ctx.db)).app;
    const view = s.kind === "central" ? await centralProfileView(s.sub, s.token).catch(() => null) : null;
    const identity = !view ? "amway" : !view.enabled ? "non" : view.newcomer?.on ? "newcomer" : "amway";
    const defaults = identity === "non" ? app.meQuickNon : identity === "newcomer" ? app.meQuickNewcomer : app.meQuickAmway;
    return { keys: Array.isArray(keys) ? keys.filter((x) => typeof x === "string").slice(0, 4) : [], defaults, identity };
  }],
  ["PUT", /^\/me\/quick$/, async (ctx) => {
    const s = requireMember(ctx);
    const b = await readJson<{ keys?: unknown }>(ctx.req);
    const keys = [...new Set((Array.isArray(b.keys) ? b.keys : []).filter((x): x is string => typeof x === "string" && /^[a-z]{2,20}$/.test(x)))].slice(0, 4);
    await ctx.db.prepare("INSERT INTO member_prefs (member_sub, me_quick) VALUES (?1, ?2) ON CONFLICT(member_sub) DO UPDATE SET me_quick = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(s.sub, JSON.stringify(keys)).run();
    return { keys };
  }],
  // 字幕設定（杜杜龍 2026-12-17：同一個帳號在不同裝置登入要一樣）：存每位會員自己的字幕樣式（原樣存 JSON，格式由 App 的 caption-style.ts 檢查）。沒存過回 null。
  ["GET", /^\/me\/cc-style$/, async (ctx) => {
    const s = requireMember(ctx);
    const row = await ctx.db.prepare("SELECT cc_style AS v FROM member_prefs WHERE member_sub = ?").bind(s.sub).first<{ v: string }>().catch(() => null);
    let style: unknown = null;
    try {
      style = row?.v ? JSON.parse(row.v) : null;
    } catch {
      style = null;
    }
    return { style };
  }],
  ["PUT", /^\/me\/cc-style$/, async (ctx) => {
    const s = requireMember(ctx);
    const b = await readJson<{ style?: unknown }>(ctx.req);
    if (!b.style || typeof b.style !== "object" || Array.isArray(b.style)) fail(400, "bad_request", "字幕設定格式不對");
    const json = JSON.stringify(b.style);
    if (json.length > 2000) fail(400, "bad_request", "字幕設定太長了");
    await ctx.db.prepare("INSERT INTO member_prefs (member_sub, cc_style) VALUES (?1, ?2) ON CONFLICT(member_sub) DO UPDATE SET cc_style = ?2, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(s.sub, json).run();
    return { ok: true };
  }],
  // ----- 加入我的最愛 -----
  ["GET", /^\/my-lists$/, (ctx) => listGuard(async () => {
    const s = requireMember(ctx);
    // 更新清單上的擁有者名字頭像、讀清單、讀可建數量：三件事同時做（杜杜龍 2026-12-13 優化讀取速度：原本一件接一件要 5 趟）。
    const q = ctx.url.searchParams;
    const it = q.get("kind") && q.get("ref") ? readItem({ kind: q.get("kind"), ref: q.get("ref") }) : undefined;
    const [, lists, quota] = await Promise.all([s.name ? refreshOwner(ctx.db, s.sub, s.name, s.kind === "central" ? s.avatarUrl : null) : null, ownLists(ctx.db, s.sub, it), listQuota(ctx, s.sub)]);
    return { lists, quota };
  })],
  ["POST", /^\/my-lists$/, (ctx) => listGuard(async () => {
    const s = requireMember(ctx);
    const b = await readJson<{ title?: unknown; kind?: unknown; ref?: unknown; ref2?: unknown }>(ctx.req);
    const title = checkTitle(b.title);
    const id = await createList(ctx.db, s, await listNumber(s), title, await listQuota(ctx, s.sub));
    if (b.kind && b.ref) await setItem(ctx.db, id, readItem(b), true);
    const it = b.kind && b.ref ? readItem(b) : undefined;
    return { id, lists: await ownLists(ctx.db, s.sub, it), quota: await listQuota(ctx, s.sub) };
  })],
  // 每個內容在我的幾份清單裡（全站所有「加入我的最愛」按鈕共用一次查詢）。
  ["GET", /^\/my-lists\/marks$/, async (ctx) => {
    const s = requireMember(ctx);
    const { results } = await ctx.db.prepare("SELECT i.kind, i.ref, COUNT(*) AS n FROM my_list_items i JOIN my_lists l ON l.id = i.list_id WHERE l.owner_sub = ? GROUP BY i.kind, i.ref").bind(s.sub).all<{ kind: string; ref: string; n: number }>();
    return { marks: Object.fromEntries(results.map((r) => [`${r.kind}:${r.ref}`, r.n])) };
  }],
  ["GET", /^\/my-lists\/(l[\w]{4,20})$/, (ctx, [id]) => listGuard(async () => ownDetail(ctx.db, await ownedList(ctx.db, requireMember(ctx).sub, id!)))],
  ["PATCH", /^\/my-lists\/(l[\w]{4,20})$/, (ctx, [id]) => listGuard(async () => {
    const s = requireMember(ctx);
    const l = await ownedList(ctx.db, s.sub, id!);
    const b = await readJson<{ title?: unknown; slug?: unknown; coverItemId?: unknown; coverMode?: unknown; coverBgId?: unknown; coverColor?: unknown; coverText?: unknown; coverTextOn?: unknown; subtitle?: unknown; showCard?: unknown }>(ctx.req);
    if (b.coverMode !== undefined) {
      // 封面類型：內容封面／自訂封面（管理員的底圖或單色＋文字）；會員不能上傳封面圖。
      if (b.coverMode !== "item" && b.coverMode !== "text") fail(400, "invalid_cover_mode", "封面類型不正確");
      await ctx.db.prepare("UPDATE my_lists SET cover_mode = ? WHERE id = ?").bind(b.coverMode, l.id).run();
    }
    if (b.coverBgId !== undefined) {
      const bid = typeof b.coverBgId === "string" && b.coverBgId ? b.coverBgId : null;
      if (bid && !(await ctx.db.prepare("SELECT 1 AS ok FROM list_cover_bgs WHERE id = ?").bind(bid).first())) fail(404, "not_found", "找不到這張底圖");
      await ctx.db.prepare("UPDATE my_lists SET cover_bg_id = ? WHERE id = ?").bind(bid, l.id).run();
    }
    if (b.coverColor !== undefined) {
      const col = typeof b.coverColor === "string" ? b.coverColor.toUpperCase() : "";
      if (col && !LIST_COVER_COLORS.some((x) => x.hex === col)) fail(400, "invalid_color", "請從色票選一種顏色");
      await ctx.db.prepare("UPDATE my_lists SET cover_color = ? WHERE id = ?").bind(col || null, l.id).run();
    }
    if (b.coverText !== undefined) {
      // 封面上的自訂文字（空＝用清單名稱）；最多 40 字。
      const t = typeof b.coverText === "string" ? b.coverText.trim().slice(0, 40) : "";
      await ctx.db.prepare("UPDATE my_lists SET cover_text = ? WHERE id = ?").bind(t || null, l.id).run();
    }
    if (b.coverTextOn !== undefined) await ctx.db.prepare("UPDATE my_lists SET cover_text_on = ? WHERE id = ?").bind(b.coverTextOn ? 1 : 0, l.id).run();
    if (b.title !== undefined) await ctx.db.prepare("UPDATE my_lists SET title = ? WHERE id = ?").bind(checkTitle(b.title), l.id).run();
    // 副標題（最多 80 字，可空白）與「最上方顯示我的個人資訊卡」（杜杜龍 2026-12-09）。
    if (b.subtitle !== undefined) await ctx.db.prepare("UPDATE my_lists SET subtitle = ? WHERE id = ?").bind(typeof b.subtitle === "string" ? b.subtitle.trim().slice(0, 80) : "", l.id).run();
    if (b.showCard !== undefined) await ctx.db.prepare("UPDATE my_lists SET show_card = ? WHERE id = ?").bind(b.showCard ? 1 : 0, l.id).run();
    if (b.slug !== undefined) await setSlug(ctx.db, l, b.slug);
    if (b.coverItemId !== undefined) {
      const cid = typeof b.coverItemId === "string" && b.coverItemId ? b.coverItemId : null;
      if (cid && !(await ctx.db.prepare("SELECT 1 AS ok FROM my_list_items WHERE id = ? AND list_id = ?").bind(cid, l.id).first())) fail(404, "not_found", "找不到這個項目");
      // 指定某個內容當封面＝切到內容封面；取消指定＝回到預設的文字封面（除非同一次請求自己指定了封面類型）。
      await ctx.db.prepare(b.coverMode === undefined ? "UPDATE my_lists SET cover_item_id = ?, cover_mode = ? WHERE id = ?" : "UPDATE my_lists SET cover_item_id = ? WHERE id = ?").bind(...(b.coverMode === undefined ? [cid, cid ? "item" : "text", l.id] : [cid, l.id])).run();
    }
    return ownDetail(ctx.db, await ownedList(ctx.db, s.sub, l.id));
  })],
  ["DELETE", /^\/my-lists\/(l[\w]{4,20})$/, (ctx, [id]) => listGuard(async () => {
    const s = requireMember(ctx);
    const l = await ownedList(ctx.db, s.sub, id!);
    if (l.cover_key) await ctx.env.MEDIA?.delete(l.cover_key).catch(() => undefined);
    await ctx.db.batch([ctx.db.prepare("DELETE FROM my_list_items WHERE list_id = ?").bind(l.id), ctx.db.prepare("DELETE FROM my_list_visitors WHERE list_id = ?").bind(l.id), ctx.db.prepare("DELETE FROM my_list_hits WHERE list_id = ?").bind(l.id), ctx.db.prepare("DELETE FROM my_list_item_hits WHERE list_id = ?").bind(l.id), ctx.db.prepare("DELETE FROM my_list_events WHERE list_id = ?").bind(l.id), ctx.db.prepare("DELETE FROM my_lists WHERE id = ?").bind(l.id)]);
    return { ok: true };
  })],
  ["PUT", /^\/my-lists\/(l[\w]{4,20})\/item$/, (ctx, [id]) => listGuard(async () => {
    const s = requireMember(ctx);
    const l = await ownedList(ctx.db, s.sub, id!);
    const b = await readJson<{ kind?: unknown; ref?: unknown; ref2?: unknown; on?: unknown }>(ctx.req);
    return { count: await setItem(ctx.db, l.id, readItem(b), b.on !== false) };
  })],
  ["PATCH", /^\/my-lists\/(l[\w]{4,20})\/items\/(i[\w]{4,20})$/, (ctx, [id, itemId]) => listGuard(async () => {
    const s = requireMember(ctx);
    const l = await ownedList(ctx.db, s.sub, id!);
    await setNote(ctx.db, l.id, itemId!, (await readJson<{ note?: unknown }>(ctx.req)).note);
    return ownDetail(ctx.db, l);
  })],
  ["GET", /^\/my-lists\/(l[\w]{4,20})\/stats$/, (ctx, [id]) => listGuard(async () => listStats(ctx.db, (await ownedList(ctx.db, requireMember(ctx).sub, id!)).id))],
  // 清單主人按「分享」「複製連結」時記一次；訪客點開某個項目時該項目 +1（成效頁的分享成效、最受歡迎項目；杜杜龍 2026-11-22）。
  ["POST", /^\/my-lists\/(l[\w]{4,20})\/share$/, (ctx, [id]) => listGuard(async () => {
    const l = await ownedList(ctx.db, requireMember(ctx).sub, id!);
    await recordEvent(ctx.db, l.id, "share");
    return { ok: true };
  })],
  ["POST", /^\/my-lists\/view\/([\w-]{2,40})\/([\w-]{3,30})\/item\/(i[\w]{4,20})\/hit$/, (ctx, [number, slug, itemId]) => listGuard(async () => {
    await recordItemHit(ctx.db, number!, slug!, itemId!, ctx.session?.sub ?? null);
    return { ok: true };
  })],
  // 公開檢視（所有清單都公開，訪客也能看）；每次進入點擊 +1。
  ["POST", /^\/my-lists\/view\/([\w-]{2,40})\/([\w-]{3,30})$/, (ctx, [number, slug]) => listGuard(async () => {
    const b = await readJson<{ vid?: unknown; hint?: unknown; referrer?: unknown }>(ctx.req);
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
    const view = await viewPublic(ctx.db, number!, slug!, str(b.vid, 40), ctx.session?.sub ?? null, str(b.hint, 30), str(b.referrer, 200));
    // 分享者的獎銜與徽章（Amway 資料：每次載入才向中央查，不保存）；查不到就只有頭像與姓名。超級管理員另外看得到查不到的原因（除錯用）。
    // 頭像資訊卡第二行（年資・會員編號・中心，杜杜龍 2026-12-07）：只給登入的會員看（訪客看不到會員編號與中心）。
    // 獎章樣式只有自己看得到（串接指令 2026-12-09.13）：登入的會員看到的是自己選的那一套；訪客看到預設版本。
    const s = ctx.session;
    // 清單主人關掉「顯示個人資訊卡」就不查（杜杜龍 2026-12-09）。
    if (!view.showCard) return { ...view, sharer: null, card: null };
    // 清單主人的職稱（杜杜龍 2026-12-10：資訊卡完整列出所有職稱，和「我」頁同一個 SelfInfoCard）；即時向會員中心讀、不保存。
    const [found, card, viewer, jobTitle] = await Promise.all([lookupSharerRank(ctx.env.CENTRAL_SERVICE_SECRET, view.ownerSub).catch(() => null), s ? lookupMemberCard(ctx.env.CENTRAL_SERVICE_SECRET, view.ownerSub).catch(() => null) : null, s?.kind === "central" ? viewerBadgeLookup(s.token, s.sub).catch(() => null) : null, lookupSharerTitles(ctx.env.CENTRAL_SERVICE_SECRET, view.ownerSub).catch(() => "")]);
    const r = restyleRank(found, viewer);
    const sharer = r ? { rankLabel: r.rankLabel, rankBadge: r.rankBadge, rankBadgeArt: r.rankBadgeArt } : null; // 獎銜代碼只在伺服器內對照用，不回給畫面
    return { ...view, sharer, card, jobTitle, founder: await isFounder(ctx.db, view.ownerSub), ...(sharer || !ctx.session?.roles.includes("super_admin") ? {} : { sharerError: lastSharerError }) };
  })],
  // 把別人的清單複製成自己的新清單（額度不夠會提示要完成哪個成就）。
  ["POST", /^\/my-lists\/view\/([\w-]{2,40})\/([\w-]{3,30})\/copy$/, (ctx, [number, slug]) => listGuard(async () => {
    const s = requireMember(ctx);
    return { id: await copyList(ctx.db, s, await listNumber(s), number!, slug!, await listQuota(ctx, s.sub)) };
  })],
  [
    "GET",
    /^\/me\/notification-settings$/,
    async (ctx) => {
      const s = requireMember(ctx);
      await syncContact(ctx, s).catch(() => undefined);
      return contactSettings(ctx, s);
    },
  ],
  [
    "PUT",
    /^\/me\/notification-settings$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const body = await readJson<{ email?: unknown; notifyEmail?: unknown }>(ctx.req);
      let email: string | null | undefined;
      if (body.email !== undefined) {
        if (body.email === null || body.email === "") email = null;
        else if (typeof body.email === "string" && validEmail(body.email.trim())) email = body.email.trim().toLowerCase();
        else return fail(400, "invalid_email", "Email 格式不正確");
      }
      if (body.notifyEmail !== undefined && typeof body.notifyEmail !== "boolean") return fail(400, "invalid_request", "通知方式格式不正確");
      await syncContact(ctx, s).catch(() => undefined);
      if (email !== undefined) {
        // 正本在會員中心：先寫回中央，成功才更新這裡的副本。
        if (s.kind === "central" && !(await saveContactEmail(s.sub, s.token, email))) return fail(502, "central_unavailable", UPGRADING_MSG);
        // 中央會員不在本地留副本；只有模擬會員（測試）寫本地欄位。
        if (s.kind !== "central")
          await ctx.db
            .prepare("INSERT INTO member_contacts (member_sub, email) VALUES (?, ?) ON CONFLICT(member_sub) DO UPDATE SET email = excluded.email, synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
            .bind(s.sub, email)
            .run();
      }
      if (typeof body.notifyEmail === "boolean") {
        await ctx.db
          .prepare("INSERT INTO member_contacts (member_sub, notify_email) VALUES (?, ?) ON CONFLICT(member_sub) DO UPDATE SET notify_email = excluded.notify_email")
          .bind(s.sub, body.notifyEmail ? 1 : 0)
          .run();
      }
      return contactSettings(ctx, s);
    },
  ],
  [
    "GET",
    /^\/me$/,
    async (ctx) => {
      const s = ctx.session;
      if (!s) return { member: null };
      // fresh=1（開啟 App／重新整理／回到前景時）：丟掉這位會員在記憶體裡的會員中心資料快取，獎銜等資料立刻拿最新的。
      // 已經改在讀取登入身分之前處理（core/base.ts loadSession 的 fresh）：同一個請求才不會先問一次、丟掉、再問第二次。
      // 會員中心這次沒有回答、這台機器也沒有 5 分鐘內的職務：先不要回「一般會員」，App 會沿用原本的畫面、稍後再問（不可以讓管理按鈕消失）。
      if (s.blank) return busy();
      const labels: Record<Duty, string> = { register: "報名窗口", collect: "收費窗口", review: "審核員" };
      // 向會員中心的幾個查詢彼此獨立，同時送出（以前是一個接一個，首頁會慢）。
      const central = s.kind === "central" ? s : null;
      const [{ results }, , rankMap, rv, opts, missing, badgeMap, canStats, rights, card, avatarSet] = await Promise.all([
        ctx.db.prepare("SELECT DISTINCT duty FROM review_group_members WHERE member_sub = ?").bind(s.sub).all<{ duty: Duty }>(),
        syncContact(ctx, s).catch(() => undefined),
        ranks(ctx.db),
        central ? rankValue(central.sub, central.token).catch(() => undefined) : undefined,
        central ? rankOptions(central.token).catch(() => new Map<string, string>()) : undefined,
        central ? profileGaps(central.sub, central.token, null).catch(() => []) : undefined,
        central ? rankBadges(central.token, central.sub).catch(() => undefined) : undefined,
        canViewStats(ctx, s).catch(() => false),
        rightsOf(ctx),
        central ? centralCardInfo(central.sub, central.token).catch(() => undefined) : undefined,
        ctx.db.prepare("SELECT avatar_set_at AS at, identity_at AS idAt FROM member_profiles WHERE sub = ?").bind(s.sub).first<{ at: string | null; idAt: string | null }>().catch(() => null),
        loadPermRules(ctx.db).catch(() => undefined), // 先讀好（有 10 秒記憶），下面 memberPermOf 就不用再多一趟（杜杜龍 2026-12-13 優化讀取速度）
      ]);
      const member = memberOf(s, rankMap, { duties: results.map((r) => labels[r.duty]) });
      // 記下白金獎銜的徽章圖網址：LINE 上傳成功卡片「寰宇白金以上」選項的圖示要用（LINE 那邊沒有登入，杜杜龍 2026-12-16）。一天最多更新一次。
      if (badgeMap) {
        const keep = rememberPlatinumBadge(ctx.db, badgeMap.get("Platinum")?.url).catch((e) => console.log("白金徽章記錄失敗", String(e)));
        if (ctx.defer) ctx.defer(keep);
      }
      // 記下「可以管理哪個中心的課表／EDM」：LINE 傳課表／EDM 按一下上架要用（LINE 那邊沒有登入，杜杜龍 2026-12-16）。
      if (s.kind === "central" && !s.viewAs && !s.unsure) {
        const snap = saveArtRight(ctx.db, s, rights).catch(() => undefined);
        if (ctx.defer) ctx.defer(snap);
        else await snap;
      }
      // 頭像資訊卡第二行（年資・會員編號・中心，杜杜龍 2026-12-07）：只回給本人、不保存；換過大頭照就不再顯示相機小圖示。
      if (card) {
        // 記下編號是不是本人自己輸入的（只存是／否；「認識他」頁別人看時才知道要不要顯示，杜杜龍 2026-12-10）。
        const own = card.memberNo ? 1 : 0;
        const mark = ctx.db.prepare("UPDATE member_profiles SET number_own = ?1 WHERE sub = ?2 AND number_own IS NOT ?1").bind(own, s.sub).run().catch(() => undefined);
        if (ctx.defer) ctx.defer(mark);
        else await mark;
        member.memberNo = card.memberNo || null;
        member.joinDate = card.joinDate || null;
        member.system = card.system || null;
      }
      member.avatarChanged = !!avatarSet?.at;
      member.canViewStats = canStats;
      // 功能權限模組（core/perm.ts）：超級管理員分配的設定頁權限（有設定才有這一欄；超級管理員本人沒有）。
      const perm = await memberPermOf(ctx, s, { duties: results.map((r) => r.duty), editor: !!rights.editor }).catch(() => undefined);
      // canViewStats 維持「內建規則」的結果不動：統計分析、使用統計兩頁各自再疊上 perm（前端 features/perm/access.ts 的 canUsePage），才不會開放其中一頁、另一頁的入口也跟著出現。
      if (perm) member.perm = perm;
      if (rights.any) {
        member.courseRights = { all: rights.admin, create: canCreateCourse(rights), manageEditors: rights.admin || rights.staff, center: rights.center?.label ?? null, editor: rights.editor };
        if (rights.editor) member.titles = [...new Set([...member.titles, "小編"])];
      }
      // 被指派為窗口、小編的人登入時，補上／更新名單上的姓名（一次送出；有背景執行環境就不必等它）。
      const names = ctx.db.batch([
        ctx.db.prepare("UPDATE review_group_members SET member_name = ? WHERE member_sub = ? AND member_name <> ?").bind(s.name, s.sub, s.name),
        ctx.db.prepare("UPDATE course_editors SET member_name = ? WHERE member_sub = ? AND member_name <> ?").bind(s.name.slice(0, 60), s.sub, s.name.slice(0, 60)),
      ]).catch(() => undefined);
      if (ctx.defer) ctx.defer(names);
      else await names;
      // 獎銜表跟著中央同步（全球獎銜 43 階，2026-12-09.6）：有差異才寫入。
      if (opts?.size) {
        const sync = syncRanks(ctx.db, opts, rankMap).catch(() => false);
        if (ctx.defer) ctx.defer(sync);
        else await sync;
      }
      if (central) {
        // 獎銜：值為空或「無／none」顯示「安麗寶寶」；其餘用中央選項的名稱，查不到退回本地階梯名稱。
        if (rv !== undefined) member.rankLabel = rv && rv !== "none" && rv !== "無" ? (opts?.get(rv) ?? rankLabelOf(rv, rankMap)) : "安麗寶寶";
        if (rv !== undefined) {
          // 徽章以中央為準（badge_url 完整網址＋圖案範圍）；中央沒有徽章就不顯示。暫時備援：中央讀不到時才用本地 R2 的舊圖庫。
          const b = badgeMap;
          const info = b && rv ? b.get(rv) : undefined;
          if (b && rv) {
            member.rankBadge = info?.url ?? null;
            member.rankBadgeArt = badgeArtOf(info);
          }
        }
        // 個人資訊卡顯示本名（杜杜龍 2026-12-09）：即時向中央讀；member.name 也已是本名（2026-12-12 全站只用本名）。
        member.legalName = (await lookupLegalNames(ctx.env.CENTRAL_SERVICE_SECRET, [central.sub]).catch(() => new Map<string, string>())).get(central.sub) || null;
        // 會員中心資料有空白就提示（只傳「缺什麼」，不保存內容）。
        member.profileMissing = missing ?? [];
        // 身份三選一（杜杜龍 2026-12-14）：所有會員都要選過一次（大改版前的舊會員也要重選），還沒選＝列入缺漏、自動彈出選身份。
        // 讀不到資料庫（avatarSet 是 null）時不誤報；會員中心查不到（missing 是 undefined）時也不提醒。
        member.identityConfirmed = !!avatarSet?.idAt;
        if (missing && avatarSet !== null && !avatarSet?.idAt) member.profileMissing = [...member.profileMissing, "身份"];
        // 資料不完整時，把視窗要用的資料一起帶回去（來源都已在快取，不用再問會員中心，視窗才能立刻顯示）。
        if (member.profileMissing.length) member.profileForm = (await centralProfileView(central.sub, central.token).catch(() => null)) ?? undefined;
      }
      // 檢視身份（杜杜龍 2026-12-15：要和會員實際登入看到的一模一樣）：示範身份沒有會員本人的 Token，
      // 改用服務金鑰把個人資訊卡要的資料補齊——大頭照、獎銜與獎章圖（預設樣式；他自己選的樣式要本人 Token 才讀得到）、年資、系統、職稱、本名。只讀、不保存。
      if (s.kind === "demo" && s.viewAs) {
        const secret = ctx.env.CENTRAL_SERVICE_SECRET;
        const [found, card2, avatar, jobTitle, legal, prof] = await Promise.all([
          lookupSharerRank(secret, s.sub).catch(() => null),
          lookupMemberCard(secret, s.sub).catch(() => null),
          lookupAvatar(secret, s.sub).catch(() => ""),
          lookupSharerTitles(secret, s.sub).catch(() => ""),
          lookupLegalNames(secret, [s.sub]).catch(() => new Map<string, string>()),
          ctx.db.prepare("SELECT avatar, avatar_set_at AS at FROM member_profiles WHERE sub = ?").bind(s.sub).first<{ avatar: string | null; at: string | null }>().catch(() => null),
        ]);
        if (found) {
          member.rankLabel = found.rankLabel;
          member.rankBadge = found.rankBadge;
          member.rankBadgeArt = found.rankBadgeArt;
        }
        if (card2) {
          member.joinDate = card2.joinDate;
          member.memberNo = card2.memberNo;
          member.system = card2.system ?? null;
        }
        member.avatarUrl = prof?.avatar || avatar || null;
        member.avatarChanged = !!prof?.at;
        member.jobTitle = jobTitle || null;
        member.legalName = legal.get(s.sub) || null;
      }
      return { member };
    },
  ],
  [
    "DELETE",
    /^\/me$/,
    async (ctx) => {
      // 清除這位會員在本 App 的所有資料（會員中心 webhook 通知刪除帳號時也走同一條）。
      const s = requireMember(ctx);
      await purgeMember(ctx.db, s.sub, s.sub, "member.delete_app_data");
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/me\/delete-account$/,
    async (ctx) => {
      // App 內直接刪除帳號（杜杜龍 2026-11-23；中央串接指令 2026-11-28.3 三、9）：不再重新登入 Google，畫面上已要求輸入 ok；
      // 這裡用會員自己的 Token 呼叫中央刪除；中央成功才清掉本 App 的所有資料，失敗就完全不動並把中央的白話原因帶回。
      const s = requireMember(ctx);
      if (s.kind !== "central") return fail(400, "central_only", "只有中央會員可以使用");
      const r = await centralDeleteAccount(s.sub, s.token);
      if (!r.ok) {
        // 中央 401 改成 422，避免 App 把它當成「登入過期」而自動換發重試。
        const status = r.status === 401 ? 422 : r.status >= 500 ? 502 : r.status;
        return fail(status, r.code, r.message);
      }
      await purgeMember(ctx.db, s.sub, s.sub, "member.delete_account_in_app");
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/center-subscription$/,
    async (ctx) => {
      // 中心訂閱：顯示真實人數（杜杜龍 2026-12-22 永久移除 688 起跳）；訪客也看得到人數。
      const label = (ctx.url.searchParams.get("center") ?? "").trim().slice(0, 60);
      if (!label) fail(400, "invalid_center", "請指定中心");
      return subscriptionState(ctx, centerKey(label));
    },
  ],
  [
    "POST",
    /^\/center-subscription$/,
    async (ctx) => {
      // 按一下訂閱、再按一下取消。
      const s = requireMember(ctx);
      const body = await readJson<{ center?: unknown }>(ctx.req);
      const label = typeof body.center === "string" ? body.center.trim().slice(0, 60) : "";
      if (!label) fail(400, "invalid_center", "請指定中心");
      const key = centerKey(label);
      const had = await ctx.db.prepare("SELECT 1 AS ok FROM center_subscriptions WHERE member_sub = ? AND center_key = ?").bind(s.sub, key).first();
      if (had) await ctx.db.prepare("DELETE FROM center_subscriptions WHERE member_sub = ? AND center_key = ?").bind(s.sub, key).run();
      else await ctx.db.prepare("INSERT OR IGNORE INTO center_subscriptions (member_sub, center_key) VALUES (?, ?)").bind(s.sub, key).run();
      return subscriptionState(ctx, key);
    },
  ],
  [
    "GET",
    /^\/series-subscription$/,
    async (ctx) => {
      // 中心訂閱：顯示真實人數（杜杜龍 2026-12-22 永久移除 688 起跳）；訪客也看得到人數。
      const label = (ctx.url.searchParams.get("series") ?? "").trim().slice(0, 60);
      if (!label) fail(400, "invalid_series", "請指定系列");
      return subscriptionState(ctx, seriesSubKey(label));
    },
  ],
  [
    "POST",
    /^\/series-subscription$/,
    async (ctx) => {
      // 按一下訂閱、再按一下取消。
      const s = requireMember(ctx);
      const body = await readJson<{ series?: unknown }>(ctx.req);
      const label = typeof body.series === "string" ? body.series.trim().slice(0, 60) : "";
      if (!label) fail(400, "invalid_series", "請指定系列");
      const key = seriesSubKey(label);
      const had = await ctx.db.prepare("SELECT 1 AS ok FROM center_subscriptions WHERE member_sub = ? AND center_key = ?").bind(s.sub, key).first();
      if (had) await ctx.db.prepare("DELETE FROM center_subscriptions WHERE member_sub = ? AND center_key = ?").bind(s.sub, key).run();
      else await ctx.db.prepare("INSERT OR IGNORE INTO center_subscriptions (member_sub, center_key) VALUES (?, ?)").bind(s.sub, key).run();
      return subscriptionState(ctx, key);
    },
  ],
  [
    "GET",
    /^\/course-subscription$/,
    async (ctx) => {
      // 課程／教材清單頁的訂閱人數與自己有沒有訂閱（訪客也看得到人數）。
      const id = (ctx.url.searchParams.get("course") ?? "").trim().slice(0, 40);
      if (!id || !(await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE id = ?").bind(id).first())) return fail(404, "not_found", "找不到這門課程");
      return subscriptionState(ctx, courseSubKey(id));
    },
  ],
  [
    "POST",
    /^\/course-subscription$/,
    async (ctx) => {
      // 按一下訂閱、再按一下取消。
      const s = requireMember(ctx);
      const body = await readJson<{ course?: unknown }>(ctx.req);
      const id = typeof body.course === "string" ? body.course.trim().slice(0, 40) : "";
      if (!id || !(await ctx.db.prepare("SELECT 1 AS ok FROM courses WHERE id = ?").bind(id).first())) return fail(404, "not_found", "找不到這門課程");
      const key = courseSubKey(id);
      const had = await ctx.db.prepare("SELECT 1 AS ok FROM center_subscriptions WHERE member_sub = ? AND center_key = ?").bind(s.sub, key).first();
      if (had) await ctx.db.prepare("DELETE FROM center_subscriptions WHERE member_sub = ? AND center_key = ?").bind(s.sub, key).run();
      else await ctx.db.prepare("INSERT OR IGNORE INTO center_subscriptions (member_sub, center_key) VALUES (?, ?)").bind(s.sub, key).run();
      return subscriptionState(ctx, key);
    },
  ],
  [
    "GET",
    /^\/search\/scenes$/,
    async (ctx) => {
      // 相簿照片的「場景」搜尋（杜杜龍 2026-11-24）：比對 AI 辨識出的場景、行為、物品標籤；依區塊分組。鎖住的課程（獎銜、瀏覽範圍）不回結果。
      const tokens = (ctx.url.searchParams.get("q") ?? "").trim().toLowerCase().split(/\s+/).filter((t) => t.length >= 1).slice(0, 3);
      if (!tokens.length || tokens.join("").length < 2) return { hits: [] };
      const like = (t: string) => `%${t.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      type SceneRow = { id: string; r2_key: string; block_id: string; scene_text: string; block_title: string; course_id: string; course_title: string };
      const base = `SELECT cm.id, cm.r2_key, cm.owner_key AS block_id, cm.scene_text, l.title AS block_title, l.course_id, c.title AS course_title FROM cover_media cm JOIN lessons l ON l.id = cm.owner_key AND l.kind = 'section' JOIN courses c ON c.id = l.course_id WHERE cm.owner_kind = 'course' AND (cm.scene_status = 'done' OR cm.ocr_status = 'done') AND c.status = 'published'`;
      let { results } = await ctx.db
        .prepare(`${base} AND ${tokens.map(() => "lower(cm.scene_text || ' ' || cm.ocr_text) LIKE ? ESCAPE '\\'").join(" AND ")} ORDER BY cm.created_at DESC LIMIT 300`)
        .bind(...tokens.map(like))
        .all<SceneRow>();
      // 反向比對（杜杜龍 2026-11-25：說了一長句「洗蔬菜水果清潔劑…」卻找不到蔬菜水果的照片）：整句塞不進標籤時，
      // 改成「照片的某個標籤（至少 2 字、不是『室內』這類泛稱）出現在查詢句子裡」就算符合，命中標籤越多的照片越前面。
      let tagsOf: ((r: SceneRow) => string[]) | null = null;
      const { loadSearchSettings } = await import("../search-settings.ts");
      const sst = await loadSearchSettings(ctx.db);
      if (!results.length && sst.sceneReverse !== false) {
        const full = tokens.join("");
        const GENERIC = new Set(["室內", "室外", "圖片", "桌子", "椅子", "天花板", "窗戶", "燈光", "手指", "手腕", "手臂", "桌上物品"]);
        const hitTags = (r: SceneRow) => r.scene_text.split("，").map((t) => t.trim()).filter((t) => t.length >= 2 && !GENERIC.has(t) && full.includes(t.toLowerCase()));
        const all = await ctx.db.prepare(`${base} ORDER BY cm.created_at DESC LIMIT 3000`).all<SceneRow>();
        results = all.results.map((r) => [r, hitTags(r).length] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([r]) => r);
        tagsOf = hitTags;
      }
      const locks = await lockStatesOf(ctx, results.map((r) => r.course_id));
      const groups = new Map<string, { blockId: string; courseId: string; courseTitle: string; blockTitle: string; count: number; tags: Set<string>; locked: boolean; lockLines: string[]; photos: { id: string; url: string }[] }>();
      for (const r of results) {
        const lk = locks.get(r.course_id)!;
        if (sst.showLocked === false && lk.locked && !lk.manages) continue;
        const g = groups.get(r.block_id) ?? { blockId: r.block_id, courseId: r.course_id, courseTitle: r.course_title, blockTitle: r.block_title, count: 0, tags: new Set<string>(), locked: lk.locked && !lk.manages, lockLines: lk.lines, photos: [] };
        g.count++;
        if (!g.locked && g.photos.length < Number(sst.sceneMaxPhotos ?? 40)) g.photos.push({ id: r.id, url: pubUrl(r.r2_key, 0) });
        for (const t of tagsOf ? tagsOf(r) : r.scene_text.split("，")) if (tagsOf || tokens.some((k) => t.toLowerCase().includes(k))) g.tags.add(t);
        groups.set(r.block_id, g);
      }
      return { hits: [...groups.values()].slice(0, 20).map((g) => ({ blockId: g.blockId, courseId: g.courseId, courseTitle: g.courseTitle, blockTitle: g.blockTitle, count: g.count, scene: [...g.tags].slice(0, 6).join("，"), ...(g.locked ? { locked: true, lockLines: g.lockLines } : { photos: g.photos }) })) };
    },
  ],
  [
    "GET",
    /^\/search\/semantic$/,
    async (ctx) => {
      // 語意搜尋（杜杜龍 2026-11-23）：只回「意思相近的課程與章節編號」；前端只顯示自己（依權限）已取得索引裡有的，所以這裡不洩漏任何內容。
      requireMember(ctx);
      const { semanticSearch } = await import("../semantic-search.ts");
      const r = await semanticSearch(ctx.env, ctx.db, ctx.url.searchParams.get("q") ?? "");
      // 沒有權限的內容也找得到（杜杜龍 2026-11-25）：標上 locked＋原因，畫面在縮圖中央蓋鎖頭；鎖住的圖片不給放大用的圖址。
      const locks = await lockStatesOf(ctx, r.extras.flatMap((h) => (h.courseId ? [h.courseId] : [])));
      const showLocked = (await (await import("../search-settings.ts")).loadSearchSettings(ctx.db)).showLocked !== false;
      const gate = gated(ctx.session) ? await loadGate(ctx) : null;
      const artGate = gate?.on && gate.centerArt ? gateText(ctx.session) : null;
      const extras = [];
      for (const h of r.extras) {
        const lk = h.courseId ? locks.get(h.courseId) : undefined;
        if (lk && lk.locked && !lk.manages) {
          if (!showLocked) continue;
          const { image: _image, ...rest } = h;
          // 沒有權限的課程：逐字稿的內文不給看（只知道有這支教材）。
          extras.push({ ...rest, ...(h.kind === "transcript" ? { sub: "" } : {}), locked: true, lockLines: lk.lines });
        } else if (!h.courseId && h.image && artGate) {
          // 非寰宇限制（杜杜龍 2026-12-16）：中心 EDM／課表等不屬於課程的大圖，訪客與非寰宇會員不能放大。
          const { image: _image, ...rest } = h;
          extras.push({ ...rest, locked: true, lockLines: [artGate] });
        } else extras.push(h);
      }
      return { ...r, extras };
    },
  ],
  [
    "GET",
    /^\/search\/phonetic$/,
    async (ctx) => {
      // 同音搜尋（杜杜龍 2026-11-24）：語音辨識錯字（一支援＝益之源）；不用 AI、訪客也能用，只回編號。
      const { phoneticSearch } = await import("../phonetic-search.ts");
      return phoneticSearch(ctx.db, ctx.url.searchParams.get("q") ?? "");
    },
  ],
  [
    "POST",
    /^\/me\/features$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const { feature } = await readJson<{ feature?: unknown }>(ctx.req);
      if (typeof feature !== "string" || !(feature in FEATURES)) return fail(400, "invalid_feature", "功能代碼不正確");
      await ctx.db.prepare("INSERT INTO feature_uses (member_sub, feature) VALUES (?, ?) ON CONFLICT (member_sub, feature) DO UPDATE SET count = count + 1, last_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(s.sub, feature).run();
      // 只結算這個功能的徽章（便宜），達成就通知；其他徽章等會員打開學習成就頁再算。
      const defs = await ctx.db.prepare("SELECT a.id, a.name, a.icon, a.description FROM achievements a WHERE a.active = 1 AND a.condition_type = 'feature_used' AND a.feature = ? AND NOT EXISTS (SELECT 1 FROM member_achievements m WHERE m.member_sub = ? AND m.achievement_id = a.id) AND (SELECT count FROM feature_uses WHERE member_sub = ? AND feature = ?) >= a.threshold").bind(feature, s.sub, s.sub, feature).all<{ id: string; name: string; icon: string; description: string }>();
      if (defs.results.length)
        await ctx.db.batch(defs.results.flatMap((a) => [ctx.db.prepare("INSERT OR IGNORE INTO member_achievements (member_sub, achievement_id) VALUES (?, ?)").bind(s.sub, a.id), ...badgeNotice(ctx.db, s.sub, a)]));
      return { ok: true };
    },
  ],
  // 會員裝置登記（杜杜龍 2026-12-22）：登入後 App 自動送一次（同一部裝置一天最多一次），只用來排除程式問題。檢視別人身分、測試身分不記。
  [
    "POST",
    /^\/me\/device$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const raw = cleanDeviceRaw(await readJson<unknown>(ctx.req));
      if (!raw || s.viewAs || s.kind !== "central") return { ok: true };
      const info = describeDevice(raw);
      await ctx.db.batch([
        ctx.db.prepare("INSERT INTO member_devices (member_sub, dkey, info) VALUES (?, ?, ?) ON CONFLICT (member_sub, dkey) DO UPDATE SET info = excluded.info, last_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')").bind(s.sub, deviceKey(info), JSON.stringify(info)),
        ctx.db.prepare("DELETE FROM member_devices WHERE member_sub = ?1 AND dkey NOT IN (SELECT dkey FROM member_devices WHERE member_sub = ?1 ORDER BY last_at DESC LIMIT ?2)").bind(s.sub, MEMBER_DEVICES_MAX),
      ]);
      return { ok: true };
    },
  ],
  // 會員資訊面板的「使用裝置」：只有超級管理員看得到。
  [
    "GET",
    /^\/admin\/member-devices$/,
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { results } = await ctx.db.prepare("SELECT info, first_at, last_at FROM member_devices WHERE member_sub = ? ORDER BY last_at DESC").bind(ctx.url.searchParams.get("sub") ?? "").all<{ info: string; first_at: string; last_at: string }>();
      return results.map((x): MemberDevice => ({ ...(JSON.parse(x.info) as DeviceInfo), firstAt: x.first_at, lastAt: x.last_at }));
    },
  ],
  ["GET", /^\/me\/achievements$/, async (ctx) => grantAchievements(ctx, requireMember(ctx).sub)],
  [
    "GET",
    /^\/notifications$/,
    async (ctx) => {
      // 通知清單（杜杜龍 2026-12-06 重新規劃）：只有寄給自己的、不含「有新待辦」推播用的那種；種類建立時就標好，合併過的依次數改標題。
      const s = requireMember(ctx);
      const n = noticeScope(s);
      const { results } = await ctx.db
        .prepare(`SELECT id, type, title, body, link, read_at, created_at, cnt FROM notifications WHERE ${n.sql} ORDER BY created_at DESC LIMIT 300`)
        .bind(...n.args)
        .all<{ id: string; type: string; title: string; body: string; link: string; read_at: string | null; created_at: string; cnt: number }>();
      return results.map((x): Notice => {
        const type: NoticeType = isNoticeType(x.type) ? x.type : "system";
        const count = x.cnt || 1;
        const title = count > 1 ? (type === "badge" ? `獲得 ${count} 枚學習徽章` : type === "course_update" ? `${x.title}（共 ${count} 次更新）` : x.title) : x.title;
        return { id: x.id, type, group: NOTICE_TYPES[type].group, title, body: x.body, link: x.link, read: !!x.read_at, createdAt: x.created_at, count };
      });
    },
  ],
  [
    "GET",
    /^\/my\/tasks$/,
    async (ctx) => (watchOnOpen(ctx), myTasks(ctx)),
  ],
  [
    "GET",
    /^\/my\/review-log$/,
    async (ctx) => reviewLog(ctx),
  ],
  [
    "GET",
    /^\/notice-log$/,
    async (ctx) => {
      // 發送紀錄（取代「已送出〇〇通知」）：自己發出的；超級管理員看全部。最近 100 筆。
      const s = requireMember(ctx);
      const all = s.role === "admin";
      const { results } = await ctx.db
        .prepare(`SELECT id, title, link, sent, merged, created_at, actor_name FROM notice_log ${all ? "" : "WHERE actor_sub = ?"} ORDER BY created_at DESC LIMIT 100`)
        .bind(...(all ? [] : [s.sub]))
        .all<{ id: string; title: string; link: string; sent: number; merged: number; created_at: string; actor_name: string }>();
      return results.map((r): NoticeLogItem => ({ id: r.id, title: r.title, link: r.link, sent: r.sent, merged: r.merged, createdAt: r.created_at, byName: r.actor_name }));
    },
  ],

  // 「繳作業」分頁（杜杜龍 2026-11-28）：即時向繳作業系統讀、不存副本；要放在 /notifications/<id>/read 之前，避免 check 被當成通知編號。
  [
    "GET",
    /^\/homework\/total$/,
    async (ctx) => {
      // 公開：只有一個全站數字（繳作業作業總數）。放在機房快取 5 分鐘（杜杜龍 2026-12-13 優化讀取速度：原本每次都要問繳作業系統，約 0.4 秒）。
      const key = new Request(`${ctx.url.origin}/__homework_total`);
      let cache: Cache | null = null;
      try {
        cache = (caches as unknown as { default: Cache }).default;
        const hit = await cache.match(key);
        if (hit) return new Response(hit.body, hit);
      } catch {
        cache = null;
      }
      const total = await homeworkTotal(ctx.env);
      const res = new Response(JSON.stringify({ total }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300" } });
      if (cache && total !== null) await cache.put(key, res.clone()).catch(() => undefined);
      return res;
    },
  ],
  ["GET", /^\/notifications\/homework$/, async (ctx) => loadHomeworkNotices(ctx.env, requireMember(ctx).sub)],
  [
    "POST",
    /^\/notifications\/homework\/read$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const b = await readJson<{ id?: unknown }>(ctx.req);
      return { ok: await readHomeworkNotices(ctx.env, s.sub, typeof b.id === "string" ? b.id : undefined) };
    },
  ],
  [
    "POST",
    /^\/notifications\/read-all$/,
    async (ctx) => {
      const n = noticeScope(requireMember(ctx));
      await ctx.db.prepare(`UPDATE notifications SET read_at = ? WHERE read_at IS NULL AND ${n.sql}`).bind(iso(), ...n.args).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/notifications\/([\w-]+)\/read$/,
    async (ctx, [id]) => {
      const n = noticeScope(requireMember(ctx));
      await ctx.db.prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND ${n.sql}`).bind(iso(), id, ...n.args).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/me\/central-profile$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (s.kind !== "central") return fail(400, "central_only", "只有中央會員可以使用");
      const view = await centralProfileView(s.sub, s.token);
      return view ?? fail(502, "central_unavailable", UPGRADING_MSG);
    },
  ],
  // 會員本人看自己的夫妻（杜杜龍 2026-12-11：夫妻膠囊也要給會員本人看得到）。夫妻名單只存中央：
  // 用服務 Token 的 GET /v1/couples/resolve，依序拿真實姓名、暱稱去查（不另存）。回 display（整對）與 partner（另一位，分不出來是 null）；不是夫妻回 null。
  [
    "GET",
    /^\/me\/couple$/,
    async (ctx): Promise<{ display: string | null; partner: string | null }> => {
      const s = requireMember(ctx);
      if (s.kind !== "central") return { display: null, partner: null };
      const doc = await profileDoc(s.sub, s.token);
      const val = (k: string) => { const v = doc?.fields?.[k]?.value; return typeof v === "string" ? v.trim() : ""; };
      const names = [...new Set([val("legal_name")].filter(Boolean))]; // 只用本名（杜杜龍 2026-12-12 不用暱稱）
      for (const n of names) {
        const display = await resolveCouple(ctx.env.CENTRAL_SERVICE_SECRET, n);
        if (display) return { display, partner: couplePartner(display, names) };
      }
      return { display: null, partner: null };
    },
  ],
  // 我的獎章樣式（串接指令 2026-12-09.12，杜杜龍 2026-12-09）：獎章圖有三個版本，會員選了之後所有寰宇 App 都顯示那個版本。
  // 版本清單、示意圖都即時讀中央（不保存、不寫死）；變更直接寫回中央（PUT /v1/me/badge-set），點選就存。
  [
    "GET",
    /^\/me\/badge-set$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (s.kind !== "central") return fail(400, "central_only", "只有中央會員可以使用");
      return (await badgeSetView(s.sub, s.token)) ?? fail(502, "central_unavailable", UPGRADING_MSG);
    },
  ],
  [
    "PUT",
    /^\/me\/badge-set$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (s.kind !== "central") return fail(400, "central_only", "只有中央會員可以使用");
      const body = await readJson<{ set?: unknown }>(ctx.req);
      const set = typeof body.set === "string" && /^[A-Za-z0-9_]{1,40}$/.test(body.set) ? body.set : body.set === null ? null : undefined;
      if (set === undefined) return fail(400, "invalid_value", "請選擇一個獎章版本");
      const r = await centralSetBadgeSet(s.sub, s.token, set);
      if (!r.ok) return fail(r.status, "central_rejected", r.message);
      return { ok: true, set: r.set };
    },
  ],
  [
    "PUT",
    /^\/me\/central-profile$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (s.kind !== "central") return fail(400, "central_only", "只有中央會員可以使用");
      const body = await readJson<{ changes?: unknown; key?: unknown; value?: unknown; enableAmway?: unknown; setAmway?: unknown; setNewcomer?: unknown; identityConfirmed?: unknown; invite?: unknown }>(ctx.req);
      // 會員在面板上選過身份（杜杜龍 2026-12-14：所有會員都要重選一次）：儲存成功後記下時間，之後不再要求重選。
      const identityConfirmed = body.identityConfirmed === true;
      type Change = { key: "job_title" | "legal_name" | "display_name" | "contact_email" | "education_system" | "education_center" | "rank" | "upline_platinum" | "upline_diamond" | "after_meeting_group" | "member_number" | "join_date" | "app_referral" | "app_referral_detail"; value: string | null };
      const keys = ["job_title", "legal_name", "display_name", "contact_email", "education_system", "education_center", "rank", "upline_platinum", "upline_diamond", "after_meeting_group", "member_number", "join_date", "app_referral", "app_referral_detail"] as const;
      // 安麗新朋友勾勾（串接指令 2026-12-14.1）：setNewcomer true／false，寫中央 amway_newcomer（布林）。
      const setNewcomer = typeof body.setNewcomer === "boolean" ? body.setNewcomer : null;
      // 打勾／取消「我是 Amway 會員」（杜杜龍 2026-12-03：取消也能在這裡做）：setAmway true／false；舊的 enableAmway:true 仍當作打勾。
      const setAmway = typeof body.setAmway === "boolean" ? body.setAmway : body.enableAmway === true ? true : null;
      const raw = Array.isArray(body.changes) ? body.changes : setAmway !== null || setNewcomer !== null || identityConfirmed ? [] : [{ key: body.key, value: body.value }];
      if ((!raw.length && setAmway === null && setNewcomer === null && !identityConfirmed) || raw.length > 14) return fail(400, "invalid_request", "沒有要儲存的內容");
      const changes: Change[] = [];
      for (const r of raw as { key?: unknown; value?: unknown }[]) {
        const key = keys.find((k) => k === r?.key);
        if (!key) return fail(400, "invalid_field", "不能修改這個欄位");
        const v = typeof r.value === "string" ? r.value.trim().slice(0, key === "contact_email" ? 254 : key === "job_title" ? 600 : 50) : r.value === null ? null : undefined;
        if (v === undefined) return fail(400, "invalid_value", "內容格式不正確");
        if (key === "contact_email" && v && !validEmail(v.toLowerCase())) return fail(400, "invalid_email", "Email 格式不正確");
        // 加入日期（串接指令 2026-12-07.3）：年、月、日要選齊（"YYYY-MM-DD"），全空＝清空；是不是未來、存不存在的日期由中央把關（422 原文回畫面）。
        if (key === "join_date" && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return fail(400, "invalid_date", "加入日期的年、月、日要選齊");
        if (key === "app_referral" && v && !/^[a-z_]{1,30}$/.test(v)) return fail(400, "invalid_value", "「如何得知此 App？」的選項不正確");
        changes.push({ key, value: v === "" ? null : key === "contact_email" ? v!.toLowerCase() : v });
      }
      // 資料正本在會員中心：直接寫過去（不保存、不寫日誌）。獎銜以外的欄位同時送出，最後再送獎銜（中央 2026-11-23.1 起獎銜不再被系統、中心卡住，順序只是習慣）。
      const errors: string[] = [];
      let systemNotice: string | null = null; // 中央擋下「自訂系統含寰宇中心名稱」(use_hglobal_center)：原文回給畫面顯示在系統欄下方，不當一般錯誤
      let pending = false;
      let centerReferrer: string | undefined = undefined; // 先宣告、查到邀請紀錄後才填（下面的 write 會用到）
      const pendingKeys: Change[] = [];
      const write = async (c: Change) => {
        if (c.key === "contact_email") {
          if (!(await saveContactEmail(s.sub, s.token, c.value))) errors.push("Email：會員中心暫時無法儲存");
          return;
        }
        if (c.key === "member_number") {
          // 會員編號：只送編號，國家由伺服器依 Cloudflare 判斷的所在地自動帶入（不保存、不寫日誌；杜杜龍 2026-12-03）。
          if (!c.value) return void errors.push("會員編號不能空白");
          const mr = await centralWriteMemberNumber(s.token, s.sub, c.value, (ctx.req.headers.get("cf-ipcountry") ?? "").toUpperCase());
          if (!mr.ok) return void errors.push(mr.message);
          // 清單的網址編號跟著換成新編號（舊網址仍可開；杜杜龍 2026-12-10：清單第一次分享要先填會員編號）。
          forgetMember(s.sub);
          const num = memberUrlNumber(await memberNumberOf(s.sub, s.token).catch(() => null));
          if (num) await moveOwnerNumber(ctx.db, s.sub, num).catch(() => undefined);
          return;
        }
        const r = await centralWriteField(s.token, c.key, c.value, c.key === "education_center" ? centerReferrer : undefined);
        if (!r.ok) {
          if (c.key === "join_date" && r.status === 422) errors.push("加入日期不正確：不能是未來的日期、1900 年以前或不存在的日期");
          else if (c.key === "education_system" && r.reason === "use_hglobal_center") systemNotice = r.message;
          else errors.push(r.message);
        } else if (r.status === "pending") {
          pending = true;
          pendingKeys.push(c);
        }
      };
      // 邀請連結註冊的新會員（杜杜龍 2026-12-15）：不論選哪一種身份，邀請人的「系統、中心、上手白金、上手鑽石」都寫進新會員的基本資料
      // （畫面上看得到的欄位已預先填好、會員可以改；這裡補上畫面沒送的欄位，只補會員中心還空著的）。系統先寫、再寫中心。失敗不擋這次儲存。
      const claimRow = await ctx.db.prepare("SELECT inviter_sub, done_at FROM invite_claims WHERE member_sub = ?").bind(s.sub).first<{ inviter_sub: string; done_at: string | null }>().catch(() => null);
      const claim = body.invite === true ? claimRow : null;
      // 邀請註冊的中心免審核（串接指令 2026-12-15.3，三、27）：新會員第一次存中心時帶上邀請人的中央會員代號（伺服器依邀請紀錄查，不相信前端），
      // 中心和邀請人相同就由中央直接通過；通不通過一律看中央回的 status，這裡不自己判斷。資料填完（done_at）之後就不再帶。
      centerReferrer = claimRow && !claimRow.done_at ? claimRow.inviter_sub : undefined;
      const inviteExtras: { key: "education_system" | "education_center" | "upline_platinum" | "upline_diamond" | "after_meeting_group"; value: string }[] = [];
      if (claim && !claim.done_at) {
        const [f, cur] = await Promise.all([inviterFields(ctx.env, claim.inviter_sub), centralProfileView(s.sub, s.token).catch(() => null)]);
        const empty = (k: "education_system" | "education_center" | "upline_platinum" | "upline_diamond" | "after_meeting_group") => !cur || (!cur.fields[k].value && !cur.fields[k].pending);
        const pairs = [["education_system", f.system], ["education_center", f.center], ["upline_platinum", f.plat], ["upline_diamond", f.diam], ["after_meeting_group", f.amg]] as const;
        const willBeAmway = setAmway !== null ? true : cur?.enabled === true; // 這次要關 Amway 的，先寫再關
        if (willBeAmway) for (const [k, v] of pairs) if (v && !changes.some((c) => c.key === k) && empty(k)) inviteExtras.push({ key: k, value: v });
      }
      const writeInviteExtras = async () => {
        for (const c of inviteExtras) {
          const r = await centralWriteField(s.token, c.key, c.value, c.key === "education_center" ? centerReferrer : undefined).catch(() => null);
          if (r?.ok && r.status === "pending") {
            pending = true;
            pendingKeys.push(c);
          }
        }
      };
      if (setAmway === false) await writeInviteExtras();
      // 選「非安麗會員」時（杜杜龍 2026-12-14：「如何得知此 App？」三種身份都必填）：這兩個是 Amway 欄位，關掉 Amway 後中央會擋（403 amway_disabled），所以先存好再關。
      const refFirst = setAmway === false ? changes.filter((c) => c.key === "app_referral" || c.key === "app_referral_detail") : [];
      for (const c of refFirst) if (!errors.length) await write(c);
      // 勾選「我是 Amway 會員」（杜杜龍 2026-11-19：資料視窗內直接勾）：先開啟，後面的系統、中心、獎銜才寫得進去。
      if (setAmway !== null) {
        const msg = await centralSetAmway(s.token, setAmway);
        if (msg) errors.push(msg);
      }
      if (setNewcomer !== null && !errors.length) {
        const r = await centralWriteField(s.token, "amway_newcomer", setNewcomer);
        if (!r.ok) errors.push(r.message);
      }
      if (setAmway !== false && !errors.length) await writeInviteExtras();
      const rest = changes.filter((c) => !refFirst.includes(c));
      if (!errors.length) {
        // 補充說明（app_referral_detail）要等「如何得知此 App？」存好才送（中央規則：先存 app_referral）。
        await Promise.all(rest.filter((c) => c.key !== "rank" && c.key !== "app_referral_detail").map(write));
        const detail = rest.find((c) => c.key === "app_referral_detail");
        if (detail) await write(detail);
        const rank = rest.find((c) => c.key === "rank");
        if (rank) await write(rank);
      }
      // 送出申請的紀錄（杜杜龍 2026-11-19）：每個需要審核的欄位留一筆。申請人自己不再收到「已送出」通知（杜杜龍 2026-12-06 第 2 題），有結果才通知。
      for (const c of pendingKeys) {
        const label = REVIEW_FIELD_LABEL[c.key];
        if (!label || !c.value) continue;
        await ctx.db.prepare("INSERT INTO review_log (id, field_key, field_label, applicant_sub, applicant_name) VALUES (?, ?, ?, ?, ?)").bind(crypto.randomUUID(), c.key, label, s.sub, s.name).run().catch(() => undefined);
      }
      if (identityConfirmed && !errors.length && !systemNotice) {
        await ctx.db.prepare("INSERT INTO member_profiles (sub, identity_at) VALUES (?, datetime('now')) ON CONFLICT(sub) DO UPDATE SET identity_at = datetime('now')").bind(s.sub).run().catch(() => undefined);
      }
      if (claim && !claim.done_at && !errors.length) await ctx.db.prepare("UPDATE invite_claims SET done_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE member_sub = ? AND done_at IS NULL").bind(s.sub).run().catch(() => undefined);
      forgetMember(s.sub);
      // 把最新的欄位狀態一起回傳，畫面不用再多問一趟。
      const form = await centralProfileView(s.sub, s.token).catch(() => null);
      // 上手名字 → 聊天的上線／下線（杜杜龍 2026-12-18：不論審核是否通過，存好就連；core/chat-uplinks.ts）。
      if (form && ctx.env.CHAT) {
        const up = (k: "upline_platinum" | "upline_diamond") => form.fields[k].pending || form.fields[k].value || null;
        await import("../core/chat-uplinks.ts")
          .then(async (m) => {
            (await import("../central-lookups.ts")).forgetUpline(s.sub);
            await m.setNamedUplines(ctx.env.CHAT!, s.sub, m.uplineSubs([up("upline_platinum"), up("upline_diamond")], await m.nameIndex(ctx.db), s.sub), await m.profilesOf(ctx.db));
          })
          .catch((e) => console.error("chat uplines", e instanceof Error ? e.message : "error"));
      }
      return { ok: errors.length === 0 && !systemNotice, errors, pending, form, systemNotice };
    },
  ],
  [
    "POST",
    /^\/me\/avatar(\/google)?$/,
    async (ctx) => {
      // 更換大頭照（杜杜龍 2026-12-07）：畫面已裁切、縮成約 256 px 的方形 JPEG（≤128 KB），這裡原封不動用會員本人的 Token 轉給中央；
      // /me/avatar/google＝改回 Google 大頭照。圖片不存在行動大學；成功後更新本站的頭像紀錄，並記下「換過一次」（相機小圖示從此不再出現）。
      const s = requireMember(ctx);
      if (s.kind !== "central") return fail(400, "central_only", "只有中央會員可以更換大頭照");
      const google = ctx.url.pathname.endsWith("/google");
      let buf: ArrayBuffer | null = null;
      if (!google) {
        buf = await ctx.req.arrayBuffer();
        const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
        if (!buf.byteLength) return fail(400, "invalid_image", "沒有收到照片");
        if (buf.byteLength > 128 * 1024) return fail(413, "too_large", "照片太大，請裁小一點再試");
        if (!(head[0] === 0xff && head[1] === 0xd8)) return fail(400, "invalid_image", "照片格式不正確，請重新選一張");
      }
      const r = await centralSetAvatar(s.token, buf);
      if (!r.ok) return fail(r.status, "avatar_failed", r.message);
      forgetMember(s.sub);
      profMemo.delete(s.sub);
      await ctx.db
        .prepare("INSERT INTO member_profiles (sub, name, avatar, avatar_set_at, updated_at) VALUES (?1, ?2, ?3, datetime('now'), datetime('now')) ON CONFLICT(sub) DO UPDATE SET avatar = ?3, avatar_set_at = datetime('now'), updated_at = datetime('now')")
        .bind(s.sub, s.name.slice(0, 60), r.url)
        .run();
      if (s.name) await refreshOwner(ctx.db, s.sub, s.name, r.url).catch(() => undefined);
      return { ok: true, avatarUrl: r.url || null };
    },
  ],
  [
    "GET",
    /^\/me\/vocab\/near$/,
    async (ctx) => {
      // 「你是指 X 嗎？」（杜杜龍 2026-12-13）：上手白金／上手鑽石／會後會小組輸入時，找出只差一個字（或只差空白、全形半形）的既有寫法。
      // 用打的字每兩個字一段去問中央詞庫（最多 3 段），再挑「幾乎一樣但不完全一樣」的；不存任何資料。
      const s = requireMember(ctx);
      if (s.kind !== "central") return [];
      const pool = ctx.url.searchParams.get("pool");
      if (pool !== "upline_platinum" && pool !== "upline_diamond" && pool !== "after_meeting_group") return fail(400, "invalid_pool", "不支援這個詞庫");
      const raw = (ctx.url.searchParams.get("q") ?? "").slice(0, 30);
      const q = nearNorm(raw);
      const chars = [...q];
      if (chars.length < 2) return [];
      const parts = [...new Set(chars.slice(0, -1).map((_, i) => chars[i] + chars[i + 1]))].slice(0, 3);
      // 同音字／錯字（杜杜龍 2026-12-15 方案 A）：另外用每一個字去問，挑讀音全同或 3 字以上只錯 1 字的寫法（陳太榮→陳泰榮）。
      const [lists, typo] = await Promise.all([Promise.all(parts.map((p) => centralSuggest(s.token, pool, p).catch(() => [] as string[]))), centralTypoHints(s.token, [pool], raw, centralSuggest).catch(() => [] as string[])]);
      const all = [...new Set(lists.flat())];
      if (all.some((x) => x === raw.trim())) return [];
      // 只差一個字：3 個字以上才算（杜杜龍 2026-12-15：兩個字的名字不容許差一字）；只差空白、全形半形一律算。
      const { nameVariant } = await import("../phonetic-search.ts");
      const near = all.filter((x) => x !== raw.trim() && nameVariant(raw, x));
      return [...new Set([...near, ...typo.filter((x) => x !== raw.trim())])].slice(0, 3);
    },
  ],
  [
    "GET",
    /^\/me\/vocab$/,
    async (ctx) => {
      const s = requireMember(ctx);
      if (s.kind !== "central") return [];
      const pool = ctx.url.searchParams.get("pool");
      if (pool !== "education_system" && pool !== "education_center" && pool !== "job_title" && pool !== "upline_platinum" && pool !== "upline_diamond" && pool !== "after_meeting_group" && pool !== "app_referral_friend" && pool !== "app_referral_line_group") return fail(400, "invalid_pool", "不支援這個詞庫");
      const q = ctx.url.searchParams.get("q") ?? "";
      // 聰明關聯詞（杜杜龍 2026-12-13，core/upline-hints.ts）：
      // 上手鑽石＋plat、還沒打字＝只回「那位上手白金會員自己填的上手鑽石」（不是會員就空的）；
      if (pool === "upline_diamond" && ctx.url.searchParams.has("plat") && !q.trim()) return diamondHintsFor(ctx.db, ctx.env, ctx.url.searchParams.get("plat") ?? "");
      // 職稱還沒打字＝最熱門的排前面，再接中央詞庫；
      if (pool === "job_title" && !q.trim()) {
        const [pop, voc] = await Promise.all([popularJobTitles(ctx.db, ctx.env).catch(() => [] as string[]), centralSuggest(s.token, pool, "")]);
        return [...new Set([...pop, ...voc])].slice(0, 50);
      }
      // 會後會小組：還沒打字＝只回和 center 同中心的白金（沒有就空的，杜杜龍 2026-12-13）；打字後同中心的排最前面。
      const center = ctx.url.searchParams.get("center") ?? "";
      if (pool === "after_meeting_group" && !q.trim()) {
        if (!center.trim()) return [];
        return rankBySameCenter(ctx.db, ctx.env, await centralSuggest(s.token, pool, ""), center.slice(0, 60), true).catch(() => [] as string[]);
      }
      // 哪一位朋友介紹：本 App 所有人名（會員、上台者人名簿、上手白金／鑽石／會後會…），杜杜龍 2026-12-14。
      if (pool === "app_referral_friend") return friendHints(ctx.db, ctx.env, s.token, q, centralSuggest);
      let list = await centralSuggest(s.token, pool, q);
      // 上手白金、上手鑽石、會後會小組（杜杜龍 2026-12-15 方案 A，不用 AI）：先列名字裡有打的字的，少於 5 個再補同音字／錯字的寫法（排在後面）。
      if ((pool === "upline_platinum" || pool === "upline_diamond" || pool === "after_meeting_group") && q.trim()) {
        const lit = list.filter((x) => nearNorm(x).includes(nearNorm(q)));
        const typo = lit.length < TYPO_BELOW ? await centralTypoHints(s.token, [pool], q, centralSuggest).catch(() => [] as string[]) : [];
        list = [...new Set([...lit, ...typo])];
        // 特殊關聯詞（設定 › 人名關聯規則，杜杜龍 2026-12-15）：同一組的其他名字，各自到會員中心查字面符合的寫法（例：王儷凱→「王儷凱&…」），查不到就列那個名字本身；排最前面。
        const { aliasHints } = await import("../core/name-aliases.ts");
        const al = (await aliasHints(ctx.db, q).catch(() => [] as string[])).slice(0, 6);
        if (al.length) {
          const hits = await Promise.all(al.map((t) => centralSuggest(s.token, pool, t).then((l) => l.filter((x) => nearNorm(x).includes(nearNorm(t))), () => [] as string[])));
          list = [...new Set([...al.flatMap((t, i) => (hits[i]!.length ? hits[i]! : [t])), ...list])];
        }
      }
      if (pool === "after_meeting_group" && center.trim()) return rankBySameCenter(ctx.db, ctx.env, list, center.slice(0, 60)).catch(() => list);
      return list;
    },
  ],
  [
    "GET",
    /^\/search-settings$/,
    async (ctx) => {
      // 搜尋參數（公開，前端的模糊、字元、排序、語意開關用；杜杜龍 2026-11-25）。
      const { loadSearchSettings } = await import("../search-settings.ts");
      return loadSearchSettings(ctx.db);
    },
  ],
  [
    "GET",
    /^\/search-synonyms$/,
    async (ctx) => {
      // 自訂關聯詞（公開，給搜尋用；杜杜龍 2026-11-25）。
      const { results } = await ctx.db.prepare("SELECT terms FROM search_synonyms ORDER BY id").all<{ terms: string }>();
      return { groups: results.map((r) => JSON.parse(r.terms) as string[]) };
    },
  ],
  [
    "GET",
    /^\/push\/key$/,
    // 手機推播：瀏覽器訂閱用的公鑰；沒設定金鑰時 publicKey 為 null（畫面顯示「尚未開放」）。
    async (ctx) => ({ publicKey: vapidPublicKey(ctx.env) }),
  ],
  [
    "POST",
    /^\/push\/subscribe$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const body = await readJson<{ endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }>(ctx.req);
      const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
      const p256dh = typeof body.keys?.p256dh === "string" ? body.keys.p256dh : "";
      const auth = typeof body.keys?.auth === "string" ? body.keys.auth : "";
      let ok = false;
      try {
        ok = new URL(endpoint).protocol === "https:" && endpoint.length < 1000 && /^[A-Za-z0-9_-]{80,100}$/.test(p256dh) && /^[A-Za-z0-9_-]{16,30}$/.test(auth);
      } catch {
        ok = false;
      }
      if (!ok) return fail(400, "invalid_subscription", "推播訂閱資料不正確，請重新開啟推播");
      await ctx.db
        .prepare("INSERT INTO push_subscriptions (endpoint, member_sub, p256dh, auth, role, roles, center_key, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET member_sub = excluded.member_sub, p256dh = excluded.p256dh, auth = excluded.auth, role = excluded.role, roles = excluded.roles, center_key = excluded.center_key, user_agent = excluded.user_agent, failures = 0")
        .bind(endpoint, s.sub, p256dh, auth, s.role, s.roles.join(","), s.center?.key ?? null, (ctx.req.headers.get("user-agent") ?? "").slice(0, 200))
        .run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/push\/unsubscribe$/,
    async (ctx) => {
      const s = requireMember(ctx);
      const body = await readJson<{ endpoint?: unknown }>(ctx.req);
      if (typeof body.endpoint === "string") await ctx.db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND member_sub = ?").bind(body.endpoint, s.sub).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/push\/test$/,
    async (ctx) => {
      // 「傳一則測試通知給我」：建立一則站內通知，送出後會自動推播到自己所有已開啟的裝置。
      const s = requireMember(ctx);
      await notify(ctx.db, { sub: s.sub }, "system", "推播測試", "看到這則就代表手機推播已經開好了 🎉", "/notices").run();
      // 回報這個帳號有幾支裝置開了推播（共用的推播設定卡會顯示「已送出到 N 支裝置」；0 支就提示重新開啟）。
      const devices = (await ctx.db.prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE member_sub = ?").bind(s.sub).first<{ n: number }>())?.n ?? 0;
      return { devices, ok: devices };
    },
  ],
  // 安麗會員消費者勾／取消「不知道編號」（串接指令 2026-12-15.1）：勾了改用系統自動編號，需要編號的功能照常使用。
  ["PUT", /^\/me\/number-unknown$/, async (ctx) => {
    const s = requireMember(ctx);
    if (s.kind !== "central") return fail(400, "demo", "測試身分不能修改會員資料");
    const r = await centralSetNumberUnknown(s.token, (await readJson<{ value?: unknown }>(ctx.req)).value === true);
    if (!r.ok) return fail(422, "invalid_field", r.message);
    forgetMember(s.sub);
    // 清單的網址編號跟著換（和自己輸入編號同一條路）。
    const num = memberUrlNumber(await memberNumberOf(s.sub, s.token).catch(() => null));
    if (num) await moveOwnerNumber(ctx.db, s.sub, num).catch(() => undefined);
    return { ok: true };
  }],
  // 邀請連結自動綁定介紹人（杜杜龍 2026-12-15，core/invite.ts）。
  // 我的邀請碼：安麗會員填過自己的會員編號才有（TW9475831）；安麗會員還沒填 → needNumber（按邀請時先請他填）；非安麗會員分享一般網址。
  ["GET", /^\/me\/invite-code$/, async (ctx) => {
    const s = requireMember(ctx);
    if (s.kind !== "central") return { code: null, amway: false, business: false, needNumber: false };
    const view = await centralProfileView(s.sub, s.token).catch(() => null);
    const amway = view?.enabled === true;
    // 會員編號新規則（2026-12-15.1）：本人輸入的、或系統自動編號（非安麗會員、勾了不知道編號的消費者）都算有可用的編號。
    const has = !!view?.memberNumber || view?.numberAuto === true;
    // business＝安麗事業經營者（不是消費者）：邀請面板的「讓對方與我綁定」勾選只給他們（杜杜龍 2026-12-17）。
    return { code: has ? await myInviteCode(ctx.env, s.sub) : null, amway, business: amway && view?.newcomer?.on !== true, needNumber: !has };
  }],
  // 打開帶邀請碼的網址（?r= 或 /join/邀請碼）：每次都記一筆點擊（哪個網址、標題、點的人的身份；邀請成果逐連結統計，杜杜龍 2026-12-17）。
  // 不記錄對方的裝置（杜杜龍 2026-12-17 永久撤銷）；自己點自己的不算。
  ["POST", /^\/invite\/visit$/, async (ctx) => {
    const body = await readJson<{ code?: unknown; path?: unknown }>(ctx.req);
    if (!validInviteCode(body.code)) return { ok: false };
    const s = ctx.session;
    const path = cleanClickPath(body.path);
    let identity: ClickIdentity = "guest";
    if (s) {
      const view = s.kind === "central" ? await centralProfileView(s.sub, s.token).catch(() => null) : null;
      identity = view?.enabled === true ? (view.newcomer?.on === true ? "newcomer" : "amway") : "non";
    }
    // 標題：和 LINE 預覽卡同一套（只會拿到公開看得到的名稱）；拿不到就留空白，畫面顯示網址。
    let title = "";
    if (path) {
      const u = new URL(path, ctx.url.origin);
      const card = await lockerShareCard(ctx.env, ctx.db, u.pathname, u.origin).catch(() => null);
      title = (card?.title ?? (await resolveShareMeta(ctx.db, u).catch(() => null))?.title ?? "").replace(/\s*[|｜]\s*寰宇.*$/, "").trim();
    }
    // 不記錄對方的裝置、不發 cookie（杜杜龍 2026-12-17 永久撤銷）。
    return { ok: await recordInviteVisit(ctx.db, ctx.env, body.code.trim(), { path, title, identity, visitor: s?.sub }).catch(() => false) };
  }],
  // 新會員第一次打開基本資料時查「是誰邀請我的」：用對方瀏覽器記住的邀請碼（code）；不靠裝置紀錄（已永久撤銷）。
  // 找到＝記一筆註冊並通知邀請人（只一次），並回傳邀請人的系統、中心、上手白金、上手鑽石（畫面預先填好，會員可以改）。
  ["POST", /^\/me\/invite-start$/, async (ctx) => {
    const s = requireMember(ctx);
    const body = await readJson<{ code?: unknown }>(ctx.req);
    const claim = await ctx.db.prepare("SELECT inviter_sub, done_at FROM invite_claims WHERE member_sub = ?").bind(s.sub).first<{ inviter_sub: string; done_at: string | null }>().catch(() => null);
    if (claim?.done_at) return { referrer: null };
    let inviter = claim?.inviter_sub ?? null;
    let code = "";
    if (!inviter) {
      const r = await referrerFor(ctx.db, ctx.env, s.sub, validInviteCode(body.code) ? body.code.trim() : null);
      if (!r) return { referrer: null };
      inviter = r.sub;
      code = r.code;
      await claimInvite(ctx.db, ctx.env, s.sub, s.name ?? "", inviter).catch(() => false);
    }
    const [name, fields] = await Promise.all([inviteNameOf(ctx.db, ctx.env, inviter), inviterFields(ctx.env, inviter)]);
    return { referrer: name ? { code, name, fields } : null };
  }],
  // 我的「邀請註冊」頁：專屬連結（固定不變）＋點擊次數、註冊人數、名單。
  ["GET", /^\/me\/invites$/, async (ctx) => {
    const s = requireMember(ctx);
    if (s.kind !== "central") return { code: null, amway: false, needNumber: false, url: null, ...(await inviteStats(ctx.db, ctx.env, s.sub)) };
    const view = await centralProfileView(s.sub, s.token).catch(() => null);
    const amway = view?.enabled === true;
    const has = !!view?.memberNumber || view?.numberAuto === true;
    const code = has ? await myInviteCode(ctx.env, s.sub) : null;
    return { code, amway, needNumber: !has, codeHidden: view?.numberAuto === true, url: code ? `${ctx.url.origin}/join/${encodeURIComponent(code)}` : null, ...(await inviteStats(ctx.db, ctx.env, s.sub)) };
  }],
  // 專屬註冊連結的歡迎頁（不用登入）：顯示是誰邀請的。
  ["GET", /^\/invite\/info$/, async (ctx) => {
    const code = (ctx.url.searchParams.get("code") ?? "").trim();
    if (!validInviteCode(code)) return { name: null };
    const sub = await inviterOf(ctx.env, code);
    if (!sub) return { name: null };
    const [name, prof] = await Promise.all([inviteNameOf(ctx.db, ctx.env, sub), ctx.db.prepare("SELECT avatar FROM member_profiles WHERE sub = ?").bind(sub).first<{ avatar: string }>().catch(() => null)]);
    return { name: name || null, avatar: prof?.avatar || null };
  }],
];
