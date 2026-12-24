import { markErrorText } from "@/lib/error-text";
import { afterFirstFeed } from "@/lib/first-feed";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { UPGRADING_HINT, UPGRADING_MSG, UPGRADING_TITLE, networkFailMessage, type ApiError } from "../../../launch/src/contract";
export { classifyLink, parseHttpsUrl } from "../../../launch/src/links";
export { isVideoLink } from "../../../launch/src/link-rules";
export { CENTER_TAB_KEYS, CENTER_TAB_DEFAULT_LABEL, DEFAULT_CENTER_TABS, HQ_HIDDEN_CENTER_TABS, HQ_TRAFFIC_TAB, centerTabsFor, normalizeCenterTabs } from "../../../launch/src/contract";
export { SYNC_DAY_OPTIONS, WEEKDAY_NAMES, syncDaysLabel } from "../../../launch/src/contract";
export { NO_LEGAL_NAME } from "../../../launch/src/contract";
export * from "../../../launch/src/contract/files";
export * from "../../../launch/src/contract/storage";
export * from "../../../launch/src/contract/space";
export * from "../../../launch/src/contract/reels";
export * from "../../../launch/src/contract/outside-video";
export * from "../../../launch/src/contract/ganjing";
export * from "../../../launch/src/contract/owner-watch";
export * from "../../../launch/src/contract/reel-rec";
export * from "../../../launch/src/contract/monthly-report";
export * from "../../../launch/src/contract/reel-stats";
export * from "../../../launch/src/contract/skins";
export * from "../../../launch/src/contract/device";
export { FEATURE_FLAGS, FEATURE_FLAG_MODES, type FeatureFlagMode, type FeatureFlagRow } from "../../../launch/src/contract";
export { GLOSSARY_KIND_LABEL, GLOSSARY_KINDS, type GlossaryEntry, type GlossaryKind } from "../../../launch/src/contract";
export { type TrEdit, type TrTerm } from "../../../launch/src/contract";
export { CHAT_BC_ALL, CHAT_BC_DUTIES, CHAT_BC_IDENTS, CHAT_BC_PARTS_MAX, type ChatBroadcastPart, CHAT_MEMBER_CODE_RE, CHAT_PIN_MAX, CHAT_REL, CHAT_SECRETARY, CHAT_SECRETARY_BOX_NAME, CHAT_TAG_TABS, type ChatTagTab, CHAT_SECRETARY_NAME, CHAT_TAB_LABEL, CHAT_TABS, CHAT_TEXT_MAX, chatAddUrl, chatCodeOf, type ChatBadge, type ChatBroadcastAccess, type ChatBroadcastInfo, type ChatFoundPerson, type ChatSearch, type ChatSearchHit, type ChatBroadcastRow, type ChatConv, type ChatFile, type ChatFilter, type ChatFriends, type ChatHome, type ChatLinkOg, type ChatMsg, type ChatPerson, type ChatRoom, type ChatSecretaryInfo, type ChatSecretaries, type ChatTab } from "../../../launch/src/contract";
export { isLockerAudio, lockerYoutubeId, youtubeThumbUrl, LOCKER_AUDIO_LABEL, LOCKER_TERMS_VERSION } from "../../../launch/src/contract";
export { cleanLockerRule, LOCKER_DEFAULT_KINDS, LOCKER_LEVEL_EMOJI, LOCKER_PRESET_EMOJI, lockerRuleEmpty, lockerRuleText, LOCKER_RULE_MAX_CENTERS, LOCKER_RULE_MAX_PEOPLE, applyLockerLevelTitles, lockerLevelDefaultTitle, LOCKER_LEVELS, LOCKER_LEVEL_DEFAULT, LOCKER_LEVEL_LABEL, FOUNDER_LOCKER_LEVEL, LOCKER_LEVEL_MAX, LOCKER_NAME, LOCKER_KINDS, LOCKER_KIND_LABEL, LOCKER_SEARCH_SCOPE_LABEL, LOCKER_VIS, LOCKER_VIS_LABEL, LOCKER_FOLDER_NAME_MAX, LOCKER_ITEM_NAME_MAX } from "../../../launch/src/contract";
export type { LineRepliesView, LineReplyKey } from "../../../launch/src/contract";
export type { LineBindRow } from "../../../launch/src/contract";
export { DEFAULT_CONTENT_GATE, GATE_GUEST_TEXT, GATE_MEMBER_TEXT, type ContentGate } from "../../../launch/src/contract";
export type { AlbumResolved } from "../../../launch/src/contract";
export type { ShareParts, ShareSharer, ShareMedia, ShareTypeKey } from "../../../launch/src/contract";
export { CARD_INTRO_MAX, CARD_LINKS_MAX, CARD_LINK_LABEL_MAX, CARD_PICK_MAX } from "../../../launch/src/contract";
export type { MemberCard, MemberCardLink, MemberCardMine, MemberCardView } from "../../../launch/src/contract";
export type { LockerTranscript, TranscribeQuota, TranscribeOverride, TranscriptStatus } from "../../../launch/src/contract";
export { normalizeLockerMenuOrder } from "../../../launch/src/contract";
export { GUARD_PAGE, GUARD_WAIT_TEXT, type GuardStatus } from "../../../launch/src/contract";
export { AI_CAP_DEFAULT, AI_CAP_MAX, AI_FREE_DAILY, AI_NEURONS_PER_MINUTE, AI_WAIT_TEXT, capExtraUsd, moneyText, type AiGrant, type AiQuotaView, type AiQuote } from "../../../launch/src/contract";
export { TRANSCRIBE_TIER_MAX, DEFAULT_YT_AUDIO, YT_AUDIO_COST, YT_PROVIDERS, ytProviderLabel, DEFAULT_MEDIA_TR } from "../../../launch/src/contract";
export type { TrAudioStats, YtAudioSettings, YtAudioStatus, YtAudioTest } from "../../../launch/src/contract";
export type { CaptionCue, LessonCaptions, MediaTrCourse, MediaTrList, MediaTrOverview, MediaTrSettings, MediaTrSource, MediaTrText } from "../../../launch/src/contract";
export type { ReviewLogItem, LockerRule, LockerDefaultKind, LockerDefaults, LockerLevel, LockerSearch, LockerSearchHit, LockerSearchScope, LockerKind, LockerVisibility, LockerItem, FileFacts, FileOrigin, LockerFolder, LockerInfo, LockerView, LockerItemPage, LockerByCode, LockerMine, LockerMember, LockerStats, LockerStatRow, LineMenuStatus, LineWaitView } from "../../../launch/src/contract";
export type { RegStats, ReviewerRules, ReviewerRuleKind, NameMergePage, NameMergeSuggestion, AliasMergeResult } from "../../../launch/src/contract";
export type { CenterTabKey, CenterTabSetting } from "../../../launch/src/contract";
export { NOTICE_GROUPS, NOTICE_TYPES, NOTICE_COMMENT_TYPES, isCommentNotice, EMAIL_MODES, RING_MODES, CONFIRM_METHODS, REPORT_TO_CONFIRM } from "../../../launch/src/contract";
export { albumGroupPhotos, albumPhotosUnder, AUTO_FRAME_OFFSET, autoFrameSecond, FRAME_CRON, FRAME_RETRY_HOURS, type CoverRulesStatus, type CoverRuleFailed } from "../../../launch/src/contract";
export { COVER_AI_MODELS, COVER_AI_WEIGHT_LABELS, DEFAULT_COVER_AI, type CoverAiCand, type CoverAiPick, type CoverAiSettings, type CoverAiStatus, type CoverAiWeights } from "../../../launch/src/contract";
export { reelShareMessage, LIST_COVER_COLORS, SERIES_APPLY_GROUPS, THUMB_WIDTH_CHOICES, THUMB_AVATAR_WIDTH, ZONES, VIEW_SCOPES, VIEW_SCOPE_LABEL, PAYMENT_METHODS, KEYWORD_INFO, ACHIEVEMENT_TYPES, ACHIEVEMENT_CATEGORIES, ACH_VERBS, ACH_TIMES, ACH_UNITS, ACH_ICON_POOL, achTypeOf, achRecipeOf, achDefaultIcon, isImageIcon, textCoverLines, UNCATEGORIZED, FEATURES, applicantLabel, reviewerInviteMessage, REVIEW_ROLES, REVIEW_ROLE_LABEL, DEFAULT_APP_SETTINGS, DEFAULT_SHARE_SETTINGS, DEFAULT_UI_CONFIG, shareMessage, centerShareMessage, lessonShareLine, lessonShareMessage, shareTitleLine, shareSeries, shareTypeLead, shareDurationText, lessonShareMedia, lockerShareMedia, SHARE_TYPE_KEYS, SHARE_TYPE_RULES, DUTY_LABELS, HQ_UNIT, REVIEW_REASONS, RIBBON_INFO, RIBBON_KEYS, RIBBON_PALETTE, SORT_GROUP_INFO, SORT_GROUPS, STATS_ROLE_OPTIONS } from "../../../launch/src/contract";
import { centralToken, hasCentralSession, loginPending, refresh as refreshCentral } from "./central";

