import { Platform } from "react-native";
import { api } from "@/api/client";
import { guideOn } from "@/lib/open-guide";

/**
 * 邀請連結自動綁定介紹人（杜杜龍 2026-12-15，規則見 docs/rules/member-central.md「邀請連結自動綁定介紹人」）：
 * - 【2026-12-17 杜杜龍改】全站分享網址預設**不帶**邀請碼（網址要短）；只有安麗事業經營者在「邀請」面板勾了「讓對方與我綁定」，那一次的網址才加 `?r=<國碼+會員編號>`（例 r=TW9475831；夫妻共用編號加 -1／-2）。邀請碼由伺服器給（GET /me/invite-code）。
 * - 打開帶 r= 的網址：瀏覽器記住第一個邀請碼（之後不會被蓋掉），並請伺服器記一筆點擊（POST /invite/visit）。**伺服器不記錄對方的裝置**（杜杜龍 2026-12-17 永久撤銷），是誰邀請的只靠這個瀏覽器自己記住的邀請碼。
 *   讀完把 r= 從網址列拿掉（網址乾淨，對方再轉傳時也不會帶到別人的邀請碼）。
 * 本檔要在 app/_layout.tsx 早期載入（早於導覽套件讀網址）。
 */
const KEY = "hg:invite:ref";
const CODE_RE = /^[A-Za-z]{2}\d{3,20}(?:-\d)?$/;
export const INVITE_PARAM = "r";

/** 這台裝置記住的邀請碼（第一個邀請的人）。 */
export function storedInviteCode(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** 記住邀請碼（第一個算數）並請伺服器記下這台裝置是誰邀請的；網址 ?r= 與專屬註冊連結 /join/邀請碼 共用。 */
export function rememberInvite(raw: string): void {
  const code = raw.trim().toUpperCase();
  if (!CODE_RE.test(code)) return;
  // 這次打開的是哪個網址（邀請成果逐連結統計，杜杜龍 2026-12-17）：要在網址上的 r= 被拿掉、畫面跳轉之前先記下。
  const path = typeof location === "undefined" ? "" : `${location.pathname}${location.search}`;
  try {
    if (typeof localStorage !== "undefined" && !localStorage.getItem(KEY)) localStorage.setItem(KEY, code);
  } catch {
    /* 無痕模式存不了：伺服器那份仍會記 */
  }
  setTimeout(() => void api("POST", "/invite/visit", { code, path }).catch(() => undefined), 0);
}

// 引導頁（LINE 等 App 的內建瀏覽器）不讀邀請碼：原樣留在網址上，帶到手機的瀏覽器才記（杜杜龍 2026-12-23）。
if (Platform.OS === "web" && typeof window !== "undefined" && !guideOn()) {
  try {
    const raw = new URL(window.location.href).searchParams.get(INVITE_PARAM)?.trim() ?? "";
    if (raw) {
      rememberInvite(raw);
      const strip = () => {
        const v = new URL(window.location.href);
        if (!v.searchParams.has(INVITE_PARAM)) return;
        v.searchParams.delete(INVITE_PARAM);
        window.history.replaceState(window.history.state, "", v.pathname + v.search + v.hash);
      };
      strip();
      for (const t of [800, 2500]) setTimeout(strip, t);
    }
  } catch {
    /* 網址讀不到就當沒有 */
  }
}

/** 我的邀請碼（登入後由 InviteCodeSync 更新；沒有＝分享一般網址）。 */
let mine: { code: string | null; needNumber: boolean; /** 安麗事業經營者（邀請面板「讓對方與我綁定」只給他們）。 */ business?: boolean } = { code: null, needNumber: false };
const subs = new Set<() => void>();
export const myInvite = () => mine;
export function setMyInvite(v: { code: string | null; needNumber: boolean; business?: boolean }) {
  mine = v;
  subs.forEach((f) => f());
}
/** 重新向伺服器要我的邀請碼（填好會員編號後用）。 */
export async function refreshMyInvite(): Promise<void> {
  const r = await api<{ code: string | null; needNumber: boolean; business?: boolean }>("GET", "/me/invite-code").catch(() => null);
  setMyInvite({ code: r?.code ?? null, needNumber: !!r?.needNumber, business: !!r?.business });
}

/**
 * 網址加上我的邀請碼（只加在自己網站的網址；原本帶的別人的 r= 一律換掉）。
 * fallback＝我自己沒有邀請碼（沒登入、非安麗會員）時沿用的邀請碼，例如儲存櫃檔案頁沿用上傳者的（杜杜龍 2026-12-16）。
 */
export function withInvite(url: string, fallback?: string | null): string {
  if (typeof location !== "undefined" && !url.startsWith(location.origin)) return url;
  const [base = "", hash = ""] = url.split(/(?=#)/);
  const [path = "", query = ""] = base.split("?");
  const keep = query.split("&").filter((p) => p && !p.startsWith(`${INVITE_PARAM}=`));
  const code = mine.code || (fallback && CODE_RE.test(fallback) ? fallback : null);
  if (code) keep.push(`${INVITE_PARAM}=${encodeURIComponent(code)}`);
  return `${path}${keep.length ? `?${keep.join("&")}` : ""}${hash}`;
}
