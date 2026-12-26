/** 留言：課程頁、短影音、影片、雲端檔案…全站同一套（伺服器 domains/social，畫面 features/social）。 */
import type { Badge } from "../member.ts";

/** 留在哪裡：play 一筆教材（同一支影片同一段放在好幾門課是同一份）、clip 開場短影音、course 整門課、file 雲端檔案。 */
export type TalkKind = "play" | "clip" | "course" | "file";
export const COMMENT_MAX = 500;
/** 訪客的稱呼最多幾個字。 */
export const GUEST_NAME_MAX = 20;

export type TalkWho = {
  /** 會員編號；訪客是 null。 */
  id: string | null;
  name: string;
  avatar: string | null;
  center: string;
  rank: string;
  badge: Badge | null;
  guest: boolean;
  /** 他就是這筆教材的分享者。 */
  speaker: boolean;
  /** 認識他；訪客是 null。 */
  href: string | null;
};
export type CommentRow = {
  id: string;
  parent: string | null;
  who: TalkWho;
  body: string;
  /** 內文裡 @ 到的人：名字（不含 @）和他的頁面。 */
  marks: { name: string; href: string }[];
  /** 留在哪裡（回覆也送到同一個地方）。 */
  spot: { kind: TalkKind; id: string };
  /** 留在哪一筆教材；gone＝教材已經移除。整門課的留言是 null。 */
  on: { lesson: string; title: string; path: string; gone: boolean } | null;
  /** 影片的第幾秒（原始秒數）；沒有、或教材改短了＝null。shown＝從教材開頭算是第幾秒。 */
  sec: { raw: number; shown: number } | null;
  at: string;
  edited: boolean;
  likes: number;
  liked: boolean;
  pinned: boolean;
  mine: boolean;
  can: { edit: boolean; remove: boolean; pin: boolean; report: boolean };
  replies: CommentRow[];
};
export type CommentPage = {
  items: CommentRow[];
  /** 下一頁帶的 ?after=；沒有了是 null。 */
  next: string | null;
  /** 全部幾則（含回覆）。 */
  n: number;
};
export type CommentSort = "new" | "top";
/** 送出一則（POST /comments）。sec＝開始打字那一刻影片的原始秒數。 */
export type CommentSend = { kind: TalkKind; id: string; lesson?: string | null; parent?: string | null; body: string; sec?: number | null; name?: string };
/** 按「@」時可以選的名字。 */
export type MarkHint = { name: string; note: string; avatar: string | null };

/** 內文裡的 @名字：每個 @（半形、全形）後面接「認得的名字」裡最長的那一個。回傳每一處的起訖和名字。 */
export function findMarks(body: string, names: readonly string[]): { from: number; to: number; name: string }[] {
  const by = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  const out: { from: number; to: number; name: string }[] = [];
  for (const m of body.matchAll(/[@＠]/g)) {
    const name = by.find((n) => body.startsWith(n, m.index + 1));
    if (name) out.push({ from: m.index, to: m.index + 1 + name.length, name });
  }
  return out;
}
/** 誰說讚（GET /likers）。n＝全部幾個讚，guests＝其中幾個是訪客（訪客沒有名字）。 */
export type Likers = { items: { id: string; name: string; avatar: string | null; note: string; href: string | null }[]; n: number; guests: number };