export type {
  MuxStats,
  PersonCard,
  SharerPhoto,
  SharerPhotoItem,
  RibbonColor,
  RibbonKey,
  SortGroup,
  StatBlock,
  ThumbSettings,
  UiConfig,
  Achievement,
  AchievementType,
  AchTime,
  AchievementCategory,
  AdminAchievement,
  AppConfig,
  Attachment,
  ClientPlatform,
  CourseComment,
  KeywordItem,
  PaymentMethodKey,
  PaymentReport,
  PayInfo,
  GroupPayInfo,
  ConfirmMethod,
  ReconcileReport,
  ReconcileRow,
  ReconcileSum,
  KeywordKind,
  KeywordLists,
  CourseDeleteImpact,
  CourseDetail,
  CourseCan,
  CourseEditor,
  CourseRights,
  CenterArt,
  SeriesArt,
  SeriesSetting,
  ListUrlItem,
  ListType,
  EditorCandidate,
  Duty,
  OrderEvent,
  ReviewAction,
  ReviewGroup,
  ReviewDesk,
  RegistrationReport,
  ReportBy,
  ReportRow,
  ReviewRole,
  ReviewReason,
  CourseSummary,
  InviteInfo,
  SeriesApplyPlan,
  SeriesApplyResult,
  SeriesRosterPlan,
  Roster,
  RosterRow,
  Subscribers,
  SubscriberRow,
  Lesson,
  MediaType,
  Member,
  MuxAsset,
  MuxAssetPage,
  Notice,
  NoticeType,
  NoticePulse,
  NoticeHealth,
  PushDevice,
  PushTestResult,
  RingMode,
  EmailMode,
  NoticeGroup,
  NoticeLogItem,
  MyTasks,
  HomeworkNotices,
  NoticeCategory,
  CentralReview,
  CentralReviews,
  StaffMember,
  CoverMediaItem,
  AlbumFolder,
  AlbumGroup,
  AlbumsResponse,
  AlbumInfo,
  AlbumSubfolder,
  AlbumSubfolders,
  RecipeCard,
  RecipeCategory,
  RecipeDetail,
  RecipesResponse,
  AlbumPermissions,
  CoverMediaKind,
  CoverScope,
  StaffRole,
  StaffSearch,
  AssistGroup,
  Couple,
  CoupleAwardMismatch,
  CoupleSaveResult,
  CouplesPage,
  CoupleSuggestion,
  CoupleSuggestionsPage,
  CouplePeopleItem,
  AssistGroupsPage,
  AssistGroupType,
  AssistHelper,
  AssistMe,
  AssistMember,
  AssistMemberDetail,
  AssistMembersPage,
  AssistMembersAll,
  MemberInfoRow,
  AssistScope,
  AssistScopeType,
  BrandCover,
  BrandLogo,
  NotificationSettings,
  Order,
  OrderStatus,
  Playback,
  Rank,
  ViewScope,
  Zone,
} from "../../../launch/src/contract";

