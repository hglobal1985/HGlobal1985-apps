/** 邀請連結：誰邀請的、哪一頁被點了幾次。邀請碼就是公開代碼（TW1234567；夫妻各用 -1、-2）。 */
import type { Invitees } from "./id-api.ts";
import type { MemberKind } from "./member.ts";
import { isAutoCode, PERSON_CODE } from "./pass.ts";

/** 網址後面帶的邀請碼（?r=TW1234567）。 */
export const INVITE_PARAM = "r";
export const INVITE_CODE = PERSON_CODE;
/** 我的邀請碼就是會員編號那個代碼。還沒填編號的人沒有：系統先配的之後會換掉，發出去的連結會變成沒有人的。 */
export const inviteCodeOf = (m: { code: string | null } | null | undefined): string | null => (m?.code && !isAutoCode(m.code) ? m.code : null);
/** 永遠不變的專屬註冊連結；後面也可以是邀請卡的編號。 */
export const joinPath = (code: string): string => `/join/${code}`;
/** 分享某一頁，也順便讓對方跟我綁定。 */
export function withInvite(url: string, code: string | null): string {
  if (!code) return url;
  const [at = "", hash] = url.split("#");
  return `${at}${at.includes("?") ? "&" : "?"}${INVITE_PARAM}=${encodeURIComponent(code)}${hash === undefined ? "" : `#${hash}`}`;
}

/** 點的人當時的身分；guest＝還沒登入，空＝不知道。 */
export type ClickKind = MemberKind | "guest" | "";
export const CLICK_LABEL: Record<ClickKind, string> = { partner: "安麗事業經營者", consumer: "安麗會員消費者", outsider: "無安麗會員", guest: "還沒登入", "": "不知道" };

/** 只留本站的路徑（最長 200 字）；邀請碼、時間、版本這些參數拿掉，同一個連結才會算在一起。 */
export function cleanInvitePath(raw: unknown): string {
  if (typeof raw !== "string" || !/^\/(?!\/)[^\\\u0000-\u001f]*$/.test(raw)) return "";
  const [path = "", query = ""] = raw.split("#")[0]!.split("?");
  const keep = query.split("&").filter((p) => p && !/^[rtvm]=/.test(p));
  return `${path}${keep.length ? `?${keep.join("&")}` : ""}`.slice(0, 200);
}

export type InviteLink = { path: string; title: string; clicks: number; kinds: Partial<Record<ClickKind, number>>; at: string };
/** 「邀請註冊」那一頁：點擊、註冊的人。 */
export type InviteStats = {
  clicks: number; /** 最近 30 天。 */ clicks30: number; links: InviteLink[]; /** 最近的每一次點擊，新的在前面。 */ recent: { path: string; title: string; kind: ClickKind; at: string }[];
  /** 註冊的人；null＝會員中心剛好沒回答，畫面寫「等一下再看」，不可以寫 0。 */
  people: Invitees | null;
};
