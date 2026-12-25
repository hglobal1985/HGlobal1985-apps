/** 登入狀態的判斷（純邏輯，測試看 tests/session.test.ts）。 */
import type { Boot as ServerBoot } from "../../../shared/src/boot.ts";
import type { Viewer } from "../../../shared/src/member.ts";

/**
 * unknown＝還在認；guest＝訪客；member＝會員；unsure＝會員中心這一刻沒有回答。
 * unknown、unsure 的時候不可以畫「請登入」或「沒有權限」。
 */
export type WhoState = "unknown" | "guest" | "member" | "unsure";
export type Session = {
  state: WhoState;
  viewer: Viewer | null;
  /** 正在用別人的身分看畫面（只能看）：`member:會員編號`，或 `kind:partner`、`kind:consumer`、`kind:outsider`、`kind:guest`。 */
  viewAs: string | null;
};
/** `window.__BOOT__`、`GET /api/v3/boot` 的內容（格式在 packages/shared/src/boot.ts）。 */
export type Boot = Pick<ServerBoot, "viewer"> & Partial<ServerBoot>;

/**
 * 伺服器說的 → 現在的狀態。
 * oldLogin＝這個瀏覽器還留著舊版網站的登入：伺服器說「沒登入」時先當成還不知道，等換好新的再說，不可以先畫成訪客。
 */
export function decide(boot: Boot | null, { oldLogin, viewAs }: { oldLogin: boolean; viewAs: string | null }): Session {
  const viewer = boot?.viewer ?? null;
  if (viewAs === "kind:guest") return { state: "guest", viewer: null, viewAs };
  if (viewer) return { state: viewer.unsure ? "unsure" : "member", viewer, viewAs };
  if (!boot || boot.unknown || oldLogin) return { state: "unknown", viewer: null, viewAs };
  return { state: "guest", viewer: null, viewAs };
}
/** 換了一個人嗎（要不要把畫面上的資料全部作廢）。還在認、會員中心忙，都不算換人。 */
export function changedPerson(old: Session, next: Session): boolean {
  if (old.viewAs !== next.viewAs) return true;
  if (next.state === "unknown" || next.state === "unsure") return false;
  if (old.state === "unknown") return next.state === "member";
  return (old.viewer?.id ?? null) !== (next.viewer?.id ?? null);
}

export type Provider = "line" | "google" | "apple";
export const PROVIDERS: { id: Provider; label: string }[] = [
  { id: "line", label: "LINE" },
  { id: "google", label: "Google" },
  { id: "apple", label: "Apple" },
];
export const isProvider = (x: unknown): x is Provider => x === "line" || x === "google" || x === "apple";
/** 登入後回到哪一頁：只收自己網站裡的路徑，不收別的網址；登入頁本身不算。 */
export function safeBack(path: string | null | undefined): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\") || /^\/(gate|auth)\b/.test(path)) return "/";
  return path;
}
export const startUrl = (via: Provider, back: string): string => `/api/v3/session/start?via=${via}&back=${encodeURIComponent(safeBack(back))}`;

/** 訪客的編號：沒登入時按讚、看課紀錄用；登入後伺服器會併到會員身上。 */
export const isGuestId = (v: string | null): v is string => !!v && /^[A-Za-z0-9-]{16,64}$/.test(v);