/** Web 與網站同網域；App 連正式網域。開發時可用 EXPO_PUBLIC_API_BASE 指向本機 Worker。 */
const API_BASE = process.env.EXPO_PUBLIC_API_BASE ?? (Platform.OS === "web" ? "" : "https://learn.hglobal1985.com");
/** 模擬會員（內部測試）的 token；中央會員的 token 由 central.ts 管理。 */
const TOKEN_KEY = "hglobal:learn:session-token";

let token: string | null = null;

/**
 * 檢視身份（杜杜龍 2026-12-12，只有超級管理員）：設定後每個請求帶 x-view-as，伺服器改用那位會員的身份回資料（只能看）。
 * 只記在這個分頁（網頁 sessionStorage）：關掉分頁或重新開 App 就自動結束，不會一直停在別人的身份。
 */
const VIEW_AS_KEY = "hglobal:learn:view-as";
let viewAs: string | null = (() => {
  try {
    return (globalThis as { sessionStorage?: Storage }).sessionStorage?.getItem(VIEW_AS_KEY) ?? null;
  } catch {
    return null;
  }
})();
export const viewAsSub = () => viewAs;
/**
 * 檢視身份選「訪客」（杜杜龍 2026-12-16）：不帶登入憑證、改用訪客編號送出請求，看到的就是沒登入的人看到的畫面。
 * 憑證本身完全不動（登入永久維持），按「結束檢視」立刻回到本人；只能看，任何寫入在送出前就擋下。
 */
