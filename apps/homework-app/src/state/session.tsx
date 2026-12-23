/** 登入狀態、啟動檢查、資料讀取小工具。 */
import { useFocusEffect } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import type { Me } from "@homework/contract";
import { api, ApiError } from "@/api/client";
import { appConfig, currentMember, handleWebReturn, olderThan, onAuthChange, restore, restoreDev, ssoCheck, type AppStatus } from "@/central/auth";
import { APP_VERSION } from "@/central/config";
import { flash } from "@/kit";

type Gate = "ok" | "paused" | "killed" | "update";
type Session = {
  ready: boolean;
  signedIn: boolean;
  me: Me | null;
  gate: Gate;
  reloadMe: () => Promise<void>;
  deleted: boolean;
  /** 共用元件（下拉重新整理）用：目前登入的會員、重新讀會員資料、讓所有頁面重讀資料。 */
  member: Me | null;
  refreshMember: (maxAgeMs?: number) => Promise<void>;
  invalidate: () => void;
  version: number;
  /** 從中央登入回來後要去的頁面（/auth/done 處理完導回這裡）。 */
  returnTo: string | null;
};
const Ctx = createContext<Session>({ ready: false, signedIn: false, me: null, gate: "ok", reloadMe: async () => {}, deleted: false, member: null, refreshMember: async () => {}, invalidate: () => {}, version: 0, returnTo: null });
export const useSession = () => useContext(Ctx);

function gateOf(s: AppStatus | null): Gate {
  if (!s) return "ok";
  if (s.status === "killed") return "killed";
  if (s.status === "paused") return "paused";
  if (olderThan(APP_VERSION, s.min_version)) return "update";
  return "ok";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [gate, setGate] = useState<Gate>("ok");
  const [deleted] = useState(false);
  const [version, setVersion] = useState(0);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const invalidate = useCallback(() => setVersion((v) => v + 1), []);

  // 會員中心或伺服器這次沒有回答：登入還在，背景隔幾秒再問，問到就補上（2026-12-23）；連續問不到就越隔越久。
  const again = useRef<{ timer: ReturnType<typeof setTimeout> | null; tries: number }>({ timer: null, tries: 0 });
  const reloadMe = useCallback(async () => {
    if (again.current.timer) clearTimeout(again.current.timer);
    again.current.timer = null;
    const who = currentMember();
    if (!who) {
      setMe(null);
      return;
    }
    let sure = false;
    try {
      const m = await api<Me>("GET", "/me");
      sure = !m.unsure;
      // 有一項還不知道：管理按鈕與基本資料沿用上一次問到的，不可以突然消失。
      setMe((old) => (m.unsure && old?.memberId === m.memberId ? { ...m, superAdmin: m.superAdmin || old.superAdmin, staff: m.staff || old.staff, rank: m.rank ?? old.rank, country: m.country ?? old.country, profile: { ...m.profile, rank: m.profile.rank ?? old.profile.rank, center: m.profile.center ?? old.profile.center, memberNo: m.profile.memberNo ?? old.profile.memberNo, uplinePlatinum: m.profile.uplinePlatinum ?? old.profile.uplinePlatinum, uplineDiamond: m.profile.uplineDiamond ?? old.profile.uplineDiamond } } : m));
    } catch (e) {
      sure = e instanceof ApiError && e.status === 401; // 明確說沒登入：不必再問
    }
    const waits = [5000, 15_000, 60_000, 120_000];
    if (sure) again.current.tries = 0;
    else if (again.current.tries < waits.length) again.current.timer = setTimeout(() => void reloadMe(), waits[again.current.tries++]);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      // 啟動檢查（維護／停用／版本）與還原登入同時進行，不再一個等一個（原本多等一趟往中央的來回，進 App 慢的原因之一）
      const cfg = appConfig();
      let back: string | null = null;
      let loginErr: string | null = null;
      try {
        const r = await handleWebReturn();
        if (r?.back === "") return; // 正在導向中央（共用登入）
        back = r?.back ?? null;
      } catch (e) {
        loginErr = (e as Error).message;
      }
      const ok = restoreDev() || (await restore());
      if (loginErr && !ok) flash(loginErr, undefined, true); // 其實已經登入就不顯示錯誤（例如重複回傳）
      // 會員中心連不上時最多等 2.5 秒就先進 App，問到了再補（不可以讓開 App 卡在這裡）。
      void cfg.then((st) => alive && st && setGate(gateOf(st)));
      await Promise.race([cfg, new Promise((r) => setTimeout(r, 2500))]);
      if (!alive) return;
      if (await ssoCheck()) return; // 網頁版導向中央詢問共用登入
      setSignedIn(ok || !!currentMember());
      if (back) setReturnTo(back);
      setReady(true);
    })();
    const off = onAuthChange(() => {
      setSignedIn(!!currentMember());
      void reloadMe();
    });
    const sub = AppState.addEventListener("change", async (s) => {
      if (s !== "active") return;
      const st = await appConfig();
      if (st) setGate(gateOf(st)); // 沒有回答就維持現在的畫面
      if (Platform.OS !== "web") await ssoCheck();
    });
    return () => {
      alive = false;
      off();
      sub.remove();
    };
  }, [reloadMe]);

  useEffect(() => {
    if (signedIn) void reloadMe();
    else {
      setMe(null);
      dataCache.clear();
    }
  }, [signedIn, reloadMe]);

  return <Ctx.Provider value={{ ready, signedIn, me, gate, reloadMe, deleted, member: me, refreshMember: reloadMe, invalidate, version, returnTo }}>{children}</Ctx.Provider>;
}

/** 讀過的資料先留一份：下次進同一個畫面立刻有畫面可看，背景再重讀更新（不再每次都轉圈讀好幾秒）。登出就清空。 */
const dataCache = new Map<string, unknown>();

/** 預先讀好資料放進快取（例如在交誼廳先讀後花園），之後進那個畫面立刻有資料；失敗就算了。 */
export function prefetch(path: string): void {
  void api("GET", path).then((d) => dataCache.set(path, d)).catch(() => undefined);
}

/** 讀資料：進入畫面時讀取，回到畫面時自動重讀。 */
export function useData<T>(path: string | null): { data: T | null; error: string | null; loading: boolean; reload: () => Promise<void>; set: (d: T) => void } {
  const [data, setDataRaw] = useState<T | null>(() => (path && dataCache.has(path) ? (dataCache.get(path) as T) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!(path && dataCache.has(path)));
  const setData = useCallback((d: T | null) => {
    if (pathRef.current && d !== null) dataCache.set(pathRef.current, d);
    setDataRaw(d);
  }, []);
  const { version } = useContext(Ctx);
  const pathRef = useRef(path);
  pathRef.current = path;
  const reload = useCallback(async () => {
    if (!pathRef.current) return;
    try {
      const d = await api<T>("GET", pathRef.current);
      setData(d);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [setData]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload, path, version]),
  );
  return { data, error, loading, reload, set: setData };
}
