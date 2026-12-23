import AsyncStorage from "@react-native-async-storage/async-storage";
import { endModeLinkForMember } from "@/lib/mode-link";
import { useFocusEffect } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { setFeatureTrackSignedIn } from "@/lib/feature-track";
import { markOwnerDevice } from "@/lib/usage";
import { reportClientError } from "@/lib/error-report";
import { detachPush } from "@/lib/web-push";
import { clearCentral, redeemTransferFromUrl, handleWebSsoReturn, hasCentralSession, nativeSsoCheck, refresh as refreshCentral, signInWith, type AuthProvider, signOutCentral, webSsoCheck, webSsoCheckDue, onCentralMemberChanged } from "@/api/central";
import { RequestError, api, cachedGet, clearApiCache, guestViewing, loadToken, setViewAs, peekCache, prefetchCommon, saveToken, type Member } from "@/api/client";

/**
 * 登入狀態、資料重新整理訊號與（Web 限定的）報名清單。
 * 正式登入：中央會員（Google）；內部測試另有模擬會員（伺服器開啟 DEMO_LOGIN 時才可用）。
 * 任何會改變資料的動作完成後呼叫 `invalidate()`，所有畫面會重新抓資料。
 */
type Session = {
  ready: boolean;
  member: Member | null;
  /** returnTo：登入完成後要回到的頁面。 */
  /** 登入（預設 Google；LINE／Apple 走同一套流程，串接指令 2026-12-20.1）。 */
  signInGoogle: (returnTo?: string, provider?: AuthProvider) => Promise<void>;
  signInDemo: (sub: string) => Promise<void>;
  /** Web 登入回來後（/auth/done）重新載入會員。 */
  reloadMember: () => Promise<void>;
  /** 重新向會員中心拿最新的會員資料與獎銜（下拉重新整理、進入設定頁用）；距離上次更新不到 minGapMs 毫秒就略過。 */
  refreshMember: (minGapMs?: number) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** 中央會員：App 內直接刪除帳號（中央串接指令 2026-11-23.3）；reauthToken 來自剛完成的重新驗證。成功後本機資料、登入全部清掉。 */
  deleteCentralAccount: () => Promise<void>;
  version: number;
  invalidate: () => void;
  cart: string[];
  setCart: (ids: string[]) => void;
  /** Web 共用登入回傳（/auth/sso）處理完後要前往的頁面。 */
  ssoNext: string | null;
};

const SessionContext = createContext<Session | null>(null);
const CART_KEY = "hglobal:learn:cart";
/**
 * 上次登入的會員（杜杜龍 2026-12-04 健康檢查：開 App 要等「向會員中心確認登入」0.7～3 秒，所有要登入的頁面都卡在讀取動畫）。
 * 手機上有登入憑證、也記得上次是誰：先用上次的資料把畫面開起來，同時照常向伺服器確認；確認結果不同（被登出、換人）就立刻換掉並重抓資料。
 * 伺服器每個請求本來就會自己驗證身分，這份記錄只影響畫面先顯示什麼。獎銜相關欄位只放記憶體，不存手機。
 */
const MEMBER_KEY = "hglobal:learn:last-member";
async function readLastMember(): Promise<Member | null> {
  try {
    const raw = await AsyncStorage.getItem(MEMBER_KEY);
    const m = raw ? (JSON.parse(raw) as Member) : null;
    return m && typeof m.sub === "string" && m.sub ? m : null;
  } catch {
    return null;
  }
}
function saveLastMember(m: Member | null) {
  if (!m) return void AsyncStorage.removeItem(MEMBER_KEY).catch(() => undefined);
  const { rankLabel: _l, rankBadge: _b, ...rest } = m;
  void _l;
  void _b;
  AsyncStorage.setItem(MEMBER_KEY, JSON.stringify({ ...rest, rank: m.demo ? m.rank : null })).catch(() => undefined);
}

/**
 * 取得目前登入的會員。連線失敗時重試一次；仍失敗回傳 "offline"（不可因此清除登入）。
 * 伺服器說「未登入」、但這台裝置還留著會員中心的登入：先換一張新的短期憑證再問一次，不要讓使用者看起來被登出（2026-11-21）；
 * 換不到、而登入沒有被會員中心明確拒絕，就當成連不上（杜杜龍 2026-12-12 永久指示）。
 */