export const GUEST_VIEW = "guest";
export const guestViewing = () => viewAs === GUEST_VIEW;
const GUEST_VIEW_READONLY = "目前是用「訪客」身份檢視，只能看、不能修改。要操作請先按上方的「結束檢視」。";
export function setViewAs(sub: string | null): void {
  viewAs = sub;
  try {
    const ss = (globalThis as { sessionStorage?: Storage }).sessionStorage;
    if (sub) ss?.setItem(VIEW_AS_KEY, sub);
    else ss?.removeItem(VIEW_AS_KEY);
  } catch {
    // 不能存也沒關係：只是重新整理後會回到本人
  }
  clearApiCache();
}

/** 把 API 回傳的相對路徑（例如 /media/x.mp4）轉成完整網址；Web 版維持同網域相對路徑。 */
export function resolveUrl(url: string): string {
  return /^https?:\/\//.test(url) ? url : `${API_BASE}${url}`;
}

let tokenInit: Promise<unknown> | null = null;
export async function loadToken(): Promise<string | null> {
  token = await AsyncStorage.getItem(TOKEN_KEY).catch(() => null);
  return token;
}
export async function saveToken(value: string | null): Promise<void> {
  token = value;
  clearApiCache();
  if (value) await AsyncStorage.setItem(TOKEN_KEY, value).catch(() => undefined);
  else await AsyncStorage.removeItem(TOKEN_KEY).catch(() => undefined);
}

/**
 * 訪客編號（杜杜龍 2026-12-10：留言板全面開放訪客留言）：沒登入的人第一次連線時產生一組隨機編號存在這台裝置，
 * 沒登入的請求都帶 x-guest-id，伺服器靠它認出「這是我自己的留言」（可以編輯、刪除），不含任何個人資料。
 */
