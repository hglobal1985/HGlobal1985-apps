import { useEffect } from "react";
import { Platform } from "react-native";
import { api } from "@/api/client";
import { isSuperAdmin } from "@/lib/roles";
import { useSession } from "@/state/session";

const KEY = "hglobal:title-sync-day";
/**
 * 全站手動職稱彙整到上台者會員基本資料（杜杜龍 2026-12-10，後端 core/title-sync.ts）：
 * 超級管理員每天第一次打開 App 時在背景整批同步一次（會員的職稱要用他的登入寫中央）；平常存教材時也會即時同步那幾位。畫面不顯示任何東西。
 */
export function TitleSyncDaily() {
  const { member } = useSession();
  const superAdmin = isSuperAdmin(member);
  useEffect(() => {
    if (!superAdmin || Platform.OS !== "web" || typeof localStorage === "undefined") return;
    const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    if (localStorage.getItem(KEY) === today) return;
    const t = setTimeout(() => {
      api("POST", "/admin/sharers/sync-titles")
        .then(() => localStorage.setItem(KEY, today))
        .catch(() => undefined);
    }, 5000); // 等首頁載完再做，不搶開頁速度
    return () => clearTimeout(t);
  }, [superAdmin]);
  return null;
}