async function fetchMember(): Promise<Member | null | "offline"> {
  const m = await askMember();
  if (m !== null || guestViewing() || (await loadToken()) || !(await hasCentralSession())) return m;
  if (await refreshCentral()) {
    const again = await askMember();
    if (again !== null) return again;
  }
  return (await hasCentralSession()) ? "offline" : null;
}
async function askMember(): Promise<Member | null | "offline"> {
  for (let i = 0; i < 2; i++) {
    try {
      // fresh=1：每次開啟 App、重新整理、回到前景都向會員中心拿最新資料（獎銜剛審核通過時才會立刻更新）。
      return (await api<{ member: Member | null }>("GET", "/me?fresh=1")).member;
    } catch (e) {
      if (e instanceof RequestError && e.code === "identity_busy") break; // 已經照伺服器說的秒數等過、再送過一次
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  return "offline";
}
const known = (m: Member | null | "offline"): Member | null => (m === "offline" ? null : m);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [member, setMember] = useState<Member | null>(null);
  const [version, setVersion] = useState(0);
  const [cart, setCartState] = useState<string[]>([]);
  const [ssoNext, setSsoNext] = useState<string | null>(null);

  useEffect(() => {
    // 跟登入檢查同時開始抓公開資料，頁面一出現就有內容（不必等 /me 回來才開始）。
    // 這次會先去會員中心做共用登入檢查（整頁離開再回來）時不預先抓：回來後頁面會重新載入，先抓的會白費。
    if (Platform.OS === "web" && !webSsoCheckDue()) prefetchCommon(globalThis.location?.pathname ?? "/");
    (async () => {
      const raw = await AsyncStorage.getItem(CART_KEY).catch(() => null);
      if (raw) setCartState(JSON.parse(raw) as string[]);
      // 主畫面 App 第一次打開：網址帶著一次性通行證（?t=…，加入主畫面時 manifest 帶進來的）就先兌換成登入（串接指令 2026-12-15.4，檢查清單 83）。
      if (Platform.OS === "web") await redeemTransferFromUrl().catch(() => false);
      // 檢視身份選「訪客」（杜杜龍 2026-12-16）：直接用沒登入的畫面，不做任何登入檢查、不動登入憑證與上次的會員記錄。
      if (guestViewing()) return void setMember(null);
      const demo = await loadToken();
      const hasCentral = !demo && (await hasCentralSession());
      let optimistic: Member | null = null;
      if ((demo || hasCentral) && globalThis.location?.pathname !== "/auth/sso") {
        optimistic = await readLastMember();
        if (optimistic) {
          setMember(optimistic);
          setReady(true);
        }
      }
      const first = demo || hasCentral ? await fetchMember() : null;
      // 只有伺服器明確回覆「未登入」才清除；連線失敗時保留登入，下次再試。
      if (demo && first === null) await saveToken(null);
      // 連不上伺服器（不是「未登入」）：先維持上次的會員畫面，不要讓人看起來被登出。
      let m = first === "offline" && optimistic ? optimistic : known(first);
      if (first === "offline") setAskAgain(1);
      // 手機共用登入（iPhone）：在別的 H-Global1985 App 登入過就自動登入；在別的 App 登出或換人就跟著變（杜杜龍 2026-11-27）。
      if (Platform.OS !== "web" && !demo && (await nativeSsoCheck())) m = known(await fetchMember());
      if (Platform.OS === "web" && !m?.demo) {
        // 共用登入：處理會員中心回傳，或（5 分鐘節流）詢問這個瀏覽器目前登入的會員。
        if (globalThis.location?.pathname === "/auth/sso") {
          const r = await handleWebSsoReturn(m?.sub ?? null);
          if (r.changed) m = known(await fetchMember());
          setSsoNext(r.next);
        } else if (!m && first !== "offline") {
          // 本機沒有登入：先在背景問中央「這個瀏覽器還記得誰」（串接指令 2026-12-20.3）；記得就直接登入，不離開頁面。
          const r = await webSsoCheck();
          if (r === "redirecting") return "redirecting";
          if (r === "restored") m = known(await fetchMember());
        }
        // 已經登入：不再每開一個分頁就跳去會員中心檢查（杜杜龍 2026-11-21：以前每次都整頁重新載入一次）。
        // 在會員中心登出所有裝置時，這裡的登入憑證會在下次換發時失效、自動變成未登入。
      }
      setMember(m);
    })().then((r) => r !== "redirecting" && setReady(true), () => setReady(true));
  }, []);

  const invalidate = useCallback(() => setVersion((v) => v + 1), []);
  const setCart = useCallback((ids: string[]) => {
    setCartState(ids);
    AsyncStorage.setItem(CART_KEY, JSON.stringify(ids)).catch(() => undefined);
  }, []);
  const lastFetch = useRef(Date.now());
  // 開啟時會員中心或伺服器沒有回答（不是「未登入」）：登入還在，背景隔幾秒再問，問到就補上會員畫面，不用使用者重新整理（2026-12-23）。
  const [askAgain, setAskAgain] = useState(0);
  useEffect(() => {
    const waits = [4000, 10_000, 30_000, 60_000, 120_000];
    if (!askAgain || askAgain > waits.length) return;
    let live = true;
    const t = setTimeout(async () => {
      if (!live || guestViewing()) return;
      const m = await fetchMember();
      if (!live) return;
      if (m === "offline") return setAskAgain((n) => n + 1);
      lastFetch.current = Date.now();
      if (!m) return; // 明確說沒登入：交給原本的登入流程（下次開啟時判斷），這裡不動畫面
      setMember(m);
      setAskAgain(0);
      setVersion((v) => v + 1);
    }, waits[askAgain - 1]);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [askAgain]);
  const reloadMember = useCallback(async () => {
    lastFetch.current = Date.now();
    const m = await fetchMember();
    // 連不上伺服器（更新中、網路不穩）：保留目前的登入畫面，不要讓人看起來被登出（杜杜龍 2026-12-12 永久指示）。
    if (m === "offline") return invalidate();
    setMember(m);
    invalidate();
  }, [invalidate]);
  // 帳號被管理員合併：換 Token 時發現會員編號變了，重新讀會員資料（不登出）。
  useEffect(() => onCentralMemberChanged(() => void reloadMember()), [reloadMember]);
  const memberSub = member?.sub;
  setFeatureTrackSignedIn(!!memberSub);
  // 用 LINE 登入（或連結了 LINE）的會員：自動綁定 Line雲端頻道，不用再傳會員編號（杜杜龍 2026-12-20）。一天最多問一次；測試身分、檢視身份不做。
  const autoBindable = !!memberSub && !member?.demo && !member?.viewAs;
  useEffect(() => {
    if (autoBindable && memberSub) void import("@/features/login/line-auto-bind").then((m) => m.autoBindLine(memberSub));
  }, [autoBindable, memberSub]);
  // 記住這次的會員（下次開 App 先顯示）；登入檢查確定沒登入才清掉。
  useEffect(() => {
    if (member) {
      if (!member.viewAs) saveLastMember(member); // 檢視身份時不把別人的資料記成「下次開 App 先顯示的會員」
      endModeLinkForMember(); // 分享網址帶的模式，已登入的人不套用
    } else if (ready && !guestViewing()) saveLastMember(null); // 用訪客身份檢視時不清掉本人的記錄
  }, [member, ready]);
  // 換帳號（登入、登出）時清掉讀取快取；開啟網站、登入檢查剛完成那一次不清（預先抓的資料已經帶著憑證）。
  const settledSub = useRef<{ sub: string | undefined } | null>(null);
  useEffect(() => {
    if (!ready) return;
    if (settledSub.current && settledSub.current.sub !== memberSub) clearApiCache();
    settledSub.current = { sub: memberSub };
  }, [ready, memberSub]);
  const refreshMember = useCallback(
    async (minGapMs = 0) => {
      if (!memberSub || Date.now() - lastFetch.current < minGapMs) return;
      lastFetch.current = Date.now();
      const m = await fetchMember();
      if (m && m !== "offline" && m.sub === memberSub) {
        setMember(m);
        invalidate();
      }
    },
    [memberSub, invalidate],
  );
  // 回到 App／網頁（切回分頁、從背景回來）時，距離上次更新超過 10 分鐘才重新向伺服器（會員中心）拿一次最新的會員資料與獎銜；獎銜很少變動，不用頻繁詢問。
  // 開啟、重新整理一律立刻更新；App 沒有重新整理鈕，改用「下拉重新整理」（Screen）與「進入設定頁」（me.tsx）。
  // 管理員登入：記下「這是杜杜龍本人的裝置／網路」，之後的操作不列入使用統計（杜杜龍 2026-11-23）。
  const isAdminMember = member?.role === "admin";
  useEffect(() => {
    if (isAdminMember) markOwnerDevice();
  }, [isAdminMember, memberSub]);
  useEffect(() => {
    if (!memberSub) return;
    const sub = AppState.addEventListener("change", (st) => st === "active" && void refreshMember(10 * 60_000));
    const onVisible = () => globalThis.document?.visibilityState === "visible" && void refreshMember(10 * 60_000);
    globalThis.document?.addEventListener?.("visibilitychange", onVisible);
    return () => {
      sub.remove();
      globalThis.document?.removeEventListener?.("visibilitychange", onVisible);
    };
  }, [memberSub, refreshMember]);
  // 手機 App 每次回到前景也做一次共用登入檢查（中央串接指令 三、2）。
  const isDemo = !!member?.demo;
  useEffect(() => {
    if (Platform.OS === "web" || isDemo) return;
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active") return;
      void nativeSsoCheck().then(async (changed) => {
        if (!changed) return;
        setMember(known(await fetchMember()));
        invalidate();
      });
    });
    return () => sub.remove();
  }, [isDemo, invalidate]);
  const signInGoogle = useCallback(async (returnTo = "/", provider: AuthProvider = "google") => {
    if (guestViewing()) setViewAs(null); // 用訪客身份檢視時按登入＝結束檢視
    await saveToken(null);
    const result = await signInWith(provider, returnTo);
    if (result !== "ok") return;
    const m = known(await fetchMember());
    if (!m) throw Error("登入沒有成功，請再試一次");
    setMember(m);
    setCart([]);
    invalidate();
  }, [invalidate, setCart]);
  const signInDemo = useCallback(
    async (sub: string) => {
      await clearCentral("signout"); // 改用測試身分＝本人登出
      const r = await api<{ token: string; member: Member }>("POST", "/auth/demo", { sub });
      await saveToken(r.token);
      setMember(r.member);
      setCart([]);
      invalidate();
    },
    [invalidate, setCart],
  );
  const signOut = useCallback(async () => {
    await detachPush(); // 這支裝置不再收這位會員的通知（最多等 2 秒；手機的通知權限留著，下次登入自動接上）
    if (member?.demo) await api("POST", "/auth/logout").catch(() => undefined);
    else {
      await signOutCentral(true); // 「登出所有 App」：中央會結束這位會員所有 App、所有裝置與會員中心網站的登入
      // 網頁版：登出時已帶 Cookie 呼叫中央，中央會一起忘掉這個瀏覽器，不必再整頁跳去會員中心（串接指令 2026-12-20.3）。
    }
    await saveToken(null);
    setMember(null);
    setCart([]);
    invalidate();
  }, [invalidate, setCart, member?.demo]);
  /** 刪除本 App 的學習資料並登出；中央會員帳號本身由「會員中心」的官方流程刪除。 */
  const deleteAccount = useCallback(async () => {
    await api("DELETE", "/me");
    if (!member?.demo) await signOutCentral();
    await saveToken(null);
    setMember(null);
    setCart([]);
    invalidate();
  }, [invalidate, setCart, member?.demo]);

  const deleteCentralAccount = useCallback(
    async () => {
      await api("POST", "/me/delete-account", {}); // 伺服器：中央刪除成功才清本 App 資料；失敗會丟出中央的白話原因
      await clearCentral("signout"); // 本人刪除帳號＝本人登出
      await saveToken(null);
      setMember(null);
      setCart([]);
      clearApiCache();
      invalidate();
    },
    [invalidate, setCart],
  );

  const value = useMemo(
    () => ({ ready, member, signInGoogle, signInDemo, reloadMember, refreshMember, signOut, deleteAccount, deleteCentralAccount, version, invalidate, cart, setCart, ssoNext }),
    [ready, member, signInGoogle, signInDemo, reloadMember, refreshMember, signOut, deleteAccount, deleteCentralAccount, version, invalidate, cart, setCart, ssoNext],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw Error("useSession 必須在 SessionProvider 內使用");
  return s;
}

/** 讀取 API 資料：登入狀態改變、資料被異動、或畫面回到前景時自動重新抓取。 */
/** early：公開資料不必等登入狀態載入完成，頁面一開就先抓。 */
export function useApi<T>(path: string | null, opts: { early?: boolean } = {}): { data: T | undefined; error: string | null; loading: boolean; reload: () => void } {
  const { version, member, ready } = useSession();
  const [data, setData] = useState<T | undefined>(() => (path ? peekCache<T>(path) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !(path && peekCache(path) !== undefined));
  const seq = useRef(0);
  // 不再等登入檢查（/me）完成才抓資料：請求本來就會帶著登入憑證，伺服器自己判斷；登入狀態確定後只有「換了帳號」才重抓。
  // maxAge：多久內抓過的就直接用（0＝一定重抓：重新整理、資料異動、換帳號）。
  const load = useCallback((maxAge: number, fresh = false) => {
    if (!path) return;
    const id = ++seq.current;
    // fresh＝換了人（登入、登出、檢視身份切換）：不可先拿快取裡前一個人的資料出來顯示。
    const hit = fresh ? undefined : peekCache<T>(path);
    if (hit !== undefined) {
      setData(hit);
      setLoading(false);
    } else setLoading(true);
    cachedGet<T>(path, maxAge)
      .then((d) => {
        if (id !== seq.current) return;
        setData(d);
        setError(null);
      })
      .catch((e: Error) => id === seq.current && setError(e.message))
      .finally(() => id === seq.current && setLoading(false));
  }, [path]);
  const loadedOnce = useRef(false);
  // 會員中心太慢（2.5 秒還沒決定要不要跳轉）就不等了，照常抓資料。
  const [ssoGiveUp, setSsoGiveUp] = useState(false);
  useEffect(() => {
    if (ready) return;
    const t = setTimeout(() => !loadedOnce.current && setSsoGiveUp(true), 2500);
    return () => clearTimeout(t);
  }, [ready]);
  // 這個畫面目前是否在最上層（切到別的分頁、被別頁蓋住時為 false）。
  const focusedNow = useRef(true);
  // 資料異動（invalidate）時這個畫面不在最上層：先記著「過期」，等使用者回到這個畫面才重抓（杜杜龍 2026-12-04 健康檢查：
  // 以前一有異動，背景裡所有分頁、所有頁面同時重抓、重畫，手機會卡）。
  const stale = useRef(false);
  const last = useRef<{ path: string | null; sub: string | undefined; version: number; settled: boolean } | null>(null);
  useEffect(() => {
    // 這次開頁面會先整頁跳去會員中心做共用登入檢查：先不抓（跳回來會重新載入，現在抓的都白費，2026-11-21）。
    if (!ready && !ssoGiveUp && !loadedOnce.current && webSsoCheckDue()) return;
    const sub = member?.sub;
    const prev = last.current;
    if (!prev || prev.path !== path) {
      // 不用抓了（path 變成 null，例如檢視身份時不抓本人的資料）：清掉手上的舊資料，不要繼續顯示前一個人的（杜杜龍 2026-12-12 回報頭像不同步）。
      if (!path) {
        seq.current++;
        setData(undefined);
        setLoading(false);
      }
      // 第一次（或換了要抓的資料）：10 秒內剛抓過（例如開機預先抓的）就直接用。
      last.current = { path, sub, version, settled: ready };
      loadedOnce.current = true;
      load(10_000);
      return;
    }
    if (!ready) return;
    if (!prev.settled) {
      // 「登入檢查剛完成」那一刻不重抓（第一次請求已經帶著憑證）；只有這段期間資料有異動才補抓。
      const changed = prev.version !== version;
      last.current = { path, sub, version, settled: true };
      if (changed) load(0);
      return;
    }
    if (prev.sub !== sub) {
      // 換了帳號（登入、登出、檢視身份切換）：先清掉前一個人的資料，再一定重抓（杜杜龍 2026-12-12）。
      last.current = { path, sub, version, settled: true };
      setData(undefined);
      load(0, true);
      return;
    }
    if (prev.version !== version) {
      last.current = { ...prev, version };
      if (focusedNow.current) load(0);
      else stale.current = true;
    }
    // ssoGiveUp 變動本身不重抓（以前會讓開站時整批資料重抓一次）。
  }, [load, path, version, member?.sub, ready, ssoGiveUp]);
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focusedNow.current = true;
      // 回到這個畫面：有過期就重抓；否則 30 秒內抓過的直接用，不再每切一次頁就整批重抓。
      if (focused.current) {
        load(stale.current ? 0 : 30_000);
        stale.current = false;
      }
      focused.current = true;
      return () => {
        focusedNow.current = false;
      };
    }, [load]),
  );
  const reload = useCallback(() => load(0), [load]);
  // 讀取超過 12 秒還沒有資料（杜杜龍 2026-11-24 回報至尊模式「學習中」一直轉圈、本機重現不出來）：自動重抓一次，並把當時狀態回報到錯誤紀錄，方便追查。
  const stuck = !!path && data === undefined && !error && (loading || !ready);
  useEffect(() => {
    if (!stuck) return;
    const t = setTimeout(() => {
      reportClientError("stuck", new Error(`讀取超過 12 秒：${path}`), JSON.stringify({ ready, loading, signedIn: !!member, ssoGiveUp, loadedOnce: loadedOnce.current, seq: seq.current }));
      load(0);
    }, 12_000);
    return () => clearTimeout(t);
  }, [stuck]); // eslint-disable-line react-hooks/exhaustive-deps
  void opts;
  // 沒有要抓的資料（path 為 null，例如訪客、沒有權限）＝不是「讀取中」，以免畫面一直轉圈（2026-11-21）。
  return { data, error, loading: !!path && (loading || (!ready && data === undefined)), reload };
}