const GUEST_KEY = "hglobal:learn:guest-id";
let guestId: string | null = null;
async function loadGuestId(): Promise<string> {
  if (guestId) return guestId;
  let id = await AsyncStorage.getItem(GUEST_KEY).catch(() => null);
  if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
    const rnd = () => Math.random().toString(36).slice(2, 10);
    id = (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${rnd()}-${rnd()}-${rnd()}`).replace(/[^A-Za-z0-9-]/g, "");
    await AsyncStorage.setItem(GUEST_KEY, id).catch(() => undefined);
  }
  return (guestId = id);
}

export class RequestError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    markErrorText(message);
  }
}

/** 上傳檔案並回報進度 0～100（網頁版用 XMLHttpRequest，fetch 拿不到上傳進度）。 */
/** 伺服器暫時回不出正常結果（部署更新、系統忙碌…）時，全站統一顯示的白話提示「網站正在升級中，請3分鐘後再試」（杜杜龍 2026-12-07 定稿；唯一一份在 packages/server-shared/src/upgrading.ts）。畫面用 UpgradingView／ErrorView。 */
export { UPGRADING_MSG, UPGRADING_TITLE, UPGRADING_HINT };

/** 使用者按 ✕ 取消上傳時的錯誤訊息（呼叫端看到這個就不必再跳錯誤提示）。 */
export const UPLOAD_CANCELLED = "已取消上傳";

export async function apiUpload<T>(method: "POST" | "PUT", path: string, body: Blob, onProgress: (pct: number) => void, /** 按 ✕ 取消上傳用。 */ signal?: AbortSignal, retried = false): Promise<T> {
  await (tokenInit ??= loadToken());
  if (guestViewing()) throw new RequestError(403, "view_as_readonly", GUEST_VIEW_READONLY);
  const central = token ? null : await centralToken();
  const bearer = token ?? central;
  if (!bearer && loginPending()) throw identityBusy();
  const done = await new Promise<{ status: number; text: string; wait: string | null }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API_BASE}/api/v2${path}`);
    xhr.setRequestHeader("x-client-platform", "web");
    xhr.setRequestHeader("content-type", "application/octet-stream");
    if (bearer) xhr.setRequestHeader("authorization", `Bearer ${bearer}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && e.total > 0 && onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
    xhr.onerror = () => reject(new RequestError(0, "network", networkFailMessage()));
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText, wait: xhr.getResponseHeader("retry-after") });
    xhr.onabort = () => reject(new RequestError(0, "aborted", UPLOAD_CANCELLED));
    if (signal?.aborted) return reject(new RequestError(0, "aborted", UPLOAD_CANCELLED));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
  if (done.status === 401 && central && !retried && (await refreshCentral())) return apiUpload<T>(method, path, body, onProgress, signal, true);
  let data: (T & ApiError) | null = null;
  try {
    data = JSON.parse(done.text) as T & ApiError;
  } catch {
    data = null;
  }
  if (data?.error?.code === "identity_busy" && !retried) return waitBusy(done.wait).then(() => apiUpload<T>(method, path, body, onProgress, signal, true));
  if (done.status < 200 || done.status >= 300) throw new RequestError(done.status, data?.error?.code ?? "http_error", data?.error?.message ?? UPGRADING_MSG);
  return data as T;
}

/** 登入還在、只是這一刻確認不了身分（會員中心沒有回答）：和伺服器回的「請稍後再試」同一種錯誤。 */
const identityBusy = () => new RequestError(503, "identity_busy", UPGRADING_MSG);
/** 不看登入身分的公開資料（和 apps/launch/src/api.ts 的 NO_SESSION 對應）：換不到登入憑證時照樣可以抓。 */
const PUBLIC_GET = /^\/(quotes\/random|config|version|ui-config|ranks|series-settings|series-art|brands|categories|search-settings|search-synonyms|center-art|short-links)([/?]|$)/;
/** 伺服器說「請稍後再試」時等多久再自動送一次：照 Retry-After，最少 1.2 秒、最多 5 秒。 */
const waitBusy = (header: string | null) => new Promise((r) => setTimeout(r, Math.min(5000, Math.max(1200, (Number(header) || 0) * 1000))));
/** 重問過還是不完整（會員中心還沒好）：這個時間以前先不再重問，免得每個畫面都多等 2 秒。 */
let unsureUntil = 0;

export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, retried = false): Promise<T> {
  const raw = typeof Blob !== "undefined" && body instanceof Blob;
  const headers: Record<string, string> = { "x-client-platform": Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web" };
  await (tokenInit ??= loadToken()); // 第一個請求前先讀好測試登入憑證（開機預先抓資料時才不會漏帶）
  const guest = guestViewing();
  if (guest && method !== "GET") throw new RequestError(403, "view_as_readonly", GUEST_VIEW_READONLY);
  const central = token || guest ? null : await centralToken();
  const bearer = guest ? null : (token ?? central);
  // 有登入但換不到憑證（會員中心沒有回答）：不可以用訪客身分去問，會把會員的畫面換成訪客的（串接指令 2026-12-23.1）。
  if (!bearer && !guest && loginPending() && !(method === "GET" && PUBLIC_GET.test(path))) throw identityBusy();
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  else headers["x-guest-id"] = await loadGuestId();
  if (bearer && viewAs) headers["x-view-as"] = viewAs;
  if (body !== undefined) headers["content-type"] = raw ? "application/octet-stream" : "application/json";
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v2${path}`, { method, headers, body: body === undefined ? undefined : raw ? (body as Blob) : JSON.stringify(body) });
  } catch {
    // 連不上：裝置真的離線＝「請檢查網路」；否則多半是網站正在部署更新＝「網站正在升級中，請3分鐘後再試」（杜杜龍 2026-12-07）。
    throw new RequestError(0, "network", networkFailMessage());
  }
  // 中央 Access Token 過期：換發一次後重試。
  if (res.status === 401 && central && !retried) {
    if (await refreshCentral()) return api<T>(method, path, body, true);
    if (loginPending()) throw identityBusy();
    if (method === "GET" && !(await hasCentralSession())) return api<T>(method, path, body, true); // 登入真的失效了：公開內容照樣看得到
  }
  const data = (await res.json().catch(() => null)) as T | ApiError | null;
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    // 會員中心一瞬間沒回答、伺服器還沒動手就先擋下：等一下自動再送一次，不必讓使用者重按（杜杜龍 2026-12-23）
    if (err?.code === "identity_busy" && !retried) return waitBusy(res.headers.get("retry-after")).then(() => api<T>(method, path, body, true));
    throw new RequestError(res.status, err?.code ?? "http_error", err?.message ?? UPGRADING_MSG);
  }
  // 會員中心有一項沒回答、這份內容可能比他應有的少（例如少了管理按鈕）：隔 2 秒自動再問一次；再問失敗就用手上這份。
  if (method === "GET" && res.headers.get("x-identity-unsure")) {
    if (retried) unsureUntil = Date.now() + 30_000;
    else if (Date.now() > unsureUntil) return waitBusy(res.headers.get("x-identity-unsure")).then(() => api<T>(method, path, body, true)).catch(() => data as T);
  }
  return data as T;
}

