import { Platform } from "react-native";

/**
 * 開站當下就知道「這個瀏覽器登入的是誰」（杜杜龍 2026-12-22：短影音第一支要更快）。只讀不寫，也不當作身分證明——
 * 只用來挑出這位會員自己的短影音秒開快取；真正的身分一律由伺服器驗證。這筆記錄確定登出時會清掉，沒有就回空字串（訪客）。
 */
export const BOOT_SUB: string = (() => {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return "";
  try {
    const view = sessionStorage.getItem("hglobal:learn:view-as");
    if (view) return view === "guest" ? "" : view;
    const m = JSON.parse(localStorage.getItem("hglobal:learn:last-member") ?? "null") as { sub?: string } | null;
    return typeof m?.sub === "string" ? m.sub : "";
  } catch {
    return "";
  }
})();
