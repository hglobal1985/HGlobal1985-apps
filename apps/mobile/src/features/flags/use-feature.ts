import { useEffect, useState } from "react";
import { api } from "@/api/client";
import { useSession } from "@/state/session";

/**
 * 功能開關（杜杜龍 2026-12-13）：`useFeature("key")` 回傳這個功能對目前的人是否開著（還沒讀到之前一律 false＝維持舊畫面）。
 * 開關在「設定 › 預覽版與功能開關」；清單登記在 contract/ui-config.ts 的 FEATURE_FLAGS。同一個登入身分只讀一次，換人（登入、登出、檢視身份）重讀。
 */
let cache: { who: string; on: Set<string> } | null = null;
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
  return !!cache && cache.who === who && cache.on.has(key);
}