/**
 * 讀取資料的記憶體快取（杜杜龍 2026-11-17：載入變慢）：
 * ① 同一時間同樣的 GET 只送一次（好幾個元件同時要同一份資料）；
 * ② 看過的資料先顯示、背景再更新（回到頁面不再從空白等起）；
 * ③ 登入／登出、換帳號時整份清掉，不會看到上一位的資料。
 */
const GET_CACHE = new Map<string, { data: unknown; at: number; json?: string }>();
const GET_INFLIGHT = new Map<string, { p: Promise<unknown>; at: number }>();
export const peekCache = <T>(path: string): T | undefined => GET_CACHE.get(path)?.data as T | undefined;
/**
 * 先放一份「上次看到的」資料進快取（杜杜龍 2026-12-16 儲存櫃要立即出現）：只在快取沒有時放，時間記成很久以前，
 * 所以畫面先用它顯示、同時一定會向伺服器重抓最新的。
 */
export function seedCache(path: string, data: unknown) {
  if (!GET_CACHE.has(path) && data !== undefined && data !== null) GET_CACHE.set(path, { data, at: 0 });
}
/**
 * 縮小 App 後被手機系統回收、回來重新開啟時（杜杜龍 2026-12-20）：把最近用過的資料存下來、開啟時先放回快取，
 * 畫面直接用上次的內容顯示（不出現讀取動畫），同時照常向伺服器抓最新的（時間記成很久以前）。見 lib/resume-snapshot.web.ts。
 */
