import { cleanBrandIds } from "../core/files.ts";
/** 行動大學 API 路由：Line儲存櫃（杜杜龍 2026-12-11，規則見 docs/rules/line-locker.md）：LINE 收訊與綁定、儲存櫃的瀏覽／上傳／資料夾／瀏覽權限／共同協作者、單一檔案頁、後台空間統計。 */
import { youtubeId } from "../core/series.ts";
import { gjEmbedUrl, gjIdOf, gjWatchUrl } from "../contract/ganjing.ts";
import { gjCues, gjOfUrl, loadGj } from "../core/ganjing.ts";
import type { R2ObjectBody, R2Range } from "../d1.ts";
import { lockerYoutubeId, type FileFacts, LOCKER_TERMS_VERSION, LOCKER_FOLDER_DEPTH_MAX, LOCKER_FOLDER_NAME_MAX, LOCKER_KINDS, LOCKER_DEFAULT_KINDS, LOCKER_LEVEL_DEFAULT, LOCKER_LEVELS, toLevel, type LockerLevel, type LockerRule, type LockerByCode, type LockerItemPage, type LockerKind, type LockerMine, type LockerSearch, type LockerStats, type LockerView } from "../contract.ts";
import { loadCustomReplies, saveReplies } from "../core/line-replies.ts";
import { LINE_REPLY_DEFS, LINE_REPLY_RULES, type LineRepliesView } from "../contract/line-replies.ts";
import type { Handler } from "../api-core.ts";
import { busy, fail, randomToken, ranks, readJson, requireMember, requireSuperAdmin, type Ctx } from "../core/base.ts";
import { cleanSlug } from "../core/album-paths.ts";
import { CHAT_FOLDER_LOCKED, ensureChatFolder, isChatFolder, canSeeRow, levelDeniedText, setFolderLevel, levelsUpTo, reachableFolderIds, folderPath, folderSlugOf, lockerRootPath, lockerSlugOf, ITEM_COLS, LockerError, accessMany, addLockerFile, finishLockerUpload, putLockerUploadPart, startLockerUpload, addLockerLink, lockerEligibility, lockerGateRank, cleanName, ensureLocker, folderCounts, folderDepth, foldersOf, itemViewAccess, lockerAccess, lockerId, lockerInfo, lockerRow, memberFacts, requireLockerEdit, toFolder, toItem, verifyRawUrl, type FolderRow, type ItemRow, type LockerRow } from "../core/locker.ts";
import { loadConfig } from "../ui-config.ts";
import { assistCall, toAssistMember } from "../central-assist.ts";
import { fillLinkPreview } from "../core/link-preview.ts";
import { audioUrl } from "../media.ts";
import { loadMediaTr } from "../core/media-tr.ts";
import { lockerCodeOf, lockerCodePath, ownersByCode } from "../core/locker-code.ts";
import { decideBindRequest, pendingBindRequests } from "../core/chat-bind.ts";
import { isFounder, lockerNewLevel } from "../core/founder.ts";
import { unbindLines } from "../core/line-unbind.ts";
import { ensureShareNos, heldMessageId, itemIdByShareKey, normalizeShareKey } from "../core/locker-share-no.ts";
import { saveLockerScope, searchLockers } from "../core/locker-search.ts";
import { clearQuotaMemo, quotaFor } from "../core/locker-quota.ts";
import { trAudioStats } from "../core/tr-audio-stats.ts";
import { DOC_TEXT_RE, docTextOf } from "../core/doc-text.ts";
import { providersNow, editTranscriptPart, editTranscriptSummary, canFetchYoutubeAudio, fetchProgressOf, queueFetchProgress, runFetchJob, claimTranscript, isMediaItem, kickTranscriptJob, lockerCaptions, processTranscripts, setTranscript, testYoutubeAudio, transcribeQuota, transcriptOf, ytAudioCallsMonth, ytAudioUser, setYtAudioUser, ytAudioUsedToday } from "../core/locker-transcribe.ts";
import { analyzeEdit, recordEdit, watchEdits } from "../core/tr-edits.ts";
import { pauseState } from "../core/guard.ts";
import type { TranscribeOverride, YtAudioStatus } from "../contract/transcribe.ts";
import { requireCenterArt } from "../core/media.ts";
import { forceMenu, linkBoundMenu, MENU_BOUND_DEF, MENU_DEF, MENU_IMAGES, MENU_VERSION, menuState, unlinkBoundMenu, type MenuState } from "../line-menu.ts";
import type { LineMenuStatus } from "../contract/locker.ts";
import { cleanLockerRule, type LineWaitView } from "../contract/locker.ts";
import { assertCentralCenters } from "../core/course-fields.ts";
import { publishEdm, publishSchedule } from "../core/center-publish.ts";
import { scheduleYm } from "../core/course-admin.ts";
import { FM_OWNER } from "../contract/files.ts";
import { bumpDownload, bumpViewDay, isExpired } from "../core/file-stats.ts";
import { blobRow, freshThumbKey, releaseBlob, setBlobThumb } from "../core/file-blobs.ts";
import { isFileManager } from "../core/files-access.ts";
import { fileDetail, requireFileManager, trashFiles, updateFileItem } from "../core/files.ts";
import { readFileFacts } from "../core/file-facts.ts";
import { linkStartStmts, manualTypeStmts, typeByOf } from "../core/item-type.ts";
import { lockerDefault, lockerRowOf, saveLockerDefault } from "../core/locker.ts";
import { bindLink, handleLineEvents, lineAddFriendUrl, lineConfigured, lineNotFriend, processLineInbox, verifyLineSignature } from "../line.ts";
import { editOriginCaption, originCaption, runGrab, startGrab } from "../core/locker-grab.ts";

/** 視頻號連結：叫背景下載成影片（杜杜龍 2026-12-22）。預覽版沒有自己的背景工作（佇列跑的是正式版），所以在這一次請求裡直接做完再回覆。 */
async function grabSph(ctx: Ctx, id: string | null, retry = false): Promise<boolean> {
  const on = await startGrab(ctx.env, ctx.db, id, { retry });
  if (on && ctx.env.PREVIEW === "1") await runGrab(ctx.env, ctx.db, id!);
  return on;
}

/** 選單狀態給設定頁看：ok＝已經是目前版本；pending＝等排程（每 10 分鐘）設定。 */
const menuStatus = (st: MenuState): LineMenuStatus => ({
  ok: st.version === MENU_VERSION && !!st.id && !!st.boundId && !st.force,
  pending: !!st.force || st.version !== MENU_VERSION,
  at: st.at ?? null,
  error: st.error || null,
  buttons: MENU_DEF.areas.map((a) => a.action.label),
  imageUrl: MENU_IMAGES.default,
  boundButtons: MENU_BOUND_DEF.areas.map((a) => a.action.label),
  boundImageUrl: MENU_IMAGES.bound,
});
/** 可以設定／修改逐字稿與摘要的人：上傳者本人、儲存櫃主人；檔案總管的檔案＝檔案總管的管理員。 */
const canTr = async (ctx: Ctx, sub: string, it: ItemRow): Promise<boolean> => (it.owner_sub === FM_OWNER ? isFileManager(ctx) : sub === (it.created_by || it.owner_sub) || sub === it.owner_sub);
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
/** 公開程度（杜杜龍 2026-12-12）：0 不公開、1 公開給所有會員（要登入）、2 完全公開（訪客也能看）；舊版畫面送 true／false。 */
const itemRow = (ctx: Ctx, id: string) => ctx.db.prepare(`SELECT ${ITEM_COLS} FROM locker_items WHERE id = ?`).bind(id).first<ItemRow>();
/** 存檔失敗（空間滿、檔案太大、網址不對）轉成看得懂的錯誤。 */
async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof LockerError) fail(e.code === "bad_url" ? 400 : e.code === "duplicate" ? 409 : 413, e.code, e.message);
    throw e;
  }
}
const by = (ctx: Ctx) => {
  const s = requireMember(ctx);
  return { sub: s.sub, name: s.name };
};
/** 資料夾要屬於這個儲存櫃（''＝最上層）。 */
async function checkFolder(ctx: Ctx, owner: string, folderId: string): Promise<string> {
  if (!folderId) return "";
  const f = await ctx.db.prepare("SELECT id FROM locker_folders WHERE id = ? AND owner_sub = ?").bind(folderId, owner).first();
  return f ? folderId : fail(404, "not_found", "找不到這個資料夾");
}

async function mine(ctx: Ctx): Promise<LockerMine> {
  const s = requireMember(ctx);
  // 互不相依的查詢全部同時送出（杜杜龍 2026-12-12 健康檢查：原本一個接一個，台灣實測中位數 0.66 秒）。
  const linesP = ctx.db.prepare("SELECT line_user_id, line_name, bound_at, target_owner FROM line_binds WHERE member_sub = ? ORDER BY bound_at").bind(s.sub).all<{ line_user_id: string; line_name: string; bound_at: string; target_owner: string }>();
  // 已綁定但還不是官方帳號好友（杜杜龍 2026-12-22）：畫面最上面放紅框提醒＋加好友。檢視身份不查。
  const notFriendP = s.viewAs ? Promise.resolve(false) : linesP.then((r) => lineNotFriend(ctx.env, ctx.db, r.results.map((l) => l.line_user_id))).catch(() => false);
  const codeP = lockerCodePath(ctx.env, s.sub).catch(() => null);
  const rowP = lockerRow(ctx.db, s.sub);
  const termsP = ctx.db.prepare("SELECT locker_terms AS v FROM member_prefs WHERE member_sub = ?").bind(s.sub).first<{ v: number }>().catch(() => null);
  const reqP = pendingBindRequests(ctx.db, s.sub).catch(() => []);
  const friendP = ctx.db.prepare("SELECT 1 AS x FROM line_friends WHERE member_sub = ? LIMIT 1").bind(s.sub).first().catch(() => null);
  for (const pr of [linesP, rowP]) pr.catch(() => undefined); // 前面的步驟提早失敗時，不留下沒人接的錯誤
  // 資格分三種（杜杜龍 2026-12-18）：會員中心這次沒回應＝還不知道（eligibleUnsure），不可以當成「不符合」——畫面會顯示讀取中並自動再問。
  const [elig, cfg, rankMap] = await Promise.all([lockerEligibility(ctx.env, ctx.db, s.sub, s).catch(() => "unknown" as const), loadConfig(ctx.db), ranks(ctx.db)]);
  const eligible = elig === "yes";
  // 符合資格的人打開這一格就自動建立儲存櫃（資料夾名稱＝真實姓名），並跟著會員中心更新姓名與中心。
  let row = await rowP;
  if (eligible && !s.viewAs) {
    const facts = await memberFacts(ctx.env, s.sub, s.name);
    // 第一次建立卻問不到名字與中心：先不建（網址名稱會跟著名字，建錯了改不回來），App 會自動再問一次。
    if (!row && facts.unsure) return busy();
    row = await ensureLocker(ctx.db, s.sub, facts);
  }
  const [lines, locker, codePath, bindRequests] = await Promise.all([linesP, row ? lockerAccess(ctx, row).then((acc) => lockerInfo(ctx, row!, acc)) : null, codeP, reqP]);
  return {
    configured: lineConfigured(ctx.env),
    eligible,
    ...(elig === "unknown" ? { eligibleUnsure: true } : {}),
    minRankName: rankMap.get(lockerGateRank(cfg.app, rankMap))?.name ?? "",
    termsOk: ((await termsP)?.v ?? 0) >= LOCKER_TERMS_VERSION,
    lines: lines.results.map((l) => ({ lineName: l.line_name, boundAt: l.bound_at })),
    locker,
    addFriendUrl: lineAddFriendUrl(ctx.env),
    codeOk: !row || !!row.code_ok || !ctx.env.CENTRAL_SERVICE_SECRET, // 沒接會員中心的測試環境不問
    codePath,
    bindRequests,
    ...((await friendP) ? { lineFriend: true } : {}),
    ...((await notFriendP) ? { lineNotFriend: true } : {}),
    ...(lines.results.length && (await isFounder(ctx.db, s.sub)) ? { bindLocked: true } : {}),
  };
}

const edgeCacheOf = (): Cache | null => {
  try {
    return (caches as unknown as { default: Cache }).default;
  } catch {
    return null;
  }
};

/** 「自訂」權限要存的條件（杜杜龍 2026-12-17）：不是自訂＝不存；中心名稱必須在中央清單裡（資料正本規則）。 */
async function ruleFor(ctx: Ctx, level: unknown, raw: unknown): Promise<string | null> {
  if (toLevel(level) !== "custom") return null;
  const rule = cleanLockerRule(raw);
  if (rule.centers?.length) await assertCentralCenters(ctx, rule.centers);
  return JSON.stringify(rule);
}
/**
 * App 新增的檔案／連結用哪個權限：創辦人固定；畫面有選＝照選的；沒選＝會員在儲存櫃設定的「手動上傳」預設（杜杜龍 2026-12-22），再沒有＝公開。
 */
