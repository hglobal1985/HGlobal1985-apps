import { api } from "@/api/client";
import { authProviders } from "@/api/central";

/**
 * 用 LINE 登入（或在帳號設定連結了 LINE）的會員，自動綁定 LINE 雲頻道（杜杜龍 2026-12-20）。
 * 伺服器向會員中心讀這位會員的 LINE userId 再綁（POST /line/auto-bind），畫面不送任何 LINE 資料。
 * 已經綁在別人身上的 LINE、寰宇創辦人都不動（伺服器判斷）。會員中心還沒開通 LINE 登入時什麼都不做。
 * force＝剛連結 LINE：不管今天問過沒有都再問一次。
 */
const KEY = "hg-line-auto-bind";
export async function autoBindLine(sub: string, force = false): Promise<boolean> {
  const today = new Date().toISOString().slice(0, 10);
  const mark = `${sub}:${today}`;
  try {
    if (!force && globalThis.localStorage?.getItem(KEY) === mark) return false;
  } catch {
    /* 沒有 localStorage：照樣問 */
  }
  if (!(await authProviders()).includes("line")) return false;
  try {
    const r = await api<{ bound: boolean; fresh?: boolean }>("POST", "/line/auto-bind", {});
    try {
      globalThis.localStorage?.setItem(KEY, mark);
    } catch {
      /* 記不住就算了 */
    }
    return !!r.fresh;
  } catch {
    return false;
  }
}
