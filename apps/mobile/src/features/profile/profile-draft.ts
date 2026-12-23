import { Platform } from "react-native";

/**
 * 填資料「打到一半」的草稿（杜杜龍 2026-12-23，規則見 docs/rules/member-central.md「填到一半的內容會保留」）：
 * 選過的身份、還沒儲存的欄位先記在這支手機；畫面被重新載入、切去 LINE 查名字再回來、關掉再開，都接著填，不用重來。
 * 只記「和已儲存的不一樣」的欄位（會員中心的新資料照樣會顯示）。儲存成功、或按了「放棄」就刪掉；最久留 7 天。一人一份，換人登入看不到。
 */
export type ProfileDraft = { vals: Record<string, string>; tick: boolean; nc: boolean; picked: boolean };
const KEY = "hglobal:learn:profile-draft";
const KEEP = 7 * 86400_000;

export function readDraft(sub: string | undefined): ProfileDraft | null {
  if (Platform.OS !== "web" || !sub) return null;
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as (ProfileDraft & { sub: string; at: number }) | null;
    if (!d || d.sub !== sub || Date.now() - d.at > KEEP || typeof d.vals !== "object") return null;
    return d;
  } catch {
    return null;
  }
}
/** 傳 null＝刪掉（只刪自己的）。 */
export function writeDraft(sub: string | undefined, d: ProfileDraft | null): void {
  if (Platform.OS !== "web" || !sub) return;
  try {
    if (d) localStorage.setItem(KEY, JSON.stringify({ ...d, sub, at: Date.now() }));
    else if ((JSON.parse(localStorage.getItem(KEY) ?? "null") as { sub?: string } | null)?.sub === sub) localStorage.removeItem(KEY);
  } catch {
    /* 無痕模式存不了：和以前一樣，只在畫面開著時保留 */
  }
}