export function dumpApiCache(budgetChars: number): [string, string][] {
  const out: [string, string][] = [];
  let used = 0;
  for (const [path, v] of [...GET_CACHE.entries()].reverse()) {
    let json = v.json;
    if (json === undefined) {
      try {
        json = JSON.stringify(v.data);
      } catch {
        continue;
      }
    }
    if (!json || used + json.length + path.length > budgetChars) continue;
    used += json.length + path.length;
    out.push([path, json]);
  }
  return out.reverse();
}
export function hydrateApiCache(entries: [string, string][]) {
  for (const [path, json] of entries) {
    if (GET_CACHE.has(path)) continue;
    try {
      GET_CACHE.set(path, { data: JSON.parse(json), at: 0, json });
    } catch {
      /* 壞掉的略過 */
    }
  }
}
export function clearApiCache() {
  GET_CACHE.clear();
  GET_INFLIGHT.clear();
}
/** 讀取並寫入快取；300 毫秒內同一路徑已在請求中就共用同一個請求（資料異動後的重新抓取不會用到舊的請求）。 */
export function cachedGet<T>(path: string, maxAgeMs = 0): Promise<T> {
  const hit = GET_CACHE.get(path);
  if (maxAgeMs && hit && Date.now() - hit.at < maxAgeMs) return Promise.resolve(hit.data as T);
  const run = GET_INFLIGHT.get(path);
  // 一般開頁面（maxAgeMs>0）：開機預先抓的請求還在跑就共用它（以前只共用 300 毫秒內的，頁面程式晚一點載入就會重抓一次，2026-11-21）；
  // 重新整理、資料異動後（maxAgeMs=0）只共用 300 毫秒內剛送出的，避免拿到異動前的舊資料。
  if (run && Date.now() - run.at < (maxAgeMs || 300)) return run.p as Promise<T>;
  const p = api<T>("GET", path).then((d) => {
    // 重新抓回來的內容跟手上的一模一樣：沿用原本的資料物件（杜杜龍 2026-12-04 健康檢查：以前每次背景更新都換一個新物件，
    // 整頁跟著重畫一次，手機切頁、播放時會卡）。內容有變才換新物件。
    let json: string | undefined;
    try {
      json = JSON.stringify(d);
    } catch {
      json = undefined;
    }
    const prev = GET_CACHE.get(path);
    const same = json !== undefined && prev?.json === json;
    const data = same ? (prev!.data as T) : d;
    GET_CACHE.delete(path); // 重新放到最後＝最近用過（超過上限時先丟最久沒用的）
    GET_CACHE.set(path, { data, at: Date.now(), json });
    if (GET_CACHE.size > 300) GET_CACHE.delete(GET_CACHE.keys().next().value!);
    return data;
  });
  const entry = { p, at: Date.now() };
  GET_INFLIGHT.set(path, entry);
  const done = () => GET_INFLIGHT.get(path) === entry && GET_INFLIGHT.delete(path);
  p.then(done, done);
  return p;
}
/** 開啟網站時先把首頁、寰宇大學會用到的公開資料抓起來（跟登入檢查同時進行，不必等登入完成才開始）。 */
export function prefetchCommon(pathname: string) {
  if (/^\/(course|admin|auth|learn|series|orders|settings)(\/|$)/.test(pathname)) return;
  const go = () => {
    for (const p of ["/courses", "/center-art", "/series-art", "/centers"]) cachedGet(p).catch(() => undefined);
  };
  // 打開首頁（短影音）用不到這些：等第一支影片動了再抓，不跟它搶網路和手機運算（杜杜龍 2026-12-23）。
  if (pathname === "/") void afterFirstFeed().then(go);
  else go();
}

/** 取得需要登入的圖片（例如 Mux 影片截圖）：回傳 Blob。只在 Web 使用。 */
export async function apiBlob(path: string): Promise<Blob> {
  const bearer = guestViewing() ? null : (token ?? (await centralToken()));
  const res = await fetch(`${API_BASE}/api/v2${path}`, { headers: { "x-client-platform": "web", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) } });
  if (!res.ok) throw new RequestError(res.status, "blob", "取得影片截圖失敗，請稍後再試");
  return res.blob();
}

/** 下載需要登入的檔案（例如 CSV 報表）；只在 Web 使用。 */
export async function download(path: string, fileName: string): Promise<void> {
  const bearer = guestViewing() ? null : (token ?? (await centralToken()));
  const res = await fetch(`${API_BASE}/api/v2${path}`, { headers: { "x-client-platform": "web", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) } });
  if (!res.ok) throw new RequestError(res.status, "download", "下載失敗，請稍後再試");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
