import * as Crypto from "expo-crypto";
import { UPGRADING_MSG, networkFailMessage } from "../../../launch/src/contract";
import * as WebBrowser from "expo-web-browser";
import { returnFromState, safePath, stateWithReturn } from "./login-state";
import { Platform } from "react-native";
import { CentralError, createTokenVault, isOutdated as sharedIsOutdated } from "@/lib/central-client";
import { memberOfToken, nativeSsoEnabled, readNativeSso, writeNativeSso } from "@/lib/sso-keychain";

/**
 * 中央會員登入（登入中繼，Google）。App 不持有密碼或 client secret。
 * Access Token：記憶體＋保存（App 用安全儲存、Web 用 localStorage，重開仍有效）；Refresh Token：App 用 SecureStore、Web 用 localStorage。
 * 杜杜龍 2026-11-21：「登入一次就永久通用，除非按登出」——網頁版以前存在 sessionStorage（關分頁、關瀏覽器、iPhone 主畫面 App 被系統關掉就登出），
 * 改存 localStorage；同一個瀏覽器的所有分頁共用同一份，換發時跨分頁加鎖（navigator.locks），避免兩個分頁拿同一張舊憑證去換，被會員中心判定盜用而整個作廢。
 */
export const CENTRAL_URL = "https://id.hglobal1985.com";
export const APP_ID = "learn";
export const ACCOUNT_URL = `${CENTRAL_URL}/my/edit`;
const WEB_RETURN = "https://learn.hglobal1985.com/auth/done";
const REFRESH_KEY = "hglobal.learn.refresh";
const ACCESS_KEY = "hglobal.learn.access";
const ACCESS_EXP_KEY = "hglobal.learn.access-expiry";
const PENDING_KEY = "hglobal.learn.pending";
/** 加入主畫面用的通行證暫存（杜杜龍 2026-12-19 iPhone 主畫面一直要重新登入）：網頁開頭的小程式（embed-static.mjs 的 hg-mf）讀這個鍵。鍵名不可改。 */
const INSTALL_KEY = "hglobal.learn.install-pass";

/**
 * 「登入進行中」的暫存（杜杜龍 2026-11-21 回報：登出後再登入常出現「登入狀態已失效」）：
 * 原本只放分頁暫存（sessionStorage），登入頁跳去 Google／會員中心再回來時，如果回來的不是原本那個分頁
 * （手機的「主畫面 App」、系統在背景回收分頁、換了瀏覽器視窗），暫存就不見了。
 * 現在同時寫一份到 localStorage（同一個瀏覽器所有分頁共用）；讀取時先看分頁暫存、沒有再看 localStorage，讀完兩邊都清掉。
 * 暫存本身有時間戳記，過期（10 分鐘）一律當作失效，所以留一份在 localStorage 不會有舊資料被誤用的風險。
 */
function putTemp(key: string, value: string): void {
  try {
    globalThis.sessionStorage?.setItem(key, value);
  } catch {
    /* 沒關係 */
  }
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    /* 沒關係 */
  }
}
function takeTemp(key: string): string | null {
  let v: string | null = null;
  try {
    v = globalThis.sessionStorage?.getItem(key) ?? null;
    globalThis.sessionStorage?.removeItem(key);
  } catch {
    /* 沒關係 */
  }
  try {
    v = v ?? globalThis.localStorage?.getItem(key) ?? null;
    globalThis.localStorage?.removeItem(key);
  } catch {
    /* 沒關係 */
  }
  return v;
}

type TokenPair = { access_token: string; refresh_token: string; expires_in: number; /** 換 Token 的回應（2026-12-20.2 起）：這個登入現在屬於哪位會員（帳號被合併後會變）。 */ member_id?: string; user?: { member_id: string; status: string } };
type SignIn = TokenPair & { user: { member_id: string; status: string } };
type Restore = { restored: boolean } & Partial<SignIn>;
export type AppStatus = { status: "active" | "paused" | "killed"; min_version: string };
type Pending = { nonce: string; state: string; created: number; returnTo: string; /** 這次用哪一種登入方式（2026-12-20.1；沒有＝Google）。 */ provider?: AuthProvider; /** 這次是「連結登入方式」不是登入。 */ link?: boolean };
/** 登入方式（串接指令 2026-12-20.1，三、30）：Google、LINE、Apple 走同一套流程，App 不自己接 LINE／Apple。 */
export type AuthProvider = "google" | "line" | "apple";
const isProvider = (x: unknown): x is AuthProvider => x === "google" || x === "line" || x === "apple";
export const PROVIDER_LABEL: Record<AuthProvider, string> = { google: "Google", line: "LINE", apple: "Apple" };
/** 上次用哪一種登入方式（只是記住排第一，不是登入憑證）。 */
const LAST_PROVIDER_KEY = "hglobal.learn.last-provider";
export function lastProvider(): AuthProvider | null {
  try {
    const v = ls()?.getItem(LAST_PROVIDER_KEY);
    return isProvider(v) ? v : null;
  } catch {
    return null;
  }
}
let providersMemo: { at: number; list: AuthProvider[] } | null = null;
/** 目前開通的登入方式（GET /v1/auth/providers，公開；快取 5 分鐘）。讀不到＝只有 Google（原本的登入一定在）。 */
export async function authProviders(): Promise<AuthProvider[]> {
  if (providersMemo && Date.now() - providersMemo.at < 300_000) return providersMemo.list;
  try {
    const r = await central<{ providers?: { id?: unknown }[] }>(`/v1/auth/providers?app_id=${APP_ID}`);
    const list = (r.providers ?? []).map((x) => x.id).filter(isProvider);
    providersMemo = { at: Date.now(), list: list.length ? list : ["google"] };
    return providersMemo.list;
  } catch {
    return ["google"];
  }
}
/** 登入完成後要顯示的一句話（例如「已連結到你原本的帳號」）；讀一次就清掉。 */
let signInNote: string | null = null;
export function takeSignInNote(): string | null {
  const n = signInNote;
  signInNote = null;
  return n;
}

let access: string | null = null;
let expiry = 0;
let inflight: Promise<boolean> | null = null;

// 中央錯誤：共用工具（lib/central-client.ts，與繳作業系統同一份）。
export { CentralError };