async function newItemLevel(ctx: Ctx, owner: string, asked: unknown, rawRule: unknown): Promise<{ level: LockerLevel; rule: string | null }> {
  const def = LOCKER_LEVELS.includes(asked as LockerLevel) ? null : await lockerDefault(ctx.db, owner, "upload");
  const level = await lockerNewLevel(ctx.db, owner, def ? def.level : asked);
  return { level, rule: await ruleFor(ctx, level, def ? def.rule : rawRule) };
}
/** 剛新增的檔案／連結補上自訂條件。 */
async function saveNewRule(ctx: Ctx, id: string | null | undefined, rule: string | null): Promise<void> {
  if (id && rule) await ctx.db.prepare("UPDATE locker_items SET level_rule = ? WHERE id = ? AND level = 'custom'").bind(rule, id).run();
}

/** 個人頻道檔案貼的標籤（品牌與分類）。 */
async function channelTags(db: Ctx["db"], id: string): Promise<{ id: string; name: string }[]> {
  const { results } = await db.prepare("SELECT b.brand_id AS id, COALESCE(l.name, fc.name, b.brand_id) AS name FROM file_brands b LEFT JOIN brand_logos l ON l.id = b.brand_id LEFT JOIN file_cats fc ON fc.id = b.brand_id WHERE b.item_id = ? AND b.brand_id != ''").bind(id).all<{ id: string; name: string }>();
  return results;
}

