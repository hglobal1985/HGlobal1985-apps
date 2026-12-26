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
/** 網頁裡帶來的那一份是「真的登入的人」的。這個分頁正在用別人的身分看，重新整理時人和資料都不能拿來畫，只留設定，馬上重新問。 */
export const bootFor = (boot: Boot, viewAs: string | null): Boot => (viewAs ? { ...boot, viewer: null, unknown: true, data: {} } : boot);
/**
 * 打開以後先做什麼：upgrade＝拿舊網站的登入去換（換好自己會問我是誰）；ask＝馬上在背後重新問一次我是誰；rest＝剛剛才跟伺服器拿的，不用問。
 * 從舊網站來的人，舊登入一直都在（不清掉）：頁上已經有人就不用再換，但這一頁是手機裡存的時候照樣要問。
 */
export const firstStep = (boot: Boot | null, { kept, viewAs, oldLogin }: { kept: boolean; viewAs: string | null; oldLogin: boolean }): "upgrade" | "ask" | "rest" =>
  oldLogin && !boot?.viewer ? "upgrade" : !boot || kept || viewAs ? "ask" : "rest";
/** 換了一個人嗎（要不要把畫面上的資料全部作廢）。還在認、會員中心忙，都不算換人。 */
export function changedPerson(old: Session, next: Session): boolean {
  if (old.viewAs !== next.viewAs) return true;
  if (next.state === "unknown" || next.state === "unsure") return false;
  if (old.state === "unknown") return next.state === "member";
  return (old.viewer?.id ?? null) !== (next.viewer?.id ?? null);
}

/** 放在主畫面圖示裡的通行證（iPhone），存在這台手機；開頭小程式 stage/run/head.ts 讀的是同一個名字。 */
export const PASS_KEY = "hglobal.learn.install-pass";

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
/** stay＝從主畫面圖示打開的：iPhone 上跳出去就回不來，請會員中心留在同一個視窗登入。 */
export const startUrl = (via: Provider, back: string, stay = false): string => `/api/v3/session/start?via=${via}&back=${encodeURIComponent(safeBack(back))}${stay ? "&stay=1" : ""}`;
/**
 * 大門的順序（和伺服器 domains/session/ways.ts 同一條規則，畫面先排好才不會跳）：
 * 蘋果的手機和電腦 Apple 第一；其他、還有在 LINE 裡面打開的 LINE 第一；Google 最後（杜杜龍 2026-12-21）。
 */
export function orderWays<T extends { id: Provider }>(ways: readonly T[], apple: boolean): T[] {
  const rank: Provider[] = apple ? ["apple", "line", "google"] : ["line", "apple", "google"];
  return [...ways].sort((a, b) => rank.indexOf(a.id) - rank.indexOf(b.id));
}
/** 沒登入成功時，大門上說的那一句（伺服器帶 ?why= 回來）。 */
export const WHY: Record<string, string> = {
  failed: "登入沒有完成，請再按一次",
  expired: "登入的連結過期了，請再按一次",
  busy: "會員中心忙線中，請稍後再試",
  off: "這個帳號已停用，請聯絡杜杜龍",
};
/** 加登入方式回來時說的那一句（伺服器放在 hg_say 這個小記號裡）。 */
export function sayOf(code: string | null): { text: string; ok: boolean } | null {
  if (!code) return null;
  const [kind, what = ""] = code.split(".");
  const name = PROVIDERS.find((p) => p.id === what)?.label;
  if (kind === "linked" && name) return { text: `已經加上 ${name}，以後兩種都能進來`, ok: true };
  if (kind !== "link") return null;
  return { ok: false, text: what === "in_use" ? "這個帳號已經有別人在用，沒有加上去" : what === "other_browser" ? "要用同一個瀏覽器做完，請再試一次" : "沒有加成功，請再試一次" };
}

/** 訪客的編號：沒登入時按讚、看課紀錄用；登入後伺服器會併到會員身上。 */
export const isGuestId = (v: string | null): v is string => !!v && /^[A-Za-z0-9-]{16,64}$/.test(v);
