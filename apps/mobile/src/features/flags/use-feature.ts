import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { useSession } from "@/state/session";

/**
 * 功能開關（杜杜龍 2026-12-13）：`useFeature("key")` 回傳這個功能對目前的人是否開著（還沒讀到之前一律 false＝維持舊畫面）。
 * 開關在「設定 › 預覽版與功能開關」；清單登記在 contract/ui-config.ts 的 FEATURE_FLAGS。同一個登入身分只讀一次，換人（登入、登出、檢視身份）重讀。
 */
let cache: { who: string; on: Set<string> } | null = null;
/**
 * 上次讀到的開關結果記在這台裝置（杜杜龍 2026-12-15：回報鈕要第一個出現，不能等伺服器回應；頁面整個出不來時也要能回報）。
 * 還沒向伺服器問到之前先用這份；問到後立刻換成最新的並存回來。只影響畫面先顯示什麼，伺服器收回報時仍會再檢查開關。
 */
const LAST_KEY = "hglobal:learn:features-last";
const lastOn = (): Set<string> => {
  try {
    return new Set(JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(LAST_KEY)) || "[]") as string[]);
  } catch {
    return new Set();
  }
};
const saveLast = (on: Set<string>) => {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(LAST_KEY, JSON.stringify([...on]));
  } catch {
    /* 存不了就算了 */
  }
};
let loading: Promise<Set<string>> | null = null;
let loadingWho = "";
const listeners = new Set<() => void>();

function load(who: string): Promise<Set<string>> {
  if (loading && loadingWho === who) return loading;
  loadingWho = who;
  loading = api<{ on: string[] }>("GET", "/feature-flags")
    .then((r) => new Set(r.on))
    .catch(() => new Set<string>())
    .then((on) => {
      cache = { who, on };
      saveLast(on);
      listeners.forEach((l) => l());
      return on;
    });
  return loading;
}

/** 設定頁改了開關後呼叫：全站重讀。 */
export function refreshFeatures(): void {
  const who = cache?.who ?? loadingWho;
  cache = null;
  loading = null;
  void load(who);
}

export function useFeature(key: string): boolean {
  const { member } = useSession();
  const who = member ? `${member.sub}:${member.viewAs ? "v" : ""}` : "guest";
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    if (!cache || cache.who !== who) void load(who);
    return () => void listeners.delete(l);
  }, [who]);
  return cache && cache.who === who ? cache.on.has(key) : lastOn().has(key);
}