export const lockerRoutes: [string, RegExp, Handler][] = [
  [
    "POST",
    /^\/locker\/terms$/,
    // 會員看過使用規則，按了「我已了解」（記版本；規則改版後會再顯示一次）。
    async (ctx) => {
      const s = requireMember(ctx);
      await ctx.db.prepare("INSERT INTO member_prefs (member_sub, locker_terms) VALUES (?1, ?2) ON CONFLICT(member_sub) DO UPDATE SET locker_terms = ?2").bind(s.sub, LOCKER_TERMS_VERSION).run();
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/admin\/locker\/quota$/,
    // 特殊指定會員的容量（超級管理員）：gb＝數字（0＝不限）；gb＝null＝取消特殊指定，回到依獎銜分級。
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ sub?: unknown; gb?: unknown; note?: unknown }>(ctx.req);
      const sub = str(b.sub, 80);
      if (!sub) fail(400, "invalid_request", "請指定會員");
      if (b.gb === null) await ctx.db.prepare("DELETE FROM locker_quota_overrides WHERE member_sub = ?").bind(sub).run();
      else {
        const gb = typeof b.gb === "number" && Number.isFinite(b.gb) && b.gb >= 0 && b.gb <= 1048576 ? Math.round(b.gb * 1024) / 1024 : fail(400, "invalid_request", "容量要是 0 以上的數字（0＝不限）");
        await ctx.db.prepare("INSERT INTO locker_quota_overrides (member_sub, gb, note, set_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(member_sub) DO UPDATE SET gb = ?2, note = ?3, set_by = ?4, updated_at = ?5").bind(sub, gb, str(b.note, 100), s.sub, new Date().toISOString()).run();
      }
      clearQuotaMemo();
      return { ok: true, ...(await quotaFor(ctx.env, ctx.db, sub)) };
    },
  ],
  [
    "GET",
    /^\/locker\/search$/,
    // 搜尋儲存櫃（檔名、網址、文字內容、日期）：scope 沒給＝用會員記住的範圍；q 空白＝只回目前的範圍。
    async (ctx): Promise<LockerSearch> => {
      const scope = str(ctx.url.searchParams.get("scope"), 10);
      return searchLockers(ctx, { q: str(ctx.url.searchParams.get("q"), 80), owner: str(ctx.url.searchParams.get("owner"), 80), scope: scope === "own" || scope === "all" ? scope : "", linkToken: str(ctx.url.searchParams.get("k"), 60) });
    },
  ],
  [
    "PUT",
    /^\/locker\/search-scope$/,
    // 會員記住自己的搜尋範圍（所有裝置同步）。
    async (ctx) => {
      const s = requireMember(ctx);
      const scope = str((await readJson<{ scope?: unknown }>(ctx.req)).scope, 10);
      if (scope !== "own" && scope !== "all") fail(400, "bad_scope", "搜尋範圍不正確");
      await saveLockerScope(ctx, s.sub, scope as "own" | "all");
      return { ok: true, scope };
    },
  ],
  // ---------- LINE 收訊 ----------
  [
    "POST",
    /^\/line\/webhook$/,
    async (ctx) => {
      // LINE 官方帳號把收到的訊息送來這裡：驗證簽章 → 記進收件匣、回覆（免費的回覆訊息）→ 立刻回 200；下載存檔在背景做。
      const secret = ctx.env.LINE_CHANNEL_SECRET;
      if (!secret) return fail(503, "not_configured", "尚未設定 LINE 金鑰");
      const raw = await ctx.req.text();
      if (!(await verifyLineSignature(secret, raw, ctx.req.headers.get("x-line-signature")))) return fail(401, "bad_signature", "簽章不正確");
      let body: { events?: unknown };
      try {
        body = JSON.parse(raw);
      } catch {
        return fail(400, "invalid_request", "內容格式不正確");
      }
      const events = Array.isArray(body.events) ? (body.events as Parameters<typeof handleLineEvents>[3]) : [];
      // 一定要「立刻」回 200，所有處理都放到背景（杜杜龍 2026-12-12 回報傳音檔已讀不回）：
      // 原本先查會員資料再回 200，超過一秒多 LINE 就斷線，整個處理被取消，結果沒存也沒回覆。
      const all = handleLineEvents(ctx.env, ctx.db, ctx.url.origin, events.slice(0, 100)).then((jobs) => Promise.all(jobs));
      if (ctx.defer) ctx.defer(all.catch((e) => console.error("line webhook", e instanceof Error ? e.message : "error")));
      else await all;
      return { ok: true };
    },
  ],
  // ---------- 綁定 LINE 帳號 ----------
  [
    "GET",
    /^\/line\/bind$/,
    async (ctx) => {
      // 綁定頁先看這個代碼是哪個 LINE 帳號（顯示名稱給使用者確認）。代碼不存在＝連結過期或已經綁好了。
      const code = str(ctx.url.searchParams.get("c"), 40);
      const row = code ? await ctx.db.prepare("SELECT line_user_id, line_name FROM line_bind_codes WHERE code = ?").bind(code).first<{ line_user_id: string; line_name: string }>() : null;
      if (!row) return { ok: false, lineName: "", boundToMe: false };
      const bind = await ctx.db.prepare("SELECT b.member_sub, p.name FROM line_binds b LEFT JOIN member_profiles p ON p.sub = b.member_sub WHERE b.line_user_id = ?").bind(row.line_user_id).first<{ member_sub: string; name: string | null }>();
      const other = !!bind && !!ctx.session && bind.member_sub !== ctx.session.sub;
      // boundOther＝這個 LINE 目前綁在別的會員身上（要先問過才改綁，杜杜龍 2026-12-15）；locked＝那位是創辦人，不能改綁。
      return { ok: true, lineName: row.line_name, boundToMe: !!bind && bind.member_sub === ctx.session?.sub, boundOther: other ? bind!.name || "另一位會員" : null, locked: other ? await isFounder(ctx.db, bind!.member_sub) : false };
    },
  ],
  [
    "POST",
    /^\/line\/bind$/,
    async (ctx) => {
      // 登入的會員點了綁定連結：把這個 LINE 帳號綁到自己身上（之前綁別人就換成自己）。之前先保留的訊息馬上開始存。
      const s = requireMember(ctx);
      const body = await readJson<{ code?: unknown; confirm?: unknown }>(ctx.req);
      const code = str(body.code, 40);
      const row = code ? await ctx.db.prepare("SELECT line_user_id, line_name FROM line_bind_codes WHERE code = ?").bind(code).first<{ line_user_id: string; line_name: string }>() : null;
      if (!row) fail(404, "not_found", "這個綁定連結已經失效，請回到 LINE 再傳一次訊息取得新的連結");
      // 這個 LINE 已經綁在別的會員身上（杜杜龍 2026-12-15：王老師的 LINE 被另一個帳號無聲蓋掉）：創辦人的綁定任何人都不能改；其他人要明確按「確定改綁」才換。
      const cur = await ctx.db.prepare("SELECT member_sub FROM line_binds WHERE line_user_id = ?").bind(row!.line_user_id).first<{ member_sub: string }>();
      if (cur && cur.member_sub !== s.sub) {
        if (await isFounder(ctx.db, cur.member_sub)) fail(403, "bind_locked", "這個 LINE 帳號已經綁定寰宇創辦人，不能改綁到其他會員。");
        if (body.confirm !== true) fail(409, "bound_other", "這個 LINE 帳號目前綁在另一位會員身上，要先確認才能改綁。");
      }
      await ctx.db
        .prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES (?1, ?2, ?3) ON CONFLICT(line_user_id) DO UPDATE SET member_sub = ?2, line_name = ?3, target_owner = '', bound_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')")
        .bind(row!.line_user_id, s.sub, row!.line_name)
        .run();
      // 自己按連結重新綁定：之前「解除過」的紀錄清掉（杜杜龍 2026-12-20）
      await ctx.db.prepare("DELETE FROM line_unbound WHERE line_user_id = ?").bind(row!.line_user_id).run();
      const out = await mine(ctx);
      // 綁定成功：LINE 下方選單第一格換成「容量統計」（杜杜龍 2026-12-16）。
      const job = Promise.all([processLineInbox(ctx.env, ctx.db, { userId: row!.line_user_id, budgetSec: 25 }), linkBoundMenu(ctx.env, ctx.db, row!.line_user_id)]).catch(() => undefined);
      if (ctx.defer) ctx.defer(job);
      else await job;
      return out;
    },
  ],
  [
    "POST",
    /^\/line\/auto-bind$/,
    async (ctx) => {
      // 用 LINE 登入（或在帳號設定連結了 LINE）的會員：自動把他的 LINE 綁到雲頻道，不用再傳會員編號（杜杜龍 2026-12-20；串接指令 2026-12-20.1，三、30）。
      // LINE userId 一律向會員中心讀（GET /v1/me/identities 的 subject，和寰宇官方帳號收到的 userId 相同），不相信畫面送來的值。
      // 不動任何既有綁定：這個 LINE 已經綁在別人身上（包括寰宇創辦人）就不換；寰宇創辦人自己也不自動綁（他的 LINE 綁定永久不可改，杜杜龍 2026-12-16）。
      const s = requireMember(ctx);
      if (s.kind !== "central" || s.viewAs || (await isFounder(ctx.db, s.sub))) return { bound: false };
      const { callCentral } = await import("../central-base.ts");
      const res = await callCentral(s.token, "/v1/me/identities");
      const data = res?.ok ? ((await res.json().catch(() => null)) as { identities?: { provider?: unknown; subject?: unknown }[] } | null) : null;
      const lineId = data?.identities?.find((x) => x.provider === "line" && typeof x.subject === "string" && /^U[0-9a-f]{32}$/.test(x.subject))?.subject as string | undefined;
      if (!lineId) return { bound: false };
      // 會員自己或管理員解除過：不再自動綁回去（要綁請按綁定連結，杜杜龍 2026-12-20）
      if (await ctx.db.prepare("SELECT 1 AS x FROM line_unbound WHERE member_sub = ? AND line_user_id = ?").bind(s.sub, lineId).first()) return { bound: false, unbound: true };
      const cur = await ctx.db.prepare("SELECT member_sub FROM line_binds WHERE line_user_id = ?").bind(lineId).first<{ member_sub: string }>();
      if (cur) return { bound: cur.member_sub === s.sub };
      await ctx.db.prepare("INSERT OR IGNORE INTO line_binds (line_user_id, member_sub, line_name) VALUES (?1, ?2, '')").bind(lineId, s.sub).run();
      const job = Promise.all([processLineInbox(ctx.env, ctx.db, { userId: lineId, budgetSec: 25 }), linkBoundMenu(ctx.env, ctx.db, lineId)]).catch(() => undefined);
      if (ctx.defer) ctx.defer(job);
      return { bound: true, fresh: true };
    },
  ],
  // 綁定申請（杜杜龍 2026-12-12，取代 6 位數綁定碼）：會員在 LINE 傳自己的會員編號，這裡按「是我」才綁定、「不是我」就刪掉。
  [
    "POST",
    /^\/locker\/bind-requests\/([\w-]+)$/,
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const accept = (await readJson<{ accept?: unknown }>(ctx.req)).accept === true;
      const hit = await decideBindRequest(ctx.db, s.sub, id!, accept);
      if (accept && !hit) fail(404, "not_found", "這個綁定申請已經過期（30 分鐘），請在 LINE 再傳一次會員編號");
      if (hit) {
        const job = Promise.all([processLineInbox(ctx.env, ctx.db, { userId: hit.chatUserId, budgetSec: 25 }), linkBoundMenu(ctx.env, ctx.db, hit.chatUserId)]).catch(() => undefined);
        if (ctx.defer) ctx.defer(job);
        else await job;
      }
      return mine(ctx);
    },
  ],
  [
    "DELETE",
    /^\/line\/bind$/,
    async (ctx) => {
      // 解除自己所有的 LINE 綁定（已經存進儲存櫃的檔案不受影響；創辦人永久不可改；core/line-unbind.ts）。
      const s = requireMember(ctx);
      const { job } = await unbindLines(ctx.env, ctx.db, s.sub, s.sub);
      // 下方選單換回預設（第一格「綁定」，杜杜龍 2026-12-16）。
      if (ctx.defer) ctx.defer(job);
      else await job;
      return mine(ctx);
    },
  ],
  // ---------- 我的儲存櫃 ----------
  ["GET", /^\/locker\/mine$/, async (ctx) => mine(ctx)],
  [
    "POST",
    /^\/locker\/code-ok$/,
    async (ctx) => {
      // 第一次使用：會員確認（或剛填好）自己的會員編號，之後不再詢問。只記「確認過了」，不存編號。
      const s = requireMember(ctx);
      await ctx.db.prepare("UPDATE lockers SET code_ok = 1 WHERE owner_sub = ?").bind(s.sub).run();
      return mine(ctx);
    },
  ],
  [
    "GET",
    /^\/locker\/by-code$/,
    async (ctx): Promise<LockerByCode> => {
      // 會員編號網址 /TW9475831/LINE/資料夾…：找出是誰的儲存櫃、停在哪個資料夾。夫妻共用編號又沒寫 -1／-2：回兩位讓畫面選。
      const hit = await ownersByCode(ctx.env, str(ctx.url.searchParams.get("code"), 30));
      const nameOf = async (sub: string) => (await lockerRow(ctx.db, sub))?.owner_name ?? "";
      if (!hit.sub) {
        const choose = (await Promise.all(hit.subs.map(async (sub, i) => ({ code: `${hit.code}-${i + 1}`, name: await nameOf(sub) })))).filter((x) => x.name);
        return { owner: null, folderId: "", choose };
      }
      if (!(await lockerRow(ctx.db, hit.sub))) return { owner: null, folderId: "", choose: [] };
      const folders = await foldersOf(ctx.db, hit.sub);
      let cur = "";
      for (const seg of (ctx.url.searchParams.get("path") ?? "").split("/").map((x) => x.normalize("NFKC").trim()).filter(Boolean).slice(0, 12)) {
        const f = folders.find((x) => x.parent_id === cur && folderSlugOf(x).toLowerCase() === seg.toLowerCase());
        if (!f) break;
        cur = f.id;
      }
      return { owner: hit.sub, folderId: cur, choose: [] };
    },
  ],
  [
    "GET",
    /^\/locker\/by-no$/,
    async (ctx): Promise<{ id: string; wait?: string }> => {
      // 檔案的會員編號網址 /TW9475831/2026-k7m4x（杜杜龍 2026-12-12；舊的流水號 2026a001 也認）→ 檔案編號，
      // 畫面再照 /f/編號 的方式開（能不能看由 /locker/item 判斷）。
      const no = str(ctx.url.searchParams.get("no"), 20);
      if (!normalizeShareKey(no)) fail(404, "not_found", "找不到這個檔案");
      const hit = await ownersByCode(ctx.env, str(ctx.url.searchParams.get("code"), 30));
      for (const sub of hit.sub ? [hit.sub] : hit.subs) {
        const id = await itemIdByShareKey(ctx.db, sub, no);
        if (id) return { id };
        const wait = await heldMessageId(ctx.db, sub, no); // LINE 大檔案還在存：畫面顯示「正在存」，存好自動打開
        if (wait) return { id: "", wait };
      }
      return fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
    },
  ],
  [
    "GET",
    /^\/locker\/view$/,
    async (ctx): Promise<LockerView> => {
      // 看一個儲存櫃（或裡面的某個資料夾）：先確認這個人可以看，再列出這一層的資料夾與檔案（新的在前）。
      const owner = str(ctx.url.searchParams.get("owner"), 80);
      const row = (await lockerRow(ctx.db, owner)) ?? fail(404, "not_found", "找不到這個儲存櫃");
      const access = await lockerAccess(ctx, row, str(ctx.url.searchParams.get("k"), 60));
      if (!access.view) fail(403, "forbidden", access.reason || "沒有權限看這個儲存櫃");
      // 確認可以看之後，其餘查詢互不相依，全部同時送出（杜杜龍 2026-12-12 健康檢查：原本一個接一個，台灣實測中位數 0.5 秒）。
      const folderId = str(ctx.url.searchParams.get("folder"), 40);
      await ensureShareNos(ctx.db, owner).catch(() => undefined); // 還沒有會員編號網址編號（2026a001）的檔案先配號
      const pathsP = Promise.all([lockerRootPath(ctx.db), lockerCodePath(ctx.env, owner).catch(() => null)]);
      // 杜杜龍 2026-12-16 五種權限：只讀看的人看得到的檔案（權限在他的順位以內）；整櫃一次讀出來，下面再分這一層與更下面各層。
      const itemsP = ctx.db.prepare(`SELECT ${ITEM_COLS} FROM locker_items WHERE owner_sub = ? AND (level IN (${levelsUpTo(access.tier)}) OR level = 'custom') ORDER BY created_at DESC, id LIMIT 4000`).bind(owner).all<ItemRow>().then((r) => ({ ...r, results: r.results.filter((x) => canSeeRow(access, x)) })); // 「自訂」逐筆看條件（杜杜龍 2026-12-17）
      const infoP = lockerInfo(ctx, row, access);
      for (const pr of [pathsP, itemsP, infoP]) pr.catch(() => undefined); // 下面「找不到這個資料夾」提早結束時，不留下沒人接的錯誤
      const folders = await foldersOf(ctx.db, owner);
      const counts = await folderCounts(ctx.db, owner, folders, access);
      const vis = new Set(folders.filter((f) => canSeeRow(access, f)).map((f) => f.id));
      const cur = folderId ? (folders.find((f) => f.id === folderId) ?? fail(404, "not_found", "找不到這個資料夾")) : null;
      if (cur && !vis.has(cur.id)) fail(403, "forbidden", levelDeniedText(cur.level, !!ctx.session));
      // 看得到的資料夾，上一層看不到時就放到最上層；看得到的檔案，所在資料夾看不到時也放到最上層。
      const effParent = (f: FolderRow): string => (vis.has(f.parent_id) ? f.parent_id : "");
      const effFolder = (id: string): string => (vis.has(id) ? id : "");
      const shown = folders.filter((f) => vis.has(f.id));
      // 網址路徑（/album/Line儲存櫃/會員/資料夾…）：每一層都帶，畫面用來顯示美化網址與分享。
      // 預設網址＝會員編號網址 /TW9475831/LINE（杜杜龍 2026-12-12）；會員中心查不到編號才用舊的 /finder/Line儲存櫃/姓名。
      const [rootPath, codePath] = await pathsP;
      const lockerPath = codePath ?? (rootPath === null ? null : `${rootPath}/${lockerSlugOf(row)}`);
      const pathOf = (id: string) => folderPath(lockerPath, folders, id);
      const crumbs: { id: string; name: string; path?: string | null }[] = [];
      for (let f = cur, i = 0; f && i < 20; f = shown.find((x) => x.id === effParent(f!)) ?? null, i++) crumbs.unshift({ id: f.id, name: f.name, path: pathOf(f.id) });
      const all = (await itemsP).results;
      const results = all.filter((r) => effFolder(r.folder_id) === folderId);
      // 這一層底下所有的子資料夾（不論幾層；杜杜龍 2026-12-12：照片、影片等分類標籤要列出所有子資料夾裡的）。
      const below = new Set<string>();
      for (let grew = true, i = 0; grew && i < 30; i++) {
        grew = false;
        for (const f of shown) if (!below.has(f.id) && (effParent(f) === folderId || below.has(effParent(f)))) (below.add(f.id), (grew = true));
      }
      const nameOfFolder = new Map(folders.map((f) => [f.id, f.name]));
      // 每個檔案的分享網址 /TW9475831/2026-k7m4x（杜杜龍 2026-12-12）。
      const code = codePath ? codePath.replace(/\/LINE$/i, "") : null;
      const withUrl = <T extends { shareNo?: string; folderId: string },>(it: T): T => ({ ...it, folderId: effFolder(it.folderId), ...(code && it.shareNo ? { shareUrl: `/${code}/${it.shareNo}` } : {}) });
      const deepRows = all.filter((r) => below.has(effFolder(r.folder_id)));
      // 可以編輯的人：每個檔案的分享網址帶分享碼 ?t=…（杜杜龍 2026-12-16），拿到連結的人（訪客也可以）只看得到那一個檔案。
      const toks = new Map<string, string>();
      const withTok = <T extends { id: string; shareUrl?: string },>(it: T): T => { const t = toks.get(it.id); return t ? { ...it, shareUrl: `${it.shareUrl ?? `/f/${it.id}`}?t=${t}` } : it; };
      return {
        deepItems: (await Promise.all(deepRows.map((r) => toItem(ctx.env, r)))).map(withUrl).map(withTok).map((it) => ({ ...it, folderName: nameOfFolder.get(it.folderId) ?? "" })),
        locker: await infoP,
        folder: cur ? { ...toFolder(cur, counts), path: pathOf(cur.id), parentId: effParent(cur) } : null,
        crumbs,
        folders: shown.filter((f) => effParent(f) === folderId).map((f) => ({ ...toFolder(f, counts), path: pathOf(f.id) })),
        items: (await Promise.all(results.map((r) => toItem(ctx.env, r)))).map(withUrl).map(withTok),
        lockerPath,
        byCode: !!codePath,
        lockerSlug: lockerSlugOf(row),
        rootPath,
      };
    },
  ],
  [
    "PUT",
    /^\/locker\/settings$/,
    async (ctx) => {
      // 舊的整櫃瀏覽權限已撤銷（杜杜龍 2026-12-16）：改成每個檔案、每個資料夾自己的「誰看得到」。
      return fail(410, "removed", "整個儲存櫃的瀏覽權限已改成每個檔案自己設定「誰看得到」");
    },
  ],
  [
    "PUT",
    /^\/locker\/defaults$/,
    // 新檔案預設誰看得到（儲存櫃設定，杜杜龍 2026-12-22）：level＝null 取消設定（LINE 回到公開、手動上傳回到每次都問）。只影響之後的新檔案。
    async (ctx) => {
      const b = await readJson<{ owner?: unknown; kind?: unknown; level?: unknown; rule?: unknown }>(ctx.req);
      const { row } = await requireLockerEdit(ctx, str(b.owner, 80));
      const kind = LOCKER_DEFAULT_KINDS.find((k) => k === b.kind) ?? fail(400, "invalid_request", "請指定要設定哪一種檔案");
      if (await isFounder(ctx.db, row.owner_sub)) fail(403, "founder_locked", "寰宇創辦人的儲存櫃固定「寰宇白金以上」，不能改");
      if (b.level === null) return (await saveLockerDefault(ctx.db, row.owner_sub, kind, null), { ok: true });
      // 「寰宇白金以上」是創辦人專屬，一般會員不提供。
      if (!LOCKER_LEVELS.includes(b.level as LockerLevel) || b.level === "platinum") fail(400, "invalid_request", "請選擇誰看得到");
      const level = b.level as LockerLevel;
      const rule = await ruleFor(ctx, level, b.rule);
      await saveLockerDefault(ctx.db, row.owner_sub, kind, rule ? { level, rule: JSON.parse(rule) as LockerRule } : { level });
      return { ok: true };
    },
  ],
  // ---------- 共同協作者：杜杜龍 2026-12-16 永久移除（舊的邀請連結打開只顯示說明） ----------
  [
    "GET",
    /^\/locker\/join$/,
    async () => ({ ok: false, ownerSub: "", ownerName: "", joined: false, removed: true }),
  ],
  // ---------- 資料夾 ----------
  [
    "GET",
    /^\/locker\/folders$/,
    async (ctx) => {
      // 這個儲存櫃的全部資料夾（搬檔案時選目的地用）。
      const owner = str(ctx.url.searchParams.get("owner"), 80);
      const row = (await lockerRow(ctx.db, owner)) ?? fail(404, "not_found", "找不到這個儲存櫃");
      const access = await lockerAccess(ctx, row, str(ctx.url.searchParams.get("k"), 60));
      if (!access.view) fail(403, "forbidden", access.reason || "沒有權限看這個儲存櫃");
      const all = await foldersOf(ctx.db, owner);
      const ok = reachableFolderIds(all, access);
      const folders = all.filter((f) => ok.has(f.id));
      const counts = await folderCounts(ctx.db, owner, all, access);
      return { folders: folders.map((f) => toFolder(f, counts)) };
    },
  ],
  [
    "POST",
    /^\/locker\/chat-folder$/,
    // 聊天要傳檔案：拿到（沒有就建立）自己 Line雲端頻道裡的「聊天檔案」資料夾（固定私密）。
    async (ctx) => {
      const s = ctx.session ?? fail(401, "unauthenticated", "請先登入");
      const { row } = await requireLockerEdit(ctx, s.sub);
      return { id: await ensureChatFolder(ctx.db, row.owner_sub) };
    },
  ],
  [
    "POST",
    /^\/locker\/folders$/,
    async (ctx) => {
      const b = await readJson<{ owner?: unknown; parentId?: unknown; name?: unknown }>(ctx.req);
      const { row, s } = await requireLockerEdit(ctx, str(b.owner, 80));
      const name = cleanName(str(b.name, 60)).slice(0, LOCKER_FOLDER_NAME_MAX);
      if (!name) fail(400, "invalid_request", "請輸入資料夾名稱");
      const parent = await checkFolder(ctx, row.owner_sub, str(b.parentId, 40));
      const folders = await foldersOf(ctx.db, row.owner_sub);
      if (parent && folderDepth(folders, parent) >= LOCKER_FOLDER_DEPTH_MAX) fail(400, "too_deep", `資料夾最多 ${LOCKER_FOLDER_DEPTH_MAX} 層`);
      if (folders.some((f) => f.parent_id === parent && f.name === name)) fail(409, "duplicate", "這裡已經有同名的資料夾");
      const id = lockerId(10);
      // 新資料夾預設和新檔案一樣「公開」（杜杜龍 2026-12-21）；資料夾等級不影響創辦人的檔案（他的檔案固定寰宇白金以上）。
      await ctx.db.prepare("INSERT INTO locker_folders (id, owner_sub, parent_id, name, created_by, level) VALUES (?, ?, ?, ?, ?, ?)").bind(id, row.owner_sub, parent, name, s.sub, LOCKER_LEVEL_DEFAULT).run();
      return { id };
    },
  ],
  [
    "PUT",
    /^\/locker\/folders\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 重新命名，或搬到另一個資料夾底下（parentId；不能搬進自己或自己底下）。
      const f = (await ctx.db.prepare("SELECT id, owner_sub, parent_id, name FROM locker_folders WHERE id = ?").bind(id!).first<{ id: string; owner_sub: string; parent_id: string; name: string }>()) ?? fail(404, "not_found", "找不到這個資料夾");
      await requireLockerEdit(ctx, f.owner_sub);
      const b = await readJson<{ name?: unknown; parentId?: unknown; level?: unknown }>(ctx.req);
      // 改資料夾的「誰看得到」（杜杜龍 2026-12-16 五種權限）：裡面各層的資料夾與檔案一起改成同一個權限。
      if (b.level !== undefined && isChatFolder(f.id)) fail(400, "chat_folder_locked", CHAT_FOLDER_LOCKED);
      if (b.level !== undefined) await setFolderLevel(ctx.db, f.owner_sub, f.id, toLevel(b.level), await ruleFor(ctx, b.level, (b as { rule?: unknown }).rule));
      const name = b.name === undefined ? f.name : cleanName(str(b.name, 60)).slice(0, LOCKER_FOLDER_NAME_MAX);
      if (!name) fail(400, "invalid_request", "請輸入資料夾名稱");
      const folders = await foldersOf(ctx.db, f.owner_sub);
      let parent = f.parent_id;
      if (b.parentId !== undefined) {
        parent = await checkFolder(ctx, f.owner_sub, str(b.parentId, 40));
        for (let p = parent, i = 0; p && i < 30; p = folders.find((x) => x.id === p)?.parent_id ?? "", i++) if (p === f.id) fail(400, "invalid_request", "不能搬進自己或自己底下的資料夾");
      }
      if (folders.some((x) => x.id !== f.id && x.parent_id === parent && x.name === name)) fail(409, "duplicate", "這裡已經有同名的資料夾");
      await ctx.db.prepare("UPDATE locker_folders SET name = ?, parent_id = ? WHERE id = ?").bind(name, parent, f.id).run();
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/locker\/folders\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 刪除資料夾：裡面的檔案與下一層資料夾不會被刪，往上搬一層。
      const f = (await ctx.db.prepare("SELECT id, owner_sub, parent_id FROM locker_folders WHERE id = ?").bind(id!).first<{ id: string; owner_sub: string; parent_id: string }>()) ?? fail(404, "not_found", "找不到這個資料夾");
      if (isChatFolder(f.id)) fail(400, "chat_folder_locked", CHAT_FOLDER_LOCKED);
      await requireLockerEdit(ctx, f.owner_sub);
      // 往上搬時遇到同名的下一層資料夾：名稱後面加上（2）避免撞名。
      const folders = await foldersOf(ctx.db, f.owner_sub);
      const taken = new Set(folders.filter((x) => x.parent_id === f.parent_id && x.id !== f.id).map((x) => x.name));
      const stmts = [ctx.db.prepare("UPDATE locker_items SET folder_id = ? WHERE folder_id = ? AND owner_sub = ?").bind(f.parent_id, f.id, f.owner_sub)];
      for (const k of folders.filter((x) => x.parent_id === f.id)) {
        let name = k.name;
        for (let i = 2; taken.has(name) && i < 100; i++) name = `${k.name}（${i}）`.slice(0, LOCKER_FOLDER_NAME_MAX + 6);
        taken.add(name);
        stmts.push(ctx.db.prepare("UPDATE locker_folders SET parent_id = ?, name = ? WHERE id = ?").bind(f.parent_id, name, k.id));
      }
      stmts.push(ctx.db.prepare("DELETE FROM locker_folders WHERE id = ?").bind(f.id));
      await ctx.db.batch(stmts);
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/locker\/slug$/,
    async (ctx) => {
      // 自訂網址名稱：會員的儲存櫃（主人／超級管理員），或裡面的某個資料夾（有編輯權的人）。空白＝改回預設（姓名／資料夾名稱）。
      const b = await readJson<{ owner?: unknown; folderId?: unknown; slug?: unknown }>(ctx.req);
      const { row, access } = await requireLockerEdit(ctx, str(b.owner, 80));
      const raw = str(b.slug, 80);
      const slug = cleanSlug(raw);
      if (raw && !slug) fail(400, "invalid_slug", "網址名稱只能用中文、英文、數字與連字號（-）");
      const folderId = str(b.folderId, 40);
      if (folderId) {
        const folders = await foldersOf(ctx.db, row.owner_sub);
        const f = folders.find((x) => x.id === folderId) ?? fail(404, "not_found", "找不到這個資料夾");
        const next = slug || cleanSlug(f.name) || f.id;
        if (folders.some((x) => x.id !== f.id && x.parent_id === f.parent_id && folderSlugOf(x).toLowerCase() === next.toLowerCase())) fail(409, "duplicate", "同一層已經有資料夾用這個網址名稱");
        await ctx.db.prepare("UPDATE locker_folders SET slug = ? WHERE id = ?").bind(slug, f.id).run();
        return { ok: true };
      }
      if (!access.manage) fail(403, "forbidden", "只有儲存櫃的主人可以改儲存櫃的網址名稱");
      // 儲存櫃：空白＝用姓名；和別人的撞名就不給用（預設名稱撞名時自動加 -2）。
      let next = slug || cleanSlug(row.owner_name) || "member";
      const taken = async (v: string) => !!(await ctx.db.prepare("SELECT 1 AS x FROM lockers WHERE slug = ? COLLATE NOCASE AND owner_sub <> ?").bind(v, row.owner_sub).first());
      if (slug && (await taken(next))) fail(409, "duplicate", "已經有人用這個網址名稱");
      for (let i = 2, base = next; !slug && (await taken(next)) && i < 200; i++) next = `${base}-${i}`;
      await ctx.db.prepare("UPDATE lockers SET slug = ? WHERE owner_sub = ?").bind(next, row.owner_sub).run();
      return { ok: true, slug: next };
    },
  ],
  // ---------- 上傳（在行動大學裡直接上傳；LINE 傳來的走 ../line.ts） ----------
  [
    "PUT",
    /^\/locker\/upload$/,
    async (ctx) => {
      // 內容＝檔案本體。照片由伺服器依 Line儲存櫃設定壓縮；影片已在瀏覽器壓好的帶 compressed=1。
      const q = ctx.url.searchParams;
      const { row } = await requireLockerEdit(ctx, str(q.get("owner"), 80));
      const folderId = await checkFolder(ctx, row.owner_sub, str(q.get("folder"), 40));
      const name = cleanName(str(q.get("name"), 200)) || "未命名";
      const mime = str(q.get("type"), 100).toLowerCase() || (ctx.req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
      const size = Number(ctx.req.headers.get("content-length")) || 0;
      const num = (k: string) => Math.max(0, Math.min(100000, Math.round(Number(q.get(k)) || 0)));
      const { level, rule } = await newItemLevel(ctx, row.owner_sub, q.get("level"), q.get("rule"));
      const base = { owner: row.owner_sub, folderId, by: by(ctx), source: "upload" as const, name, mime, width: num("w"), height: num("h"), durationSec: num("dur"), compressed: q.get("compressed") === "1", reuse: q.get("reuse") === "1", level };
      const isImage = mime.startsWith("image/") && size > 0 && size <= 40 * 1024 * 1024;
      const id = await guard(async () => (isImage || !ctx.req.body ? addLockerFile(ctx.env, ctx.db, { ...base, data: await ctx.req.arrayBuffer() }) : addLockerFile(ctx.env, ctx.db, { ...base, stream: ctx.req.body as ReadableStream<Uint8Array>, size })));
      await saveNewRule(ctx, id, rule);
      return { id };
    },
  ],
  // 大檔分段上傳（杜杜龍 2026-12-16）：超過 40MB 的檔案由網頁切段傳，單檔上限＝Line儲存櫃設定的「單一檔案上限」。
  [
    "POST",
    /^\/locker\/upload\/start$/,
    async (ctx) => {
      const b = await readJson<{ owner?: unknown; folderId?: unknown; name?: unknown; type?: unknown; size?: unknown; reuse?: unknown }>(ctx.req);
      const { row } = await requireLockerEdit(ctx, str(b.owner, 80));
      await checkFolder(ctx, row.owner_sub, str(b.folderId, 40));
      return guard(() => startLockerUpload(ctx.env, ctx.db, { owner: row.owner_sub, name: str(b.name, 200), mime: str(b.type, 100).toLowerCase(), size: typeof b.size === "number" ? b.size : 0, reuse: b.reuse === true }));
    },
  ],
  [
    "PUT",
    /^\/locker\/upload\/part$/,
    async (ctx) => {
      const q = ctx.url.searchParams;
      const { row } = await requireLockerEdit(ctx, str(q.get("owner"), 80));
      return putLockerUploadPart(ctx.env, row.owner_sub, str(q.get("key"), 200), str(q.get("uploadId"), 400), Number(q.get("part")), await ctx.req.arrayBuffer());
    },
  ],
  [
    "POST",
    /^\/locker\/upload\/complete$/,
    async (ctx) => {
      const b = await readJson<{ owner?: unknown; folderId?: unknown; name?: unknown; type?: unknown; w?: unknown; h?: unknown; dur?: unknown; level?: unknown; key?: unknown; uploadId?: unknown; parts?: unknown }>(ctx.req);
      const { row } = await requireLockerEdit(ctx, str(b.owner, 80));
      const folderId = await checkFolder(ctx, row.owner_sub, str(b.folderId, 40));
      const n = (v: unknown) => Math.max(0, Math.min(100000, Math.round(Number(v) || 0)));
      const parts = Array.isArray(b.parts) ? (b.parts as { partNumber: number; etag: string }[]) : [];
      const { level, rule } = await newItemLevel(ctx, row.owner_sub, b.level, (b as { rule?: unknown }).rule);
      const id = await guard(async () => finishLockerUpload(ctx.env, ctx.db, { owner: row.owner_sub, folderId, by: by(ctx), source: "upload", name: str(b.name, 200), mime: str(b.type, 100).toLowerCase(), width: n(b.w), height: n(b.h), durationSec: n(b.dur), level, key: str(b.key, 200), uploadId: str(b.uploadId, 400), parts }));
      await saveNewRule(ctx, id, rule);
      return { id };
    },
  ],
  [
    "POST",
    /^\/locker\/links$/,
    async (ctx) => {
      const b = await readJson<{ owner?: unknown; folderId?: unknown; url?: unknown; name?: unknown; level?: unknown }>(ctx.req);
      const { row } = await requireLockerEdit(ctx, str(b.owner, 80));
      const folderId = await checkFolder(ctx, row.owner_sub, str(b.folderId, 40));
      const { level, rule } = await newItemLevel(ctx, row.owner_sub, b.level, (b as { rule?: unknown }).rule);
      const id = await guard(() => addLockerLink(ctx.db, { owner: row.owner_sub, folderId, by: by(ctx), source: "upload", url: str(b.url, 2000), name: str(b.name, 200), level }));
      await saveNewRule(ctx, id, rule);
      // 連結的預覽圖、Facebook／Instagram 站內播放資訊（杜杜龍 2026-12-18）：背景抓，不讓新增變慢；沒抓成排程會補。
      if (!(await grabSph(ctx, id)) && id && ctx.defer) ctx.defer(fillLinkPreview(ctx.env, id).catch(() => undefined));
      return { id };
    },
  ],
  [
    "GET",
    /^\/locker\/member-search$/,
    async (ctx) => {
      // 「自訂」權限挑指定會員用（杜杜龍 2026-12-17）：登入的會員用姓名找用過行動大學的會員（本站的 member_profiles，不問中央）；最多 20 位，不記錄搜尋字。
      const s = requireMember(ctx);
      const q = str(ctx.url.searchParams.get("q"), 30).trim();
      if (!q) return { members: [] };
      const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      const { results } = await ctx.db.prepare("SELECT sub, name, avatar FROM member_profiles WHERE sub NOT LIKE 'demo-%' AND sub <> ? AND name LIKE ? ESCAPE '\\' ORDER BY name LIMIT 20").bind(s.sub, like).all<{ sub: string; name: string; avatar: string }>();
      const members = results.map((r) => ({ sub: r.sub, name: r.name, avatarUrl: /^(https?:)?\//.test(r.avatar) ? r.avatar : null }));
      // 還沒登入用過行動大學的會員（本站沒有他的資料；杜杜龍 2026-12-17 回報找不到「我負責的會員」名單裡的人）：
      // 再用本人的憑證問中央「我負責的會員」（assist/members，中央判斷誰看得到誰；不是協助窗口＝非 200，當作沒有）。只即時讀、不保存。
      if (members.length < 20 && s.kind === "central" && !s.viewAs) {
        const r = await assistCall(s.token, `assist/members?${new URLSearchParams({ limit: "50", order: "newest", q })}`).catch(() => null);
        const rows = r?.status === 200 && Array.isArray(r.body?.members) ? (r.body.members as Record<string, unknown>[]) : [];
        const have = new Set(members.map((m) => m.sub));
        for (const m of rows.map(toAssistMember)) {
          const name = m?.legalName || m?.name || "";
          if (!m || m.memberId === s.sub || have.has(m.memberId) || !name.includes(q) || members.length >= 20) continue;
          have.add(m.memberId);
          members.push({ sub: m.memberId, name, avatarUrl: m.avatarUrl });
        }
      }
      return { members };
    },
  ],
  [
    "GET",
    /^\/locker\/level-rule$/,
    async (ctx) => {
      // 讀「自訂」的條件（杜杜龍 2026-12-17）：只有能管理這個儲存櫃的人讀得到（裡面有指定會員的名字）。
      const itemId = str(ctx.url.searchParams.get("item"), 40);
      const folderId = str(ctx.url.searchParams.get("folder"), 40);
      const r = (itemId
        ? await ctx.db.prepare("SELECT owner_sub, level, level_rule FROM locker_items WHERE id = ?").bind(itemId).first<{ owner_sub: string; level: string; level_rule: string | null }>()
        : await ctx.db.prepare("SELECT owner_sub, level, level_rule FROM locker_folders WHERE id = ?").bind(folderId).first<{ owner_sub: string; level: string; level_rule: string | null }>()) ?? fail(404, "not_found", "找不到這個檔案或資料夾");
      if (r.owner_sub === FM_OWNER) await requireFileManager(ctx);
      else await requireLockerEdit(ctx, r.owner_sub);
      return { rule: r.level === "custom" ? cleanLockerRule(r.level_rule) : {} };
    },
  ],
  // ---------- 單一檔案 ----------
  [
    "POST",
    /^\/locker\/items\/([\w-]{1,40})\/to-edm$/,
    // 把儲存櫃裡的活動海報複製一份到中心 EDM（杜杜龍 2026-12-12）：要看得到這個檔案，而且有那個中心的 EDM 管理權限（和中心頁上傳 EDM 同一套檢查）。
    // 儲存櫃已經辨識過的文字與活動日期直接帶過去（不再花一次 AI），欄位整理在背景做；還沒辨識的照中心 EDM 的流程辨識。
    async (ctx, [id]) => {
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
      const r2 = it.kind === "image" && it.r2_key ? it.r2_key : fail(400, "not_image", "只有照片可以放到中心 EDM");
      const row = (await lockerRowOf(ctx.db, it.owner_sub)) ?? fail(404, "not_found", "找不到這個檔案");
      const access = await lockerAccess(ctx, row);
      if (!access.view || !canSeeRow(access, it, true)) fail(403, "forbidden", levelDeniedText(it.level, !!ctx.session));
      const { s, center } = await requireCenterArt(ctx, str((await readJson<{ center?: unknown }>(ctx.req)).center, 100));
      const u = await publishEdm(ctx.env, ctx.db, { center, r2, mime: it.mime, width: it.width, height: it.height, ocrText: it.ocr_text, eventDate: it.event_date, by: s, avatarUrl: s.kind === "central" ? s.avatarUrl : null, defer: ctx.defer }).catch((e: Error & { code?: string }) => fail(e.code === "not_found" ? 404 : 503, e.code ?? "error", e.message));
      const cid = u.coverId;
      return { ok: true, id: cid, center: center.label };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]{1,40})\/to-schedule$/,
    // 把儲存櫃裡的課表照片上架成中心某個月的課表（杜杜龍 2026-12-16，LINE 沒認出來時的備用做法）：權限和中心頁上傳課表同一套。
    async (ctx, [id]) => {
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
      const r2 = it.kind === "image" && it.r2_key ? it.r2_key : fail(400, "not_image", "只有照片可以上架成課表");
      const row = (await lockerRowOf(ctx.db, it.owner_sub)) ?? fail(404, "not_found", "找不到這個檔案");
      const access = await lockerAccess(ctx, row);
      if (!access.view || !canSeeRow(access, it, true)) fail(403, "forbidden", levelDeniedText(it.level, !!ctx.session));
      const b = await readJson<{ center?: unknown; ym?: unknown }>(ctx.req);
      const { s, center } = await requireCenterArt(ctx, str(b.center, 100));
      const ym = scheduleYm(str(b.ym, 7));
      const obj = (await ctx.env.MEDIA?.get(r2)) ?? fail(404, "not_found", "找不到這張照片的檔案");
      const data = new Uint8Array(await new Response(obj.body).arrayBuffer());
      await publishSchedule(ctx.env, ctx.db, { center, ym, data, by: s }).catch((e: Error & { code?: string }) => fail(400, e.code ?? "error", e.message));
      return { ok: true, center: center.label, ym };
    },
  ],
  [
    "GET",
    /^\/locker\/line-wait\/(\d{6,30})$/,
    // LINE 傳來的大檔案還在存（杜杜龍 2026-12-20 方案 A）：回覆裡的專屬連結 /f/L訊息編號 先打開這裡，存好就換成真正的檔案頁。
    // 只回檔案編號與狀態；看不看得到這個檔案仍由檔案頁照「誰看得到」判斷。
    async (ctx, [mid]): Promise<LineWaitView> => {
      const it = await ctx.db.prepare("SELECT id FROM locker_items WHERE source = 'line' AND src_ref = ? LIMIT 1").bind(mid).first<{ id: string }>();
      if (it) return { status: "done", itemId: it.id };
      const row = await ctx.db.prepare("SELECT status, error FROM line_inbox WHERE message_id = ?").bind(mid).first<{ status: string; error: string }>();
      if (!row || row.status === "done") return { status: "missing" }; // 存好過但檔案已經不在＝被刪掉了
      if (row.status === "skip" && row.error.startsWith("dup:")) return { status: "dup", message: row.error.slice(4) };
      if (row.status === "fail" || row.status === "skip") return { status: "fail", message: row.error.replace(/^E\d+\|/, "") || "這個檔案沒有存成功，請重新傳一次" };
      return { status: "saving" };
    },
  ],
  [
    "GET",
    /^\/locker\/item\/([\w-]+)\/captions$/,
    // CC 字幕（杜杜龍 2026-12-17）：看得到這個檔案、而且逐字稿有開放（或自己是上傳者）才給；不加瀏覽次數。
    async (ctx, [id]) => {
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
      const row = (await lockerRowOf(ctx.db, it.owner_sub)) ?? fail(404, "not_found", "找不到這個檔案");
      await itemViewAccess(ctx, row, it, str(ctx.url.searchParams.get("k"), 60), str(ctx.url.searchParams.get("t"), 20));
      const cap = await lockerCaptions(ctx.db, it.id);
      const gjId = it.kind === "link" ? gjIdOf(it.url) : null;
      if (gjId) return cap.enabled ? { ...cap, cues: await gjCues(ctx.db, gjId) } : cap; // 乾淨世界的影片用它自己的字幕
      const isUp = !!ctx.session && (await canTr(ctx, ctx.session.sub, it));
      const tr = cap.cues.length ? await transcriptOf(ctx.db, it.id) : null;
      return tr && (tr.enabled || isUp) ? cap : { ...cap, cues: [] };
    },
  ],
  [
    "GET",
    /^\/locker\/item\/([\w-]+)\/facts$/,
    // 「資訊」分頁的詳細資訊（像素尺寸、編碼、頁數…，杜杜龍 2026-12-22）：看得到這個檔案的人才給；不加瀏覽次數。
    async (ctx, [id]): Promise<FileFacts> => {
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
      const row = (await lockerRowOf(ctx.db, it.owner_sub)) ?? fail(404, "not_found", "找不到這個檔案");
      await itemViewAccess(ctx, row, it, str(ctx.url.searchParams.get("k"), 60), str(ctx.url.searchParams.get("t"), 20));
      return readFileFacts(ctx.env, ctx.db, it);
    },
  ],
  [
    "GET",
    /^\/locker\/item\/([\w-]+)$/,
    async (ctx, [id]): Promise<LockerItemPage> => {
      // 單一檔案頁（分享網址 /f/編號）。「不公開、有連結可看」的儲存櫃：拿到這個檔案的網址就能看這個檔案（但不能逛整個儲存櫃）。
      let it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案，可能已經被刪除");
      const lib = it.owner_sub === FM_OWNER; // 檔案總管的檔案：沒有會員編號網址，多帶品牌、版本、哪裡在用
      if (!it.share_code && !lib) {
        await ensureShareNos(ctx.db, it.owner_sub).catch(() => undefined);
        it = (await itemRow(ctx, id!)) ?? it;
      }
      const row = (await lockerRowOf(ctx.db, it.owner_sub)) ?? fail(404, "not_found", "找不到這個檔案");
      const codeP = lockerCodeOf(ctx.env, it.owner_sub).catch(() => null);
      // 上傳者＝實際傳檔的人（協作者代傳時是他），沒有就是儲存櫃主人（杜杜龍 2026-12-16：邀請碼沿用上傳者、只有上傳者能下載）。
      const uploader = it.created_by || it.owner_sub;
      const upCodeP = uploader === it.owner_sub ? codeP : lockerCodeOf(ctx.env, uploader).catch(() => null);
      const viewer = ctx.session;
      const { access, full, viaShare } = await itemViewAccess(ctx, row, it, str(ctx.url.searchParams.get("k"), 60), str(ctx.url.searchParams.get("t"), 20));
      const folder = it.folder_id ? await ctx.db.prepare("SELECT name FROM locker_folders WHERE id = ?").bind(it.folder_id).first<{ name: string }>() : null;
      // 檔案總管的素材過了到期日：一般會員看不到（管理員照樣看得到；杜杜龍 2026-12-19 第五批）。
      if (lib && !access.edit && isExpired((await ctx.db.prepare("SELECT expire_on FROM file_meta WHERE item_id = ?").bind(it.id).first<{ expire_on: string }>().catch(() => null))?.expire_on)) fail(404, "expired", "這個素材已經過了使用期限，不再提供");
      // 觀看次數：先加一再讀回最新的數字（杜杜龍 2026-12-21：之前讀不到舊的累計，永遠顯示 1）。
      const viewsNow = (await ctx.db.prepare("UPDATE locker_items SET views = views + 1 WHERE id = ? RETURNING views").bind(it.id).first<{ views: number }>().catch(() => null))?.views ?? 0;
      const bump = Promise.resolve();
      if (ctx.defer) ctx.defer(bump);
      if (lib) {
        const day = bumpViewDay(ctx.db, it.id);
        if (ctx.defer) ctx.defer(day);
      }
      const [ownerCode, uploaderInvite] = await Promise.all([codeP, upCodeP]);
      // AI 逐字稿（杜杜龍 2026-12-16）：打開的才給看的人文字；上傳者另外拿到狀態與今天的分鐘數。
      const isUp = lib ? access.edit : !!viewer && (viewer.sub === uploader || viewer.sub === it.owner_sub);
      const media = isMediaItem(it) || !!lockerYoutubeId(it); // YouTube 影片也可以有逐字稿（聲音由上傳者另外傳，杜杜龍 2026-12-17）
      const tr = media ? await transcriptOf(ctx.db, it.id) : null;
      const transcript = tr && (tr.enabled || isUp) ? tr : null;
      // 文件每一頁的文字＋插圖讀出的字（杜杜龍 2026-12-19「辨識結果要列入預覽頁的逐字稿分頁中」；core/doc-text.ts）
      const docText = it.kind === "file" && DOC_TEXT_RE.test(it.name) ? await docTextOf(ctx.db, it.id).catch(() => null) : null;
      const transcribeQ = media && isUp && viewer ? await transcribeQuota(ctx.env, ctx.db, viewer.sub).catch(() => undefined) : undefined;
      const code = it.share_code ? ownerCode : null;
      const item = await toItem(ctx.env, it);
      // 簡報頁數（分享文字寫「簡報X頁」用；杜杜龍 2026-12-21，讀得到才有）。
      const pagesNow = Number((await ctx.db.prepare("SELECT pages FROM file_meta WHERE item_id = ?").bind(it.id).first<{ pages: number }>().catch(() => null))?.pages ?? 0);
      if (pagesNow > 0) item.pages = pagesNow;
      // 雲端瀏覽器已照原本排版畫好第一頁（杜杜龍 2026-12-19「只有這份是真正的圖檔」）：檔案頁直接顯示這張封面，不再現場讀檔重畫。
      if (it.blob_hash && it.thumb_key && it.kind !== "video" && (await ctx.db.prepare("SELECT cover_srv FROM file_blobs WHERE hash = ?").bind(it.blob_hash).first<{ cover_srv: number }>().catch(() => null))?.cover_srv === 1) item.coverReady = true;
      // 連結的分類怎麼來的（能編輯的人看；兩邊同一套）。
      if (access.edit && it.kind === "link") item.typeBy = typeByOf(it);
      // 縮小畫面時改播聲音檔（杜杜龍 2026-12-17：分享頁也要和課程教材一樣）：這支 YouTube 影片有永久保存的聲音檔就附上網址。
      const ytId = lockerYoutubeId(it);
      const keptAudio = ytId ? await ctx.db.prepare("SELECT r2_key FROM yt_audio_files WHERE video_id = ?").bind(ytId).first<{ r2_key: string }>().catch(() => null) : null;
      const bgAudio = keptAudio?.r2_key && (await loadMediaTr(ctx.db)).bgAudio ? await audioUrl(ctx.env, keptAudio.r2_key, 24 * 3600) : null;
      // 乾淨世界的影片（杜杜龍 2026-12-23）：帶串流網址，用全站播放器播；設了觀看限制的沒有，照舊用官方嵌入播放器。
      const gjId = it.kind === "link" ? gjIdOf(it.url) : null;
      const stream = gjId ? (await loadGj(ctx.db, [gjId]).catch(() => null))?.get(gjId)?.hls ?? null : null;
      // 可以編輯的人分享出去的網址帶分享碼（杜杜龍 2026-12-16）：拿到連結的人（訪客也可以）只看得到這一個檔案。
      const tok: string | null = null; // 分享碼已取消（杜杜龍 2026-12-17）
      const base = code && item.shareNo ? `/${code}/${item.shareNo}` : `/f/${item.id}`;
      const srcSummary = it.grab === "done" ? await originCaption(ctx.db, it.id) : ""; // 視頻號的原始說明（摘要分頁）
      return { item: { ...item, ...(code && item.shareNo ? { shareUrl: base } : {}), ...(tok ? { shareUrl: `${base}?t=${tok}` } : {}) }, ownerName: row.owner_name, folderName: folder?.name ?? "", can: { edit: access.edit }, canOpenLocker: lib ? false : full, views: viewsNow, ...(viaShare ? { viaShare: true } : {}), uploaderInvite: lib ? null : uploaderInvite, isUploader: isUp, ...(lib ? { library: await fileDetail(ctx, it, access.edit) } : { tags: await channelTags(ctx.db, it.id) }), ...(media ? { transcript } : {}), ...(docText ? { docText } : {}), ...(tr?.summary ? { transcriptSummary: tr.summary } : {}), ...(srcSummary ? { sourceSummary: srcSummary } : {}), ...(transcribeQ ? { transcribeQuota: transcribeQ } : {}), ...(bgAudio ? { bgAudio } : {}), ...(stream ? { stream } : {}) };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/transcript$/,
    // 打開／關掉 AI 逐字稿（杜杜龍 2026-12-16）：只有上傳者本人（或儲存櫃主人）可以；打開後馬上在背景開始轉。
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (!(await canTr(ctx, s.sub, it))) fail(403, "forbidden", "只有上傳者本人可以設定逐字稿");
      const b = await readJson<{ on?: unknown; durationSec?: unknown; redo?: unknown }>(ctx.req);
      const r = await setTranscript(ctx.env, ctx.db, it, s.sub, b.on === true, typeof b.durationSec === "number" && Number.isFinite(b.durationSec) ? b.durationSec : 0, b.redo === true);
      if (!r.ok) fail(400, "transcribe_denied", r.message);
      // 用量保全暫停中：只排隊、不開始（這裡讀資料庫記下來的狀態，不問保全）
      if (b.on === true && !(await pauseState(ctx.db))) {
        const work = processTranscripts(ctx.env, ctx.db, { itemId: it.id, budgetMs: 25_000 }).catch(() => undefined);
        if (ctx.defer) ctx.defer(work);
        await kickTranscriptJob(ctx.env, ctx.db).catch(() => false); // 離開頁面也會繼續轉（杜杜龍 2026-12-20）
      }
      return { ok: true, transcript: await transcriptOf(ctx.db, it.id), transcribeQuota: await transcribeQuota(ctx.env, ctx.db, s.sub) };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/transcript\/part$/,
    // 手動修改逐字稿的某一段（杜杜龍 2026-12-17）：只有上傳者本人（或儲存櫃主人）；只改文字，不重新辨識、不扣分鐘。
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (!(await canTr(ctx, s.sub, it))) fail(403, "forbidden", "只有上傳者本人可以修改逐字稿");
      const b = await readJson<{ part?: unknown; text?: unknown; base?: unknown; j?: unknown; para?: unknown; value?: unknown }>(ctx.req);
      const part = typeof b.part === "number" && Number.isInteger(b.part) && b.part >= 0 ? b.part : fail(400, "bad_request", "找不到這一段");
      const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\r/g, "").replace(/\n{2,}/g, "\n").trim() : "");
      let text = clean(b.text);
      const before = (await transcriptOf(ctx.db, it.id))?.parts?.find((p) => p.n === part)?.text ?? "";
      // 兩個人同時改同一份逐字稿（杜杜龍 2026-12-20）：畫面送來「打開時看到的內容」（base）。
      // 這段之後被別人改過：只要你改的那一小段別人沒動，就只把你那一小段套進最新內容（兩人的修改都保留）；
      // 別人剛好也改了你這一小段＝擋下來，不可以蓋掉對方的修改。沒送 base 的舊版畫面照舊。
      if (typeof b.base === "string" && clean(b.base) !== before) {
        const cur = before.split(/\n+/).map((x) => x.trim()).filter(Boolean);
        const j = typeof b.j === "number" && Number.isInteger(b.j) && b.j >= 0 ? b.j : -1;
        if (j < 0 || j >= cur.length || typeof b.para !== "string" || cur[j] !== b.para.trim()) fail(409, "changed", "這一段剛被別人改過，已幫你載入最新內容，請重新再改一次");
        cur[j] = clean(b.value).replace(/\n/g, " ");
        text = cur.filter(Boolean).join("\n");
      }
      if (text.length > 20000) fail(400, "bad_request", "這一段太長了（最多 2 萬字）");
      if (!(await editTranscriptPart(ctx.db, it.id, part, text))) fail(404, "not_found", "找不到這一段，請重新整理後再試");
      // 改錯字自動學詞（杜杜龍 2026-12-18）：背景請 AI 比對改了哪些專有名詞；超級管理員改的直接進詞庫；其他上傳者改的立即進他自己的關鍵字庫，進共用詞庫要等杜杜龍審核。
      let editId = "";
      if (before && text && before !== text) {
        const boss = s.roles.includes("super_admin");
        const eid = await recordEdit(ctx.db, { itemId: it.id, part, kind: boss ? "auto" : "owner", before, after: text, by: s.sub, byName: s.name }).catch(() => "");
        if (eid) {
          editId = eid; // 上傳者自己改的也回編號：畫面會跳「已加入你的關鍵字庫」（杜杜龍 2026-12-20）
          if (boss) await watchEdits(ctx.db, s.sub).catch(() => undefined);
          const work = analyzeEdit(ctx.env, ctx.db, eid).catch(() => undefined);
          if (ctx.defer) ctx.defer(work);
        }
      }
      return { ok: true, editId, transcript: await transcriptOf(ctx.db, it.id) };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/transcript\/summary$/,
    // 手動修改 AI 摘要（杜杜龍 2026-12-17：編輯模式每個欄位都可以改）：只有上傳者本人（或儲存櫃主人）；只改文字，不重新產生。
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (!(await canTr(ctx, s.sub, it))) fail(403, "forbidden", "只有上傳者本人可以修改摘要");
      const b = await readJson<{ text?: unknown }>(ctx.req);
      const text = typeof b.text === "string" ? b.text.replace(/\r/g, "").trim() : "";
      if (!text) fail(400, "bad_request", "摘要不可以是空白");
      if (text.length > 5000) fail(400, "bad_request", "摘要太長了（最多 5000 字）");
      if (!(await editTranscriptSummary(ctx.db, it.id, text))) fail(404, "not_found", "這個檔案還沒有逐字稿");
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/transcript\/fetch$/,
    // YouTube 影片：伺服器自動取得聲音並開始轉逐字稿（杜杜龍 2026-12-17）。只有上傳者本人。
    // 全部在背景做（丟進佇列 learn-jobs），按完馬上回應，使用者可以離開；進度由 GET …/transcript 的 fetchProgress 回報。
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (!(await canTr(ctx, s.sub, it))) fail(403, "forbidden", "只有上傳者本人可以設定逐字稿");
      if (!lockerYoutubeId(it)) fail(400, "bad_request", "只有 YouTube 影片可以自動取得聲音");
      const no = await canFetchYoutubeAudio(ctx.env, ctx.db, s.sub);
      if (no) fail(400, "fetch_failed", no);
      const running = await fetchProgressOf(ctx.db, it.id);
      if (!running || running.error) {
        await queueFetchProgress(ctx.db, it.id, s.sub);
        if (ctx.env.JOBS) await ctx.env.JOBS.send({ type: "yt-audio", itemId: it.id, by: s.sub });
        else await runFetchJob(ctx.env, ctx.db, it.id, s.sub, 25_000); // 沒有佇列（測試、本機）：當場做完
      }
      return { ok: true, transcript: await transcriptOf(ctx.db, it.id), transcribeQuota: await transcribeQuota(ctx.env, ctx.db, s.sub), fetchProgress: await fetchProgressOf(ctx.db, it.id) };
    },
  ],
  [
    "GET",
    /^\/admin\/yt-audio$/,
    // 後台「YouTube 取得聲音」頁的狀態：金鑰有沒有設、今天用了幾次、最近 20 筆紀錄（只有杜杜龍）。
    async (ctx) => {
      requireSuperAdmin(ctx);
      const { results } = await ctx.db.prepare("SELECT l.provider, l.at, l.kind, l.ok, l.note, l.detail, l.ms, COALESCE(i.name, m.label, '') AS item_name FROM yt_audio_log l LEFT JOIN locker_items i ON i.id = l.item_id LEFT JOIN media_tr m ON m.src = l.item_id ORDER BY l.id DESC LIMIT 20").all<{ provider: string; at: string; kind: "fetch" | "test"; ok: number; note: string; detail: string; ms: number; item_name: string }>();
      const status: YtAudioStatus = { keySet: !!ctx.env.RAPIDAPI_KEY, usedToday: await ytAudioUsedToday(ctx.db), callsMonth: await ytAudioCallsMonth(ctx.db), rapidUser: await ytAudioUser(ctx.db), providers: (await providersNow(ctx.db)).map((x) => ({ id: x.p.id, used: x.used, until: x.until, why: x.why })), logs: results.map((r) => ({ provider: r.provider, at: r.at, kind: r.kind, ok: !!r.ok, note: r.note, detail: r.detail, ms: r.ms, itemName: r.item_name })) };
      return status;
    },
  ],
  [
    "GET",
    /^\/admin\/tr-audio$/,
    // 後台「逐字稿音檔容量」（杜杜龍 2026-12-17）：逐字稿用到的聲音檔佔多少雲端空間（只有超級管理員；只讀不改）。
    async (ctx) => {
      requireSuperAdmin(ctx);
      return trAudioStats(ctx.env, ctx.db);
    },
  ],
  [
    "PUT",
    /^\/admin\/yt-audio\/account$/,
    // RapidAPI 使用者名稱（下載聲音檔時通過對方白名單用）：只存在資料庫，不放進公開的畫面設定（只有杜杜龍）。
    async (ctx) => {
      requireSuperAdmin(ctx);
      const b = await readJson<{ rapidUser?: unknown }>(ctx.req);
      await setYtAudioUser(ctx.db, typeof b.rapidUser === "string" ? b.rapidUser.trim() : "");
      return { rapidUser: await ytAudioUser(ctx.db) };
    },
  ],
  [
    "POST",
    /^\/admin\/yt-audio\/test$/,
    // 後台測試：貼一個 YouTube 網址，看對方回什麼（不存檔、不轉逐字稿；算一次呼叫）。
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ url?: unknown; provider?: unknown }>(ctx.req);
      const url = typeof b.url === "string" ? b.url.trim() : "";
      if (!/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(url)) fail(400, "bad_request", "請貼上 YouTube 影片的網址");
      return testYoutubeAudio(ctx.env, ctx.db, url, s.sub, typeof b.provider === "string" ? b.provider : "");
    },
  ],
  [
    "GET",
    /^\/locker\/items\/([\w-]+)\/transcript$/,
    // 上傳者看逐字稿進度（轉換中每幾秒問一次；不加瀏覽次數）。
    async (ctx, [id]) => {
      const s = requireMember(ctx);
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (!(await canTr(ctx, s.sub, it))) fail(403, "forbidden", "只有上傳者本人可以查看");
      const transcript = await transcriptOf(ctx.db, it.id);
      // 沒有人在轉（上一輪時間到了）就接手繼續，不必等每 10 分鐘的排程。用量保全暫停中（held）不接手，等恢復後排程接著做。
      if (!transcript?.held && (await claimTranscript(ctx.db, it.id).catch(() => false))) {
        const work = processTranscripts(ctx.env, ctx.db, { itemId: it.id, budgetMs: 25_000 }).catch(() => undefined);
        if (ctx.defer) ctx.defer(work);
        await kickTranscriptJob(ctx.env, ctx.db).catch(() => false);
      }
      return { transcript, transcribeQuota: await transcribeQuota(ctx.env, ctx.db, s.sub), fetchProgress: await fetchProgressOf(ctx.db, it.id) };
    },
  ],
  [
    "GET",
    /^\/admin\/transcribe\/overrides$/,
    // AI 逐字稿的特殊會員加碼名單（設定 › AI 逐字稿額度）。
    async (ctx): Promise<{ overrides: TranscribeOverride[] }> => {
      requireSuperAdmin(ctx);
      const { results } = await ctx.db.prepare("SELECT member_sub, name, extra_min, note, updated_at FROM transcribe_overrides ORDER BY updated_at DESC").all<{ member_sub: string; name: string; extra_min: number; note: string; updated_at: string }>();
      return { overrides: results.map((r) => ({ sub: r.member_sub, name: r.name, extraMin: r.extra_min, note: r.note, updatedAt: r.updated_at })) };
    },
  ],
  [
    "PUT",
    /^\/admin\/transcribe\/override$/,
    // 設定一位特殊會員：extraMin 0＝無限用、正數＝每天多幾分鐘、null＝從名單拿掉。
    async (ctx) => {
      const s = requireSuperAdmin(ctx);
      const b = await readJson<{ sub?: unknown; name?: unknown; extraMin?: unknown; note?: unknown }>(ctx.req);
      const sub = str(b.sub, 80) || fail(400, "bad_request", "請先選一位會員");
      if (b.extraMin === null) await ctx.db.prepare("DELETE FROM transcribe_overrides WHERE member_sub = ?").bind(sub).run();
      else {
        const n = typeof b.extraMin === "number" && Number.isFinite(b.extraMin) ? Math.max(0, Math.min(1440, Math.round(b.extraMin))) : fail(400, "bad_request", "請填加碼的分鐘數（0＝無限用）");
        await ctx.db
          .prepare("INSERT INTO transcribe_overrides (member_sub, name, extra_min, note, set_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(member_sub) DO UPDATE SET name = ?2, extra_min = ?3, note = ?4, set_by = ?5, updated_at = ?6")
          .bind(sub, str(b.name, 60), n, str(b.note, 100), s.sub, new Date().toISOString())
          .run();
      }
      return { ok: true };
    },
  ],
  [
    "PUT",
    /^\/locker\/items\/([\w-]+)$/,
    async (ctx, [id]) => {
      // 重新命名、搬到別的資料夾。
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (it.owner_sub === FM_OWNER) {
        // 檔案總管的檔案：名稱、品牌、誰看得到、備註、來源（只有檔案總管的管理員）。
        await requireFileManager(ctx);
        await updateFileItem(ctx, it, await readJson<Record<string, unknown>>(ctx.req));
        return { ok: true };
      }
      await requireLockerEdit(ctx, it.owner_sub);
      const b = await readJson<{ name?: unknown; folderId?: unknown; level?: unknown; durationSec?: unknown; ftype?: unknown; brands?: unknown; sourceSummary?: unknown }>(ctx.req);
      // 修改「摘要」分頁的視頻號原始說明（清空＝不顯示）。
      if (typeof b.sourceSummary === "string") {
        const text = b.sourceSummary.replace(/\r/g, "").trim();
        if (text.length > 5000) fail(400, "bad_request", "摘要太長了（最多 5000 字）");
        if (!(await editOriginCaption(ctx.db, it.id, text))) fail(404, "not_found", "這個檔案沒有視頻號的說明");
        return { ok: true };
      }
      // 個人頻道的檔案也能貼標籤（杜杜龍 2026-12-21）：顯示在「資訊」分頁、用來推薦同類內容；同日起不再列進課程檔案下載。
      if (b.brands !== undefined) {
        const ids = await cleanBrandIds(ctx.db, b.brands);
        const at = it.created_at;
        await ctx.db.batch([ctx.db.prepare("DELETE FROM file_brands WHERE item_id = ?").bind(it.id), ...ids.map((x) => ctx.db.prepare("INSERT OR IGNORE INTO file_brands (item_id, brand_id, sort_at) VALUES (?, ?, ?)").bind(it.id, x, at))]);
        if (b.name === undefined && b.folderId === undefined && b.level === undefined && b.ftype === undefined) return { ok: true };
      }
      // 連結的類型手動改（和檔案下載同一套，core/item-type.ts；杜杜龍 2026-12-19）。
      if (b.ftype !== undefined) {
        await ctx.db.batch(manualTypeStmts(ctx.db, it, b.ftype).stmts);
        if (b.name === undefined && b.folderId === undefined && b.level === undefined) return { ok: true };
      }
      // 補上長度（YouTube 連結存的當下讀不到長度時，由畫面量到後補；只在還沒有長度時寫入，杜杜龍 2026-12-16）。
      if (typeof b.durationSec === "number" && b.durationSec > 0 && b.durationSec < 48 * 3600) {
        await ctx.db.prepare("UPDATE locker_items SET duration_sec = ? WHERE id = ? AND duration_sec = 0").bind(Math.round(b.durationSec), it.id).run();
        if (b.name === undefined && b.folderId === undefined && b.level === undefined) return { ok: true };
      }
      // 改這個檔案的「誰看得到」（杜杜龍 2026-12-16 五種權限）。
      if (b.level !== undefined) await ctx.db.prepare("UPDATE locker_items SET level = ?, level_rule = ?, level_pending = 0 WHERE id = ?").bind(toLevel(b.level), await ruleFor(ctx, b.level, (b as { rule?: unknown }).rule), it.id).run();
      const name = b.name === undefined ? it.name : cleanName(str(b.name, 200));
      if (!name) fail(400, "invalid_request", "請輸入名稱");
      const folderId = b.folderId === undefined ? it.folder_id : await checkFolder(ctx, it.owner_sub, str(b.folderId, 40));
      await ctx.db.prepare("UPDATE locker_items SET name = ?, folder_id = ? WHERE id = ?").bind(name, folderId, it.id).run();
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/move$/,
    async (ctx) => {
      // 一次把好幾個檔案搬到同一個資料夾。
      const b = await readJson<{ owner?: unknown; ids?: unknown; folderId?: unknown }>(ctx.req);
      const { row } = await requireLockerEdit(ctx, str(b.owner, 80));
      const folderId = await checkFolder(ctx, row.owner_sub, str(b.folderId, 40));
      const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x): x is string => typeof x === "string").slice(0, 200);
      for (const id of ids) await ctx.db.prepare("UPDATE locker_items SET folder_id = ? WHERE id = ? AND owner_sub = ?").bind(folderId, id, row.owner_sub).run();
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/locker\/items\/([\w-]+)\/grab$/,
    // 檔案頁每 5 秒問一次「下載好了沒」：只回狀態，不算瀏覽次數、不透露檔案內容。
    async (ctx, [id]): Promise<{ doing: boolean }> => ({ doing: ["wait", "work"].includes((await ctx.db.prepare("SELECT grab FROM locker_items WHERE id = ? AND kind = 'link'").bind(id).first<{ grab: string }>())?.grab ?? "") }),
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/grab$/,
    async (ctx, [id]) => {
      // 視頻號影片「重新下載」（杜杜龍 2026-12-22）：上次沒有成功的連結再試一次。
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      await requireLockerEdit(ctx, it.owner_sub);
      if (!(await grabSph(ctx, it.id, true))) fail(400, "invalid_request", "只有視頻號的連結可以下載成影片");
      return { ok: true };
    },
  ],
  [
    "POST",
    /^\/locker\/items\/([\w-]+)\/replace$/,
    async (ctx, [id]) => {
      // 更換內容（杜杜龍 2026-12-17）：連結換網址（{url}）、檔案換成剛上傳的另一個檔案（{fromId}）。
      // 檔案編號、分享網址、留言、讚、所在資料夾、誰看得到、**逐字稿與摘要**都不變（絕不刪，杜杜龍 2026-12-17）；要重做逐字稿由主人自己按。
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      const lib = it.owner_sub === FM_OWNER;
      if (lib) await requireFileManager(ctx);
      else await requireLockerEdit(ctx, it.owner_sub);
      const b = await readJson<{ url?: unknown; fromId?: unknown }>(ctx.req);
      // 檔案總管的檔案換內容走「換新版」（/files/upload/start 帶 replace，舊版會留在版本紀錄）。
      if (lib && it.kind !== "link") fail(400, "invalid_request", "請用「換新版」上傳新的檔案");
      if (it.kind === "link") {
        let u: URL | null = null;
        try {
          u = new URL(str(b.url, 2000).trim());
        } catch {
          u = null;
        }
        if (!u || !/^https?:$/.test(u.protocol)) return fail(400, "bad_url", "只能填 http 或 https 開頭的網址");
        const gj = await gjOfUrl(ctx.db, u.href).catch(() => null); // 乾淨世界的影片：短網址換成正式網址（和新增同一套）
        if (gj) u = new URL(gjWatchUrl(gj.id));
        if (u.href === it.url) return { ok: true };
        // 【永久・不可誤改】更換連結絕不刪逐字稿、摘要與綁定的聲音檔（杜杜龍 2026-12-17 回報換網址後全部不見）：
        // 逐字稿紀錄原封不動、影片長度保留；舊影片綁定的聲音檔（yt_audio_files）同時登記到新影片編號，背景播放照樣接得上。
        const oldYt = youtubeId(it.url ?? ""), newYt = youtubeId(u.href);
        await ctx.db.batch([
          ctx.db.prepare("UPDATE locker_items SET url = ? WHERE id = ?").bind(u.href.slice(0, 2000), it.id),
          ...(oldYt && newYt && oldYt !== newYt ? [ctx.db.prepare("INSERT OR IGNORE INTO yt_audio_files (video_id, r2_key, bytes, seconds, mime, created_at, used_at) SELECT ?1, r2_key, bytes, seconds, mime, created_at, used_at FROM yt_audio_files WHERE video_id = ?2").bind(newYt, oldYt)] : []),
        ]);
        // 換了連結：預覽圖與站內播放資訊重新抓（抓不到新圖就留著舊圖）。
        await ctx.db.prepare("UPDATE locker_items SET embed_url = ?, preview_at = NULL WHERE id = ?").bind(gj ? gjEmbedUrl(gj.id) : null, it.id).run();
        // 換了網址，類型重新判斷（兩邊同一套；手動改過的不動；core/link-type.ts）。
        await ctx.db.batch(linkStartStmts(ctx.db, it.id, u.href));
        await ctx.env.JOBS?.send({ type: "link-type" }, { delaySeconds: 3 }).catch(() => undefined);
        // 換成視頻號：一樣自動下載成影片；換成別的網址：之前的下載狀態清掉。
        await ctx.db.prepare("UPDATE locker_items SET grab = '', grab_note = '' WHERE id = ?").bind(it.id).run();
        if (!(await grabSph(ctx, it.id)) && ctx.defer) ctx.defer(fillLinkPreview(ctx.env, it.id).catch(() => undefined));
        return { ok: true };
      }
      const src = (await itemRow(ctx, str(b.fromId, 60))) ?? fail(404, "not_found", "找不到新上傳的檔案，請再試一次");
      if (src.owner_sub !== it.owner_sub || src.id === it.id || src.kind === "link" || !src.r2_key) fail(400, "invalid_request", "不能用這個檔案更換");
      // 檔名：保留原本的名稱，副檔名跟著新檔案（檔案類型靠副檔名判斷怎麼打開）。
      const ext = /\.[A-Za-z0-9]{1,5}$/.exec(src.name)?.[0] ?? "";
      const name = `${it.name.replace(/\.[A-Za-z0-9]{1,5}$/, "")}${ext}`;
      const audio = await ctx.db.prepare("SELECT r2_key FROM locker_transcript_audio WHERE item_id = ? AND len = 0").bind(it.id).all<{ r2_key: string }>().catch(() => ({ results: [] as { r2_key: string }[] }));
      // 新檔案的本體在底層檔案庫時 blob_hash 一起帶過來（同一批寫入：先刪新上傳的那一列、再把這一列指過去，那份內容的使用次數不會掉到 0）。
      await ctx.db.batch([
        ctx.db.prepare("DELETE FROM locker_items WHERE id = ?").bind(src.id),
        ctx.db
          .prepare("UPDATE locker_items SET kind = ?2, name = ?3, r2_key = ?4, thumb_key = ?5, mime = ?6, bytes = ?7, bytes_before = ?8, width = ?9, height = ?10, duration_sec = ?11, compress = ?12, ocr_text = '', content_hash = NULL, body = CASE WHEN src_meta = '' THEN '' ELSE body END, blob_hash = ?13 WHERE id = ?1")
          .bind(it.id, src.kind, name, src.r2_key, src.thumb_key, src.mime, src.bytes, src.bytes_before, src.width, src.height, src.duration_sec, src.compress, src.blob_hash ?? null),
      ]);
      // 舊檔案與它還沒轉完的聲音小段從儲存空間刪掉（這是主人自己按的更換）。底層檔案庫裡的（blob/ 開頭）絕不直接刪：放掉就好，沒有別人在用才會真的刪。
      if (ctx.env.MEDIA) for (const k of [it.r2_key, it.thumb_key, ...audio.results.map((a) => a.r2_key)]) if (k && k !== src.r2_key && k !== src.thumb_key && !k.startsWith("yt-audio/") && !k.startsWith("blob/")) await ctx.env.MEDIA.delete(k).catch(() => undefined);
      if (it.blob_hash && it.blob_hash !== src.blob_hash) await releaseBlob(ctx.env, ctx.db, it.blob_hash);
      return { ok: true };
    },
  ],
  [
    "DELETE",
    /^\/locker\/items\/([\w-]+)$/,
    async (ctx, [id]) => {
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (it.owner_sub === FM_OWNER) {
        // 檔案總管：刪除＝丟進回收桶（30 天內可還原）。
        const s = await requireFileManager(ctx);
        await trashFiles(ctx.db, [it.id], { sub: s.sub, name: s.name });
        return { ok: true, trashed: true };
      }
      // 雲頻道也一樣先進回收桶，30 天內可以救回（杜杜龍 2026-12-20 共用回收桶；LINE 上的「復原」與刪帳號才是立刻刪）。
      const { s } = await requireLockerEdit(ctx, it.owner_sub);
      await trashFiles(ctx.db, [it.id], { sub: s.sub, name: s.name }, it.owner_sub);
      return { ok: true, trashed: true };
    },
  ],
  [
    "PUT",
    /^\/locker\/items\/([\w-]+)\/thumb$/,
    async (ctx, [id]) => {
      // 補上影片的預覽圖（瀏覽器擷取的第一格，JPEG）。
      const it = (await itemRow(ctx, id!)) ?? fail(404, "not_found", "找不到這個檔案");
      if (it.owner_sub === FM_OWNER) await requireFileManager(ctx);
      else await requireLockerEdit(ctx, it.owner_sub);
      const bucket = ctx.env.MEDIA ?? fail(503, "not_configured", "尚未設定檔案儲存空間");
      const data = await ctx.req.arrayBuffer();
      const b = new Uint8Array(data);
      if (!(b.length > 12 && b[0] === 0xff && b[1] === 0xd8) || data.byteLength > 2 * 1024 * 1024) fail(400, "invalid_request", "預覽圖要是 2MB 以內的 JPEG");
      // 存在底層檔案庫的檔案：縮圖跟著內容走（同一份內容共用一張，不算進任何人的空間）。
      // 會員雲頻道的檔案：同一份內容可能別人（或檔案總管）也在用，已經有縮圖就不換（不讓一個人改到大家的縮圖）；檔案總管由管理員決定，可以換。
      if (it.blob_hash && it.owner_sub !== FM_OWNER && (await blobRow(ctx.db, it.blob_hash))?.thumb_key) return { ok: true };
      // auto=1＝瀏覽器自動做的小縮圖：雲端瀏覽器已經照原本排版做好封面（core/doc-cover.ts）就不蓋掉。
      if (it.blob_hash && ctx.url.searchParams.get("auto") === "1" && (await ctx.db.prepare("SELECT cover_srv FROM file_blobs WHERE hash = ?").bind(it.blob_hash).first<{ cover_srv: number }>())?.cover_srv === 1) return { ok: true };
      if (it.blob_hash) return (await setBlobThumb(ctx.env, ctx.db, it.blob_hash, data)), { ok: true };
      // 換封面一律用新檔名（freshThumbKey）：舊網址被快取住，同檔名蓋掉大家還是看到舊圖。
      const key = freshThumbKey(it.thumb_key ?? `${(it.r2_key ?? `locker/${it.owner_sub}/${it.id}`).replace(/\.[^./]+$/, "")}.t.jpg`);
      const old = it.thumb_key ? ((await bucket.head(it.thumb_key))?.size ?? 0) : 0;
      await bucket.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
      await ctx.db.prepare("UPDATE locker_items SET thumb_key = ?, bytes = MAX(0, bytes - ? + ?) WHERE id = ?").bind(key, old, data.byteLength, it.id).run();
      if (it.thumb_key && it.thumb_key !== key && it.thumb_key.startsWith("locker/")) await bucket.delete(it.thumb_key).catch(() => undefined);
      return { ok: true };
    },
  ],
  [
    "GET",
    /^\/locker\/raw$/,
    async (ctx) => {
      // 檔案本體（照片、影片、縮圖、下載）：網址要有伺服器簽的名（發網址時已確認權限）。支援分段讀取（影片拖曳進度條、續傳）。
      const key = await verifyRawUrl(ctx.env, ctx.url);
      const bucket = ctx.env.MEDIA;
      if (!key || !bucket) return new Response("Not found", { status: 404 });
      // 只讀一次雲端儲存（杜杜龍 2026-12-13 優化讀取速度：原本先問檔案資訊再讀內容，每張圖兩趟）：有分段就直接讀那一段，檔案資訊跟著內容回來。
      const m = /^bytes=(\d*)-(\d*)$/.exec(ctx.req.headers.get("range") ?? "");
      const ranged = !!m && !!(m[1] || m[2]);
      const want: R2Range | undefined = !ranged ? undefined : m![1] ? (m![2] ? { offset: Number(m![1]), length: Math.max(1, Number(m![2]) - Number(m![1]) + 1) } : { offset: Number(m![1]) }) : { suffix: Number(m![2]) };
      // 縮圖放機房快取（杜杜龍 2026-12-15 進 Line儲存櫃比其他相簿慢）：網址本身含簽名，拿得到網址的人本來就看得到；只放小縮圖。
      const thumbCache = !ranged && /\.t\.jpg$/.test(key) ? edgeCacheOf() : null;
      const cacheKey = thumbCache ? new Request(`${ctx.url.origin}/__locker_thumb/${encodeURIComponent(key)}?e=${ctx.url.searchParams.get("e") ?? ""}&v=${ctx.url.searchParams.get("v") ?? ""}`) : null;
      if (thumbCache && cacheKey) {
        const hit = await thumbCache.match(cacheKey).catch(() => undefined);
        if (hit) return new Response(hit.body, { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" } });
      }
      let obj: R2ObjectBody | null;
      try {
        obj = await bucket.get(key, want ? { range: want } : undefined);
      } catch {
        // 分段超出檔案大小（雲端儲存會拒絕）：回 416。
        const head = await bucket.head(key);
        if (!head) return new Response("Not found", { status: 404 });
        return new Response(null, { status: 416, headers: { "accept-ranges": "bytes", "content-range": `bytes */${head.size}` } });
      }
      if (!obj) return new Response("Not found", { status: 404 });
      const stored = obj.httpMetadata?.contentType ?? "";
      // 只有照片、影片、聲音可以直接在頁面上顯示；其他類型（含 HTML、SVG）一律當成下載，不讓瀏覽器執行，避免有人上傳帶程式碼的檔案。
      const inline = /^(image\/(jpeg|png|webp|avif|gif)|video\/(mp4|webm|quicktime)|audio\/(mp4|mpeg|aac|x-m4a|ogg|wav))$/.test(stored);
      const dl = ctx.url.searchParams.get("dl") === "1" || !inline;
      // 下載次數（檔案總管的檔案；只算明確按下載的、從頭開始的那一次請求，續傳的後面幾段不重複算）。
      if (ctx.url.searchParams.get("dl") === "1" && key.startsWith("blob/") && !/\.t\.jpg$/.test(key) && (!ranged || m?.[1] === "0")) {
        const count = bumpDownload(ctx.db, key);
        if (ctx.defer) ctx.defer(count);
      }
      const name = (ctx.url.searchParams.get("n") ?? "").replace(/[\r\n"]/g, "").slice(0, 200) || key.split("/").pop()!;
      const base: Record<string, string> = {
        "content-type": inline ? stored : "application/octet-stream",
        "accept-ranges": "bytes",
        "cache-control": "private, max-age=86400",
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
        ...(dl ? { "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } : {}),
      };
      const size = obj.size;
      if (ranged) {
        const r = (obj.range ?? want) as { offset?: number; length?: number; suffix?: number } | undefined; // 雲端儲存回報實際讀到的範圍（沒回報就用要求的範圍）
        const start = r?.suffix !== undefined ? Math.max(0, size - r.suffix) : (r?.offset ?? 0);
        const len = r?.suffix !== undefined ? size - start : (r?.length ?? size - start);
        const end = Math.min(size - 1, start + len - 1);
        if (!(start <= end) || start >= size) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${size}` } });
        return new Response(obj.body, { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
      }
      if (thumbCache && cacheKey && size <= 2 * 1024 * 1024) {
        const buf = await new Response(obj.body).arrayBuffer();
        const put = thumbCache.put(cacheKey, new Response(buf, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=172800" } })).catch(() => undefined);
        if (ctx.defer) ctx.defer(put);
        else await put;
        return new Response(buf, { headers: { ...base, "content-length": String(size) } });
      }
      return new Response(obj.body, { headers: { ...base, "content-length": String(size) } });
    },
  ],
  // ---------- 後台：LINE 自動回覆文字（杜杜龍 2026-12-12）----------
  ["GET", /^\/admin\/locker\/line-replies$/, async (ctx): Promise<LineRepliesView> => (requireSuperAdmin(ctx), { custom: await loadCustomReplies(ctx.db), defs: LINE_REPLY_DEFS, rules: LINE_REPLY_RULES })],
  [
    "PUT",
    /^\/admin\/locker\/line-replies$/,
    async (ctx): Promise<LineRepliesView> => {
      requireSuperAdmin(ctx);
      const body = await readJson<{ custom?: unknown }>(ctx.req);
      return { custom: await saveReplies(ctx.db, body.custom), defs: LINE_REPLY_DEFS, rules: LINE_REPLY_RULES };
    },
  ],
  // ---------- 後台：LINE 聊天室下方選單狀態（杜杜龍 2026-12-16；設定 › LINE 收回設定） ----------
  ["GET", /^\/admin\/line-menu$/, async (ctx): Promise<LineMenuStatus> => (requireSuperAdmin(ctx), menuStatus(await menuState(ctx.db)))],
  ["POST", /^\/admin\/line-menu$/, async (ctx): Promise<LineMenuStatus> => (requireSuperAdmin(ctx), await forceMenu(ctx.db), menuStatus(await menuState(ctx.db)))],
  // ---------- 後台：每位會員的空間統計 ----------
  [
    "GET",
    /^\/admin\/locker\/stats$/,
    async (ctx): Promise<LockerStats> => {
      requireSuperAdmin(ctx);
      const [lockers, items, members, binds, inbox] = await Promise.all([
        ctx.db.prepare("SELECT * FROM lockers").all<LockerRow>(),
        ctx.db.prepare("SELECT owner_sub AS o, kind, COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b, COALESCE(SUM(CASE WHEN bytes_before > bytes THEN bytes_before - bytes ELSE 0 END), 0) AS saved, SUM(compress = 'pending') AS pend, MAX(created_at) AS last FROM locker_items GROUP BY owner_sub, kind").all<{ o: string; kind: LockerKind; n: number; b: number; saved: number; pend: number | null; last: string | null }>(),
        ctx.db.prepare("SELECT owner_sub AS o, COUNT(*) AS n FROM locker_members GROUP BY owner_sub").all<{ o: string; n: number }>(),
        ctx.db.prepare("SELECT DISTINCT member_sub AS s FROM line_binds").all<{ s: string }>(),
        ctx.db.prepare("SELECT SUM(status IN ('pending', 'work')) AS pending, SUM(status = 'fail') AS fail FROM line_inbox").first<{ pending: number | null; fail: number | null }>(),
      ]);
      const bound = new Set(binds.results.map((b) => b.s));
      const mem = new Map(members.results.map((m) => [m.o, m.n]));
      const notes = new Map((await ctx.db.prepare("SELECT member_sub AS s, note FROM locker_quota_overrides").all<{ s: string; note: string }>().catch(() => ({ results: [] as { s: string; note: string }[] }))).results.map((x) => [x.s, x.note]));
      const quotas = new Map(await Promise.all(lockers.results.map(async (l) => [l.owner_sub, await quotaFor(ctx.env, ctx.db, l.owner_sub).catch(() => null)] as const)));
      const rows = lockers.results.map((l) => {
        const mineItems = items.results.filter((x) => x.o === l.owner_sub);
        const counts = Object.fromEntries(LOCKER_KINDS.map((k) => [k, mineItems.find((x) => x.kind === k)?.n ?? 0])) as Record<LockerKind, number>;
        return {
          ownerSub: l.owner_sub,
          ownerName: l.owner_name,
          centerLabel: l.center_label,
          visibility: l.visibility,
          bytes: mineItems.reduce((n, x) => n + x.b, 0),
          saved: mineItems.reduce((n, x) => n + x.saved, 0),
          counts,
          members: mem.get(l.owner_sub) ?? 0,
          lineBound: bound.has(l.owner_sub),
          quotaGb: quotas.get(l.owner_sub)?.gb,
          quotaSource: quotas.get(l.owner_sub)?.source,
          ...(notes.get(l.owner_sub) ? { quotaNote: notes.get(l.owner_sub) } : {}),
          lastAt: mineItems.reduce<string | null>((a, x) => (x.last && (!a || x.last > a) ? x.last : a), null),
        };
      });
      rows.sort((a, b) => b.bytes - a.bytes || a.ownerName.localeCompare(b.ownerName, "zh-Hant"));
      return { configured: lineConfigured(ctx.env), rows, totalBytes: rows.reduce((n, r) => n + r.bytes, 0), inbox: { pending: inbox?.pending ?? 0, fail: inbox?.fail ?? 0 } };
    },
  ],
];
// 給綁定頁、測試用。
export { accessMany, bindLink };