const authCookie = (path: string): boolean => Platform.OS === "web" && path.startsWith("/v1/auth/") && /(^|\.)hglobal1985\.com$/.test(globalThis.location?.hostname ?? "");
async function central<T>(path: string, method = "GET", body?: unknown, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(CENTRAL_URL + path, {
      method,
      // 網頁版呼叫中央「/v1/auth/ 開頭」的網址一律帶 Cookie（串接指令 2026-12-20.3，三、31）：中央才能記住這個瀏覽器、在憑證不見時幫忙恢復登入。
      // 其他網址不可以加（瀏覽器會擋）；只在正式網域加（本機開發的來源中央不允許帶 Cookie）。
      ...(authCookie(path) ? { credentials: "include" as const } : {}),
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new CentralError(0, "network", networkFailMessage());
  }
  if (!res.ok) {
    const e = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)?.error;
    const code = e?.code ?? "central_error";
    const message =
      code === "app_unavailable" ? UPGRADING_MSG : code === "account_disabled" ? "此帳號已停用，請聯絡客服" : "登入失敗，請再試一次";
    throw new CentralError(res.status, code, message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const web = Platform.OS === "web";
const ls = (): Storage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // 無痕模式或封鎖網站資料：退回只在這次開啟期間有效
  }
};
// 舊版存在 sessionStorage 的登入：搬到 localStorage（這次升級不必重新登入）。
if (web && typeof globalThis.sessionStorage !== "undefined") {
  try {
    for (const k of ["hglobal.learn.refresh"]) {
      const v = globalThis.sessionStorage.getItem(k);
      if (v && !ls()?.getItem(k)) ls()?.setItem(k, v);
      globalThis.sessionStorage.removeItem(k);
    }
  } catch {
    /* 讀不到就算了，照常需要登入 */
  }
}
// 登入憑證的保存與跨分頁換發鎖：共用工具 createTokenVault（與繳作業系統同一份；鍵名沿用原本的，不會讓人被登出）。
const vault = createTokenVault("hglobal.learn.refresh");
// 長期憑證另外存一份到 IndexedDB（串接指令 2026-12-20.3 建議）：有些瀏覽器只清 localStorage，一邊讀不到就讀另一邊。鍵名不變。
const IDB_NAME = "hglobal-learn-keep";
function idb<T>(mode: IDBTransactionMode, run: (st: IDBObjectStore) => { result: unknown }): Promise<T | null> {
  return new Promise((resolve) => {
    const done = (v: T | null) => resolve(v);
    const timer = setTimeout(() => done(null), 1500); // 開不起來就算了，不可以卡住登入
    try {
      const open = globalThis.indexedDB.open(IDB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore("kv");
      open.onerror = () => (clearTimeout(timer), done(null));
      open.onsuccess = () => {
        try {
          const tx = open.result.transaction("kv", mode);
          const rq = run(tx.objectStore("kv"));
          tx.oncomplete = () => (clearTimeout(timer), open.result.close(), done((rq.result ?? null) as T | null));
          tx.onerror = tx.onabort = () => (clearTimeout(timer), open.result.close(), done(null));
        } catch {
          clearTimeout(timer);
          done(null);
        }
      };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
}
const mirrored = (key: string) => Platform.OS === "web" && key === "hglobal.learn.refresh" && typeof globalThis.indexedDB !== "undefined";
const storage = {
  async get(key: string): Promise<string | null> {
    const v = await vault.get(key);
    if (v || !mirrored(key)) return v;
    const kept = await idb<string>("readonly", (st) => st.get(key));
    if (kept) await vault.set(key, kept); // localStorage 被瀏覽器清掉：從 IndexedDB 放回去，會員不用重新登入
    return kept;
  },
  async set(key: string, value: string | null): Promise<void> {
    await vault.set(key, value);
    // 登出時要等這一份也刪完（不然下次開啟又被放回去）
    if (mirrored(key)) await idb("readwrite", (st) => (value ? st.put(value, key) : st.delete(key)));
  },
};
if (Platform.OS === "web" && typeof globalThis.navigator !== "undefined") {
  // 請瀏覽器不要自動清這個網站的資料；已登入的老會員補存一份到 IndexedDB。
  try {
    void (globalThis.navigator as Navigator).storage?.persist?.().catch(() => false);
    const cur = globalThis.localStorage?.getItem("hglobal.learn.refresh");
    if (cur && mirrored("hglobal.learn.refresh")) void idb("readwrite", (st) => st.put(cur, "hglobal.learn.refresh"));
  } catch {
    /* 不支援就算了 */
  }
}
/** 網頁版有沒有保存的中央登入（同步判斷，給開機流程用）。 */
export function hasSavedWebLogin(): boolean {
  return web && !!ls()?.getItem(REFRESH_KEY);
}
// 別的分頁換發或登出時，這個分頁的記憶體跟著更新（不會拿已作廢的舊憑證）。
if (web && typeof globalThis.addEventListener === "function") {
  globalThis.addEventListener("storage", (e: StorageEvent) => {
    if (e.key === ACCESS_KEY || e.key === REFRESH_KEY || e.key === null) {
      access = null;
      expiry = 0;
    }
  });
}

export async function appStatus(): Promise<AppStatus> {
  return central<AppStatus>(`/v1/apps/${APP_ID}/config`);
}

/** App 版本是否比最低版本舊：共用工具（lib/central-client.ts）。 */
export const isOutdated = sharedIsOutdated;

async function remember(pair: TokenPair) {
  // 先保存新的 refresh token，再允許後續請求。
  await storage.set(REFRESH_KEY, pair.refresh_token);
  access = pair.access_token;
  expiry = Date.now() + Math.max(0, pair.expires_in - 30) * 1000;
  await storage.set(ACCESS_EXP_KEY, String(expiry));
  await storage.set(ACCESS_KEY, access);
  noteMember(pair.member_id ?? pair.user?.member_id);
}

// 帳號被管理員合併（串接指令 2026-12-20.2）：換 Token 的回應帶 member_id，和本機記的不一樣就改用新的並重新讀會員資料；不登出、不顯示錯誤。
const MEMBER_KEY = "hglobal.learn.member-id";
const memberListeners = new Set<() => void>();
/** 這個登入換成另一位會員編號（被合併）時通知：畫面重新讀會員資料。 */
export function onCentralMemberChanged(fn: () => void): () => void {
  memberListeners.add(fn);
  return () => void memberListeners.delete(fn);
}
function noteMember(id: string | undefined) {
  if (!id || !web) return;
  try {
    const prev = ls()?.getItem(MEMBER_KEY);
    ls()?.setItem(MEMBER_KEY, id);
    if (prev && prev !== id) memberListeners.forEach((fn) => fn());
  } catch {
    /* 存不了就算了 */
  }
}

/**
 * 清除這部裝置的登入（串接指令 2026-12-15.4，三、28，檢查清單 83）：**全站只有兩種情況可以呼叫**——
 * "signout"＝會員自己按登出（含刪除帳號、改用測試身分）；"invalid_refresh"＝會員中心明確回 401 invalid_refresh。
 * 部署前的自動檢查（apps/mobile/scripts/check-login-clear.mjs）會列出所有呼叫點，多出別的原因就不准部署。
 */
export async function clearCentral(reason: "signout" | "invalid_refresh"): Promise<void> {
  access = null;
  expiry = 0;
  await Promise.all([storage.set(REFRESH_KEY, null), storage.set(ACCESS_KEY, null), storage.set(ACCESS_EXP_KEY, null)]);
  // 會員自己手動登出：清掉「快速登入已經問過」的記號，下次手動登入後重新判斷、再問一次（串接指令 2026-12-15.6）。
  if (reason === "signout") setPasskeyAsked(false);
  // 加入主畫面用的通行證也一起作廢（它能讓主畫面 App 以這位會員登入）。
  try {
    ls()?.removeItem(INSTALL_KEY);
    ls()?.removeItem(MEMBER_KEY);
  } catch {
    /* 沒關係 */
  }
}

export async function hasCentralSession(): Promise<boolean> {
  return !!(access || (await storage.get(REFRESH_KEY)));
}

/** 會員中心明確說「這張長期憑證無效」（只有 401 invalid_refresh 才算；其他任何錯誤都保持登入，串接指令 2026-12-15.4）。 */
function isInvalidRefresh(e: unknown): boolean {
  return e instanceof CentralError && e.status === 401 && e.code === "invalid_refresh";
}

export async function refresh(): Promise<boolean> {
  // 同一個分頁裡同時要換發時共用一次；多個分頁不再排隊上鎖（會員中心 2026-12-15.4 起長期憑證不再輪替，重複使用不會被作廢）。
  if (inflight) return inflight;
  inflight = (async () => {
    const rt = await storage.get(REFRESH_KEY);
    if (!rt) return false;
    try {
      await remember(await central<TokenPair>("/v1/auth/refresh", "POST", { refresh_token: rt }));
      return true;
    } catch (e) {
      // 只有會員中心明確回 401 invalid_refresh 才清除登入；網路錯誤、逾時、429、5xx、其他任何錯誤一律保持已登入，稍後再試
      // （杜杜龍 2026-12-12、2026-12-15 永久指示：登入後不論任何情況都維持登入，除非自己按登出）。
      if (isInvalidRefresh(e)) {
        // 真的失效前先問中央一次「這個瀏覽器還記得嗎」（串接指令 2026-12-20.3）：記得就直接拿到新憑證、繼續登入。
        if ((await webRestore()) === "restored") return true;
        await clearCentral("invalid_refresh");
        forgetSsoCheck();
      }
      return false;
    }
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

/** 取得有效的 Access Token（必要時換發）；沒有中央登入時回傳 null。 */
export async function centralToken(): Promise<string | null> {
  if (access && Date.now() < expiry) return access;
  const [saved, exp] = await Promise.all([storage.get(ACCESS_KEY), storage.get(ACCESS_EXP_KEY)]);
  if (saved && Number(exp) > Date.now()) {
    access = saved;
    expiry = Number(exp);
    return access;
  }
  return (await refresh()) ? access : null;
}

const randomHex = () => Array.from(Crypto.getRandomBytes(24), (b) => b.toString(16).padStart(2, "0")).join("");

/** 開始 Google 登入（原本的入口，照舊）。 */
export const signInWithGoogle = (returnTo = "/me") => signInWith("google", returnTo);
/** 開始登入（Google／LINE／Apple 同一套流程）。Web 會整頁導向（回傳 "redirecting"）；App 開系統登入視窗。 */
export async function signInWith(provider: AuthProvider, returnTo = "/me"): Promise<"ok" | "cancelled" | "redirecting"> {
  const status = await appStatus();
  if (status.status !== "active") throw new CentralError(503, "app_unavailable", UPGRADING_MSG);
  const { nonce } = await central<{ nonce: string }>("/v1/auth/nonce", "POST", { app_id: APP_ID });
  const pending: Pending = { nonce, state: web ? stateWithReturn(randomHex(), returnTo) : randomHex(), created: Date.now(), returnTo: safePath(returnTo), provider };
  const nativeReturn = `learn://auth/${provider}`;
  const digest = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce)).toLowerCase();
  const url = new URL(`${CENTRAL_URL}/auth/${provider}/start`);
  url.searchParams.set("app_id", APP_ID);
  url.searchParams.set("nonce", digest);
  url.searchParams.set("return", web ? WEB_RETURN : nativeReturn);
  url.searchParams.set("state", pending.state);
  if (web) {
    putTemp(PENDING_KEY, JSON.stringify(pending));
    globalThis.location.assign(url.toString());
    return "redirecting";
  }
  const result = await WebBrowser.openAuthSessionAsync(url.toString(), nativeReturn);
  if (result.type !== "success") return "cancelled";
  const back = new URL(result.url);
  if (back.protocol !== "learn:" || back.hostname !== "auth" || back.pathname !== `/${provider}`) throw new CentralError(400, "bad_return", "登入回傳網址無效");
  await finish(back.searchParams, pending);
  await nativeSsoStart();
  return "ok";
}

async function finish(params: URLSearchParams, pending: Pending): Promise<void> {
  // 行動大學這端不再限制登入要在幾分鐘內完成（杜杜龍 2026-11-21 取消登入逾時）；一次性的 nonce／state 是否有效由會員中心判斷。
  if (params.get("state") !== pending.state) throw new CentralError(400, "state", "登入驗證失敗，請重新登入");
  if (params.get("error")) throw new CentralError(400, "cancelled", "登入已取消");
  const idToken = params.get("id_token");
  if (!idToken) throw new CentralError(400, "no_token", "沒有取得登入資料，請重新登入");
  // 用哪一種登入方式換：以開始時記的為準（回傳網址的 provider 只是參考）；id_token 原樣送回、不解析。
  const provider: AuthProvider = pending.provider ?? "google";
  const data = await central<SignIn & { linked?: boolean }>(`/v1/auth/${provider}`, "POST", { app_id: APP_ID, id_token: idToken, nonce: pending.nonce, device_label: web ? deviceLabelWeb() : deviceLabel() });
  if (data.user.status !== "active") throw new CentralError(403, "inactive", "此帳號尚未啟用"); // 不存這次的登入（原本的登入照舊保留）
  await remember(data);
  if (data.linked) signInNote = "已連結到你原本的帳號";
  try {
    ls()?.setItem(LAST_PROVIDER_KEY, provider);
  } catch {
    /* 記不住就算了 */
  }
  signedInAt = Date.now();
}

/**
 * 剛登入／剛註冊（杜杜龍 2026-12-20）：登入完成的那一刻不要馬上彈出「完善個人資料」，
 * 等會員之後自己點進「我」頁才提醒。回傳「是不是剛在 15 秒內登入完成」。
 */
let signedInAt = 0;
export function justSignedIn(): boolean {
  return Date.now() - signedInAt < 15_000;
}

/** 登入是在另一個瀏覽器開始的（手機的 LINE App 認證完會回到「預設」瀏覽器）；next＝登入前的頁面。 */
export class OtherBrowserError extends CentralError {
  next: string;
  constructor(next: string) {
    super(400, "other_browser", "手機換了一個瀏覽器，請在這裡再登入一次，就會接著剛才的步驟。");
    this.next = next;
  }
}

/** Web：在 /auth/done 讀取 fragment 完成登入，回傳登入前的頁面。 */
export async function finishWebReturn(): Promise<string> {
  const fragment = globalThis.location.hash.slice(1);
  const query = globalThis.location.search.slice(1);
  globalThis.history.replaceState(null, "", globalThis.location.pathname);
  // 回傳的資料可能在 # 後面或 ? 後面，兩邊都讀
  const params = new URLSearchParams(fragment);
  new URLSearchParams(query).forEach((v, k) => !params.has(k) && params.set(k, v));
  const raw = takeTemp(PENDING_KEY);
  const pending = raw ? (JSON.parse(raw) as Pending) : null;
  // 回到「另一個瀏覽器」（沒有暫存，或暫存是這個瀏覽器更早一次沒做完的登入）：這裡無法完成登入，但知道原本要去哪一頁，交給 /auth/done 接下去。
  const elsewhere = pending && params.get("state") === pending.state ? null : returnFromState(params.get("state"));
  if (elsewhere) throw new OtherBrowserError(elsewhere);
  if (!pending) throw new CentralError(400, "no_pending", "登入狀態已失效，請重新登入");
  if (pending.link) finishLink(params, pending);
  else await finish(params, pending);
  return safePath(pending.returnTo);
}

// ---------- 連結登入方式（我 › 設定 › 帳號；串接指令 2026-12-20.1，三、30）----------
export type Identity = { provider: AuthProvider; label: string; email: string | null; subject?: string; linked_at?: string };
export type Identities = { identities: Identity[]; available: AuthProvider[]; can_unlink: boolean };
/** 這位會員已連結的登入方式（讀不到回 null）。 */
export async function listIdentities(): Promise<Identities | null> {
  const token = await centralToken();
  if (!token) return null;
  try {
    const r = await central<{ identities?: Identity[]; available?: unknown[]; can_unlink?: boolean }>("/v1/me/identities", "GET", undefined, token);
    return { identities: (r.identities ?? []).filter((x) => isProvider(x.provider)), available: (r.available ?? []).filter(isProvider), can_unlink: r.can_unlink !== false };
  } catch {
    return null;
  }
}
function finishLink(params: URLSearchParams, pending: Pending): void {
  if (params.get("state") !== pending.state) throw new CentralError(400, "link_state", "連結驗證失敗，請再試一次");
  const err = params.get("error");
  if (err === "identity_in_use") throw new CentralError(409, "link_identity_in_use", "這個帳號已經是另一位會員的登入方式，請聯絡管理員合併");
  if (err || !params.get("linked")) throw new CentralError(400, "link_failed", "沒有連結成功，請再試一次");
  const p = params.get("linked");
  signInNote = `已連結 ${isProvider(p) ? PROVIDER_LABEL[p] : ""} 登入`;
}
/** 連結一種新的登入方式：拿一次性連結碼 → 開會員中心的登入中繼。Web 整頁導向；App 開系統登入視窗（完成回 "ok"）。 */
export async function linkIdentity(provider: AuthProvider, returnTo = "/me"): Promise<"ok" | "cancelled" | "redirecting"> {
  const token = await centralToken();
  if (!token) throw new CentralError(401, "unauthorized", "請先登入");
  const { code } = await central<{ code: string }>("/v1/me/identities/link-code", "POST", {}, token);
  const pending: Pending = { nonce: "", state: randomHex(), created: Date.now(), returnTo: safePath(returnTo), provider, link: true };
  const nativeReturn = `learn://auth/${provider}`;
  const url = new URL(`${CENTRAL_URL}/auth/${provider}/start`);
  url.searchParams.set("app_id", APP_ID);
  url.searchParams.set("link", code);
  url.searchParams.set("return", web ? WEB_RETURN : nativeReturn);
  url.searchParams.set("state", pending.state);
  if (web) {
    putTemp(PENDING_KEY, JSON.stringify(pending));
    globalThis.location.assign(url.toString());
    return "redirecting";
  }
  const result = await WebBrowser.openAuthSessionAsync(url.toString(), nativeReturn);
  if (result.type !== "success") return "cancelled";
  const back = new URL(result.url);
  const params = new URLSearchParams(back.hash.slice(1));
  back.searchParams.forEach((v, k) => !params.has(k) && params.set(k, v));
  finishLink(params, pending);
  return "ok";
}
/** 取消連結一種登入方式。只剩一種時中央回 409 last_identity。 */
export async function unlinkIdentity(provider: AuthProvider): Promise<void> {
  const token = await centralToken();
  if (!token) throw new CentralError(401, "unauthorized", "請先登入");
  try {
    await central(`/v1/me/identities/${provider}`, "DELETE", undefined, token);
  } catch (e) {
    if (e instanceof CentralError && e.code === "last_identity") throw new CentralError(409, e.code, "這是你唯一的登入方式，不能取消連結");
    throw e;
  }
}

// ---------- 會員帳號合併（後台，超級管理員本人的登入；串接指令 2026-12-20.1，三、30）----------
export type MergeMember = { member_id: string; display_name: string | null; legal_name: string | null; avatar_url: string | null; providers?: string[]; status?: string; created_at?: string; last_login_at?: string | null };
export type MergeSuggestion = { a: MergeMember; b: MergeMember; reasons: string[] };
export type MergeField = { key: string; group: string; label: string; keep: unknown; drop: unknown; differs: boolean; takeable: boolean };
export type MergePreview = { keep: MergeMember; drop: MergeMember; fields: MergeField[]; blockers: { code: string; message: string }[] };
async function adminCall<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = await centralToken();
  if (!token) throw new CentralError(401, "unauthorized", "請先登入");
  return central<T>(path, method, body, token);
}
export const mergeSuggestions = () => adminCall<{ suggestions?: MergeSuggestion[]; members?: MergeMember[] }>(`/v1/members/merge-suggestions?app_id=${APP_ID}&include_members=1`);
export const mergePreview = (keep: string, drop: string) => adminCall<MergePreview>(`/v1/members/merge-preview?keep=${encodeURIComponent(keep)}&drop=${encodeURIComponent(drop)}`);
export const mergeMembers = (keep: string, drop: string, take: Record<string, "drop">) => adminCall<{ merge_id: string; kept: string; dropped: string; taken?: string[] }>("/v1/members/merge", "POST", { keep, drop, take });


/** 登出。all＝true：登出所有 App、所有裝置與會員中心網站（POST /v1/auth/logout-all）；否則只登出這個 App 的這次登入。 */
export async function signOutCentral(all = false): Promise<void> {
  const token = access ?? (await storage.get(ACCESS_KEY));
  if (token && all) {
    try {
      await central("/v1/auth/logout-all", "POST", undefined, token);
    } catch {
      // 存取權杖（15 分鐘）過期時先換發一次，再登出所有 App。
      if (await refresh().catch(() => false)) {
        const fresh = access;
        if (fresh) await central("/v1/auth/logout-all", "POST", undefined, fresh).catch(() => undefined);
      }
    }
  } else if (token) await central("/v1/auth/logout", "POST", undefined, token).catch(() => undefined);
  if (!web) {
    // 手機共用登入：「登出所有 App」連同這支裝置上所有 H-Global1985 App 一起登出；只登出這個 App 時也清掉共用登入，免得下次開啟又自動登回來。
    const sso = await readNativeSso();
    if (sso && all) await central("/v1/auth/sso/logout", "POST", { sso_token: sso }).catch(() => undefined);
    await writeNativeSso(null);
  }
  await clearCentral("signout");
}

// ---------- 共用登入（手機 App，iPhone 共用 Keychain；中央串接指令 三、2；杜杜龍 2026-11-27 補上）----------
// 登入成功後 sso/start 取得 sso_token 存進共用 Keychain（共用元件 lib/sso-keychain.ts，與寰宇繳作業系統同一份）；
// 開啟與每次回到前景：沒登入就 exchange（在別的 App 登入過就自動登入），已登入就 status 檢查（失效或換人就清掉）。

/** 登入成功後建立手機共用登入（失敗不影響這個 App 的登入）。 */
async function nativeSsoStart(): Promise<void> {
  if (web || !nativeSsoEnabled() || !access) return;
  try {
    const prev = await readNativeSso();
    const { sso_token } = await central<{ sso_token: string }>("/v1/auth/sso/start", "POST", prev ? { previous_sso_token: prev } : {}, access);
    await writeNativeSso(sso_token);
  } catch {
    /* 共用登入失敗不影響這個 App */
  }
}

const deviceLabel = () => (Platform.OS === "ios" ? "iPhone App" : "Android App");

/**
 * 手機共用登入檢查（只在手機 App；測試身分登入時不要呼叫）。
 * 回傳 true 表示登入狀態有變（自動登入、被登出或換人），呼叫端要重新抓會員資料。
 */
export async function nativeSsoCheck(): Promise<boolean> {
  if (web || !nativeSsoEnabled()) return false;
  const sso = await readNativeSso();
  if (!sso) return false;
  const token = await centralToken().catch(() => null);
  const currentSub = token ? memberOfToken(token) : null;
  const exchange = async () => {
    const data = await central<SignIn>("/v1/auth/sso/exchange", "POST", { app_id: APP_ID, sso_token: sso, device_label: deviceLabel() });
    if (data.user.status === "active") await remember(data);
  };
  try {
    if (!currentSub) {
      await exchange();
      return true;
    }
    // 已經登入：維持這個 App 自己的登入，不因為共用登入的狀態改變就登出（串接指令 2026-12-15.4：只有本人登出或 401 invalid_refresh 才清除）。
    return false;
  } catch (e) {
    if (e instanceof CentralError && e.code === "invalid_sso") await writeNativeSso(null);
    return false;
  }
}

// ---------- 共用登入（網頁版，同一個瀏覽器內連動）----------
// 會員中心記住這個瀏覽器；本站以整頁導向詢問（/auth/sso/check），回到 /auth/sso 處理結果。

const SSO_RETURN = "https://learn.hglobal1985.com/auth/sso";
const SSO_CHECKED = "hglobal.learn.sso-checked";
const SSO_PENDING = "hglobal.learn.sso-pending";
const SSO_NEXT = "hglobal.learn.sso-next";
const SSO_INTERVAL = 5 * 60_000;
type SsoPending = { nonce: string; state: string; created: number };

const ss = () => globalThis.sessionStorage;
const here = () => safePath(globalThis.location.pathname + globalThis.location.search);

/** 這次載入頁面是否會去會員中心做共用登入檢查（會整頁導向離開再回來）：會的話，開機預先抓資料就白抓了（2026-11-21）。 */
export function webSsoCheckDue(): boolean {
  // 2026-12-20.3 起先用背景的 restore 問中央（不離開頁面），所以開機不用再等：一律照常預先抓資料。整頁跳轉只剩 restore 連不上時的備援。
  return false;
}
/** 2026-12-20.3 起不再預先準備整頁跳轉用的 nonce（多半用不到）。 */
const earlyNonceWanted = false as boolean;
function ssoFallbackDue(): boolean {
  if (!web || !globalThis.location || globalThis.location.hostname !== "learn.hglobal1985.com") return false;
  if (globalThis.location.pathname.startsWith("/auth/")) return false;
  if (hasSavedWebLogin()) return false; // 已登入：不再每次跳去會員中心檢查（杜杜龍 2026-11-21）
  return Date.now() - Number(ss()?.getItem(SSO_CHECKED) ?? 0) >= SSO_INTERVAL;
}

/**
 * 訪客第一次開網站要做共用登入檢查時，一載入程式就先向會員中心要 nonce（杜杜龍 2026-12-13 優化讀取速度）：
 * 原本要等畫面框架、讀本機儲存都做完才開始要，要到之後才整頁跳去會員中心，多等約半秒。拿不到就照原本的流程再要一次。
 */
let earlyNonce: Promise<{ nonce: string } | null> | null = null;
function takeEarlyNonce(): Promise<{ nonce: string } | null> {
  const p = earlyNonce ?? Promise.resolve(null);
  earlyNonce = null; // 只用一次
  return p;
}
setTimeout(() => {
  try {
    if (ssoFallbackDue() && earlyNonceWanted) earlyNonce = central<{ nonce: string }>("/v1/auth/nonce", "POST", { app_id: APP_ID }).catch(() => null);
  } catch {
    earlyNonce = null;
  }
}, 0);

/** 登入失效時呼叫：下次開頁面立刻向會員中心做共用登入檢查（不等 5 分鐘）。 */
function forgetSsoCheck() {
  try {
    ss()?.removeItem(SSO_CHECKED);
  } catch {
    /* 沒關係 */
  }
}

/**
 * 本機沒有登入憑證時，在背景問中央「這個瀏覽器還記得誰」（POST /v1/auth/sso/restore，串接指令 2026-12-20.3，三、31）：
 * "restored"＝中央記得，已經拿到新憑證存好；"none"＝中央說沒登入（或這個來源不適用）；"error"＝連不上（網路、逾時、5xx、429）。
 */
let restoring: Promise<"restored" | "none" | "error"> | null = null;
export function webRestore(): Promise<"restored" | "none" | "error"> {
  if (!web || !globalThis.location || globalThis.location.hostname !== "learn.hglobal1985.com") return Promise.resolve("none");
  if (restoring) return restoring;
  restoring = (async () => {
    try {
      const r = await central<Restore>("/v1/auth/sso/restore", "POST", { app_id: APP_ID, device_label: deviceLabelWeb() });
      if (r.restored && r.access_token && r.refresh_token && (!r.user || r.user.status === "active")) {
        await remember(r as SignIn);
        return "restored" as const;
      }
      return "none" as const;
    } catch (e) {
      // 中央明確拒絕（4xx，例如 403 來源不適用）＝沒有可以恢復的；其他一律當成暫時連不上
      return e instanceof CentralError && e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 408 ? ("none" as const) : ("error" as const);
    } finally {
      setTimeout(() => (restoring = null), 0);
    }
  })();
  return restoring;
}

/**
 * 載入頁面時本機沒有登入（5 分鐘節流）：先用背景的 restore 問中央；只有 restore 連不上才退回原本的整頁跳轉（/auth/sso/check）。
 * 回傳 "redirecting"＝正在整頁跳去會員中心；"restored"＝已經恢復登入（呼叫端重新讀會員）；"none"＝沒登入。
 */
export async function webSsoCheck(): Promise<"redirecting" | "restored" | "none"> {
  if (!web || !globalThis.location || globalThis.location.hostname !== "learn.hglobal1985.com") return "none";
  if (globalThis.location.pathname.startsWith("/auth/")) return "none";
  if (hasSavedWebLogin()) return "none";
  const last = Number(ss()?.getItem(SSO_CHECKED) ?? 0);
  if (Date.now() - last < SSO_INTERVAL) return "none";
  ss()?.setItem(SSO_CHECKED, String(Date.now()));
  const got = await webRestore();
  if (got !== "error") return got; // 中央有回答：不整頁跳轉
  try {
    const { nonce } = (await takeEarlyNonce()) ?? (await central<{ nonce: string }>("/v1/auth/nonce", "POST", { app_id: APP_ID }));
    const pending: SsoPending = { nonce, state: randomHex(), created: Date.now() };
    putTemp(SSO_PENDING, JSON.stringify(pending));
    putTemp(SSO_NEXT, here());
    const digest = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce)).toLowerCase();
    const url = new URL(`${CENTRAL_URL}/auth/sso/check`);
    url.searchParams.set("app_id", APP_ID);
    url.searchParams.set("nonce", digest);
    url.searchParams.set("return", SSO_RETURN);
    url.searchParams.set("state", pending.state);
    globalThis.location.replace(url.toString());
    return "redirecting";
  } catch {
    return "none"; // 會員中心連不上：照常使用，需要登入的功能由伺服器拒絕。
  }
}

/**
 * 處理 /auth/sso 的回傳（#sso_code／#sso_none／#sso_adopted），回傳之後要前往的頁面。
 * currentMember：本機目前登入的會員 ID（沒有則 null）。
 */
export async function handleWebSsoReturn(currentMember: string | null): Promise<{ next: string; changed: boolean }> {
  const params = new URLSearchParams(globalThis.location.hash.slice(1));
  globalThis.history.replaceState(null, "", globalThis.location.pathname);
  const next = safePath(takeTemp(SSO_NEXT) ?? "/");
  const raw = takeTemp(SSO_PENDING);
  const pending = raw ? (JSON.parse(raw) as SsoPending) : null;
  if (params.get("sso_adopted")) return { next, changed: false };
  if (!pending || params.get("state") !== pending.state ) return { next, changed: false };
  // 會員中心說這個瀏覽器沒登入：本機已登入的照舊保留（不清除，串接指令 2026-12-15.4）。
  if (params.get("sso_none")) return { next, changed: false };
  const code = params.get("sso_code");
  const member = params.get("sso_member");
  if (!code || (member && member === currentMember)) return { next, changed: false };
  try {
    await remember(await central<TokenPair>("/v1/auth/sso/web-exchange", "POST", { app_id: APP_ID, code, nonce: pending.nonce, device_label: deviceLabelWeb() }));
    return { next, changed: true };
  } catch {
    return { next, changed: false };
  }
}

/** 網頁版登入成功後：讓會員中心記住這個瀏覽器（之後其他 App 自動登入）。會整頁導向。 */
export async function webSsoAdopt(next: string): Promise<boolean> {
  if (!web) return false;
  try {
    const token = await centralToken();
    if (!token) return false;
    // 先存好加入主畫面用的通行證（整頁跳轉會中斷還沒完成的請求），登入後第一次載入網頁就帶著（2026-12-19）。
    const [{ sso_token }] = await Promise.all([central<{ sso_token: string }>("/v1/auth/sso/start", "POST", {}, token), refreshInstallPass().catch(() => null)]);
    const { code } = await central<{ code: string }>("/v1/auth/sso/web-code", "POST", { sso_token }, token);
    putTemp(SSO_NEXT, safePath(next));
    ss()?.setItem(SSO_CHECKED, String(Date.now()));
    const url = new URL(`${CENTRAL_URL}/auth/sso/adopt`);
    url.searchParams.set("c", code);
    url.searchParams.set("app_id", APP_ID);
    url.searchParams.set("return", SSO_RETURN);
    globalThis.location.replace(url.toString());
    return true;
  } catch {
    return false;
  }
}

/**
 * 開啟完整版會員中心（杜杜龍 2026-11-24；中央串接指令 2026-11-24.1 檢查清單 37）：已登入就不再要求選 Google 帳號。
 * 每次都先取新的 sso_token → web-code（單次、2 分鐘，不快取）→ 用 /auth/sso/adopt 開啟，return 固定 /my/edit；
 * 任何一步失敗（沒登入、連不上）才直接開 /my/edit。回傳要開啟的網址。
 */
export async function accountCenterUrl(): Promise<string> {
  try {
    const token = await centralToken();
    if (!token) return ACCOUNT_URL;
    const { sso_token } = await central<{ sso_token: string }>("/v1/auth/sso/start", "POST", {}, token);
    const { code } = await central<{ code: string }>("/v1/auth/sso/web-code", "POST", { sso_token }, token);
    const url = new URL(`${CENTRAL_URL}/auth/sso/adopt`);
    url.searchParams.set("c", code);
    url.searchParams.set("app_id", APP_ID);
    url.searchParams.set("return", ACCOUNT_URL);
    return url.toString();
  } catch {
    return ACCOUNT_URL;
  }
}

/** 網頁版登出：清除本機後導向會員中心登出這個瀏覽器的所有 App。 */
export function webSsoLogout(next = "/me"): void {
  if (!web) return;
  putTemp(SSO_NEXT, safePath(next));
  ss()?.setItem(SSO_CHECKED, String(Date.now()));
  const url = new URL(`${CENTRAL_URL}/auth/sso/logout`);
  url.searchParams.set("app_id", APP_ID);
  url.searchParams.set("return", SSO_RETURN);
  globalThis.location.replace(url.toString());
}

// ---------- 同一部裝置只登入一次（串接指令 2026-12-15.4，三、28，檢查清單 83）----------
// (2) 一次性登入通行證：加到主畫面的 App 第一次打開就是已登入；(3) 通行金鑰（Face ID／指紋）快速登入。

const deviceLabelWeb = () => {
  // 中央用它查「哪一種瀏覽器在掉登入」（串接指令 2026-12-20.3）：例「iPhone Safari」「iPhone 主畫面 App」「LINE 內建瀏覽器」「Android Chrome」。
  const ua = globalThis.navigator?.userAgent ?? "";
  const os = /iPhone|iPad|iPod/i.test(ua) ? "iPhone" : /Android/i.test(ua) ? "Android" : /Macintosh/i.test(ua) ? "Mac" : "電腦";
  if (isStandalone()) return `${os} 主畫面 App`;
  if (/\bLine\//i.test(ua)) return `${os} LINE 內建瀏覽器`;
  if (/FBAN|FBAV|Instagram/i.test(ua)) return `${os} FB／IG 內建瀏覽器`;
  if (/MicroMessenger/i.test(ua)) return `${os} 微信內建瀏覽器`;
  const br = /EdgA?\//.test(ua) ? "Edge" : /SamsungBrowser/i.test(ua) ? "Samsung 瀏覽器" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /FxiOS|Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "瀏覽器";
  return `${os} ${br}`;
};
/** 是不是從主畫面打開的 App（加入主畫面的網頁 App）。 */
export function isStandalone(): boolean {
  if (!web || typeof globalThis.matchMedia !== "function") return false;
  return (globalThis.navigator as unknown as { standalone?: boolean }).standalone === true || globalThis.matchMedia("(display-mode: standalone)").matches;
}

/** 已登入的網頁：要一張「加入主畫面」用的一次性通行證（24 小時內有效）。沒登入或失敗回 null。通行證不可以寫進日誌。 */
export async function createInstallTransfer(): Promise<string | null> {
  if (!web) return null;
  try {
    const token = await centralToken();
    if (!token) return null;
    const r = await central<{ transfer_code: string }>("/v1/auth/transfer", "POST", { purpose: "install" }, token);
    return typeof r.transfer_code === "string" && r.transfer_code ? r.transfer_code : null;
  } catch {
    return null;
  }
}

/**
 * iPhone 主畫面 App 一直要重新登入（杜杜龍 2026-12-19 回報，正式站日誌查證）：
 * iPhone 只在網頁「載入當下」讀 manifest，之後用程式把 manifest 換成帶通行證的網址它不會再讀（7 天內 iPhone 從沒讀過 ?t= 的 manifest），
 * 所以主畫面 App 的起始網址永遠沒有通行證，裝好打開都是未登入。
 * 做法：每次拿到新通行證就存在 localStorage（INSTALL_KEY）；網頁下次載入時，開頭的小程式（embed-static.mjs 的 hg-mf）
 * 在 iPhone 讀 manifest 之前就把 manifest 網址帶上這張通行證。Android／電腦照舊立刻換網址。
 * 登入完成要整頁跳轉前（webSsoAdopt）也先拿一張存好，讓登入後的第一次載入就帶著。
 */
export async function refreshInstallPass(): Promise<string | null> {
  if (!web || isStandalone()) return null;
  const code = await createInstallTransfer();
  if (!code) return null;
  try {
    ls()?.setItem(INSTALL_KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    /* 存不了就算了 */
  }
  return code;
}

/**
 * 網址上的通行證（?t=…）：主畫面 App 第一次打開時兌換成登入（自己還沒登入才兌換）；不論成功與否都把 t 從網址拿掉。
 * 回傳 true＝這次因此登入了。通行證失效（401 invalid_transfer）就照常顯示登入畫面，不顯示錯誤。
 */
// 開啟當下網址上的通行證：模組一載入就先記下來（之後畫面路由可能改寫網址，不能等到兌換時才讀）。只能兌換一次。
// 只認首頁「/?t=」（manifest 的 start_url）；其他頁面的 t 是別的用途（例如 /locker-join?t=協作邀請鑰匙），不可以動。
let startTransfer: string | null = (() => {
  try {
    if (!web || !globalThis.location || globalThis.location.pathname !== "/") return null;
    return new URL(globalThis.location.href).searchParams.get("t");
  } catch {
    return null;
  }
})();

export async function redeemTransferFromUrl(): Promise<boolean> {
  const code = startTransfer;
  startTransfer = null;
  if (!code) return false;
  stripTransferFromUrl();
  if (!/^[\w.-]{8,200}$/.test(code) || (await hasCentralSession())) return false;
  try {
    const data = await central<SignIn>("/v1/auth/transfer/redeem", "POST", { app_id: APP_ID, transfer_code: code, device_label: deviceLabelWeb() });
    if (data.user.status !== "active") return false;
    await remember(data);
    return true;
  } catch {
    return false;
  }
}

/** 把網址上的 t（通行證）拿掉，不留在網址列、分享連結或瀏覽紀錄裡。畫面路由載入後也會再呼叫一次（路由會把 t 寫回去）。 */
export function stripTransferFromUrl(): void {
  if (!web || !globalThis.location) return;
  try {
    const url = new URL(globalThis.location.href);
    if (url.pathname !== "/" || !url.searchParams.has("t")) return; // 只拿首頁的通行證（其他頁的 t 是別的用途）
    url.searchParams.delete("t");
    globalThis.history.replaceState(globalThis.history.state, "", url.pathname + url.search + url.hash);
  } catch {
    /* 拿不掉也沒關係 */
  }
}

// base64url ↔ 位元組（通行金鑰的資料都用 base64url 傳）。
const b64uToBytes = (s: string): Uint8Array => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
};
const bytesToB64u = (buf: ArrayBuffer | Uint8Array | null | undefined): string => {
  if (!buf) return "";
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** 這個瀏覽器能不能用通行金鑰（有 PublicKeyCredential，而且裝置有 Face ID／指紋／螢幕鎖）。 */
export async function passkeySupported(): Promise<boolean> {
  if (!web) return false;
  const PKC = (globalThis as unknown as { PublicKeyCredential?: { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } }).PublicKeyCredential;
  if (!PKC?.isUserVerifyingPlatformAuthenticatorAvailable) return false;
  try {
    return await PKC.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/**
 * 「快速登入已經問過」的記號（串接指令 2026-12-15.6，三、28 (3)(c)）：登入後的建立畫面這部裝置只問一次，
 * 沒建立成功也永久不再問；只有會員自己手動登出（clearCentral("signout")）才清掉，下次手動登入再問一次。
 * 只存在本機、和登入憑證分開存；App 更新、重新整理、換新憑證、重開 App 都不會清掉。
 */
const PASSKEY_ASKED_KEY = "hglobal:learn:passkey-asked";
export function passkeyAsked(): boolean {
  try {
    return web && globalThis.localStorage?.getItem(PASSKEY_ASKED_KEY) === "1";
  } catch {
    return false;
  }
}
export function setPasskeyAsked(on: boolean): void {
  try {
    if (!web) return;
    if (on) globalThis.localStorage?.setItem(PASSKEY_ASKED_KEY, "1");
    else globalThis.localStorage?.removeItem(PASSKEY_ASKED_KEY);
  } catch {
    /* 存不了也沒關係 */
  }
}

/** 這位會員的通行金鑰清單（設定頁「快速登入」用）。讀不到回 null。 */
export async function listPasskeys(): Promise<{ id: string; name: string | null; created_at?: string; last_used_at?: string | null }[] | null> {
  try {
    const token = await centralToken();
    if (!token) return null;
    const r = await central<{ passkeys?: { id: string; name: string | null; created_at?: string; last_used_at?: string | null }[] }>("/v1/me/passkeys", "GET", undefined, token);
    return r.passkeys ?? [];
  } catch {
    return null;
  }
}

/** 移除一把通行金鑰（設定頁「快速登入」→ 移除）。 */
export async function deletePasskey(id: string): Promise<void> {
  const token = await centralToken();
  if (!token) throw new CentralError(401, "no_login", "請先登入");
  await central(`/v1/me/passkeys/${encodeURIComponent(id)}`, "DELETE", undefined, token);
}

/** 這位會員有沒有建立過通行金鑰。讀不到（沒登入、連不上）回 null＝不要打擾他。 */
export async function hasPasskey(): Promise<boolean | null> {
  try {
    const token = await centralToken();
    if (!token) return null;
    const r = await central<{ has_passkey: boolean }>("/v1/me/passkeys", "GET", undefined, token);
    return r.has_passkey === true;
  } catch {
    return null;
  }
}

/** 建立通行金鑰（一定要在使用者按按鈕的那一下直接呼叫）。成功（含已經有了）回 true；失敗丟出錯誤（登入後的建立畫面不顯示錯誤，直接進入 App）。 */
export async function registerPasskey(): Promise<true> {
  const token = await centralToken();
  if (!token) throw new CentralError(401, "no_login", "請先登入");
  type Opt = { challenge: string; rp: { id?: string; name: string }; user: { id: string; name: string; displayName: string }; excludeCredentials?: { id: string; type: string; transports?: string[] }[] } & Record<string, unknown>;
  const raw = await central<Opt | { publicKey: Opt }>("/v1/me/passkeys/register/options", "POST", {}, token);
  const o = ("publicKey" in raw ? raw.publicKey : raw) as Opt;
  const publicKey = {
    ...o,
    challenge: b64uToBytes(o.challenge),
    user: { ...o.user, id: b64uToBytes(o.user.id) },
    excludeCredentials: (o.excludeCredentials ?? []).map((c) => ({ ...c, id: b64uToBytes(c.id) })),
  } as unknown as PublicKeyCredentialCreationOptions;
  const cred = (await globalThis.navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!cred) throw Object.assign(new Error("cancelled"), { name: "NotAllowedError" });
  const res = cred.response as AuthenticatorAttestationResponse;
  try {
    await central(
      "/v1/me/passkeys/register/verify",
      "POST",
      {
        credential_id: bytesToB64u(cred.rawId),
        client_data_json: bytesToB64u(res.clientDataJSON),
        authenticator_data: bytesToB64u(res.getAuthenticatorData?.()),
        public_key: bytesToB64u(res.getPublicKey?.()),
        alg: res.getPublicKeyAlgorithm?.(),
        name: deviceLabelWeb(),
      },
      token,
    );
  } catch (e) {
    if (e instanceof CentralError && (e.status === 409 || e.code === "passkey_exists")) return true; // 已經有了＝成功
    throw e;
  }
  return true;
}

/** 用通行金鑰登入（還沒登入時，登入畫面最上面那顆鈕）。成功回 true；取消或失敗回 false（留在登入畫面）。 */
export async function signInWithPasskey(): Promise<boolean> {
  try {
    const o = await central<{ challenge: string; rpId: string; userVerification?: UserVerificationRequirement; timeout?: number }>("/v1/auth/passkey/options", "POST", { app_id: APP_ID });
    const cred = (await globalThis.navigator.credentials.get({ publicKey: { challenge: b64uToBytes(o.challenge) as BufferSource, rpId: o.rpId, userVerification: o.userVerification ?? "required", timeout: o.timeout } })) as PublicKeyCredential | null;
    if (!cred) return false;
    const res = cred.response as AuthenticatorAssertionResponse;
    const data = await central<SignIn>("/v1/auth/passkey/verify", "POST", {
      app_id: APP_ID,
      credential_id: bytesToB64u(cred.rawId),
      client_data_json: bytesToB64u(res.clientDataJSON),
      authenticator_data: bytesToB64u(res.authenticatorData),
      signature: bytesToB64u(res.signature),
      device_label: deviceLabelWeb(),
    });
    if (data.user.status !== "active") return false;
    await remember(data);
    return true;
  } catch {
    return false;
  }
}
