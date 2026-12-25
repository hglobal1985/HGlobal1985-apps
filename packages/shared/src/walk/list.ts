/** 我的最愛：會員自己的清單（一律公開，分享網址＝/會員編號/網址名稱）。 */
import type { Card } from "../member.ts";
import type { Pic } from "../content.ts";
import type { Tile, TileKind } from "./tile.ts";

export const LIST_ITEMS_MAX = 100;
export const LIST_TITLE_MAX = 40;
export const LIST_SUB_MAX = 80;
export const LIST_NOTE_MAX = 200;
/** 文字封面的十種漸層底色（顏色在共用元件的主題裡），第一個是預設。 */
export const LIST_COLORS = ["forest", "ocean", "wine", "amber", "lavender", "coffee", "coral", "ink", "rose", "teal"] as const;
export type ListColor = (typeof LIST_COLORS)[number];

/** 主人選的封面。text＝文字封面（底色或底圖，字留空就用清單名稱）；item＝用裡面某一個內容的圖。 */
export type ListCoverSet = { mode: "text" | "item"; item: string | null; color: ListColor; bg: string | null; text: string };
export const PLAIN_COVER: ListCoverSet = { mode: "text", item: null, color: "forest", bg: null, text: "" };
export function cleanListCover(v: unknown): ListCoverSet {
  const s = (v && typeof v === "object" ? v : {}) as Partial<ListCoverSet>;
  const text = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");
  return {
    mode: s.mode === "item" ? "item" : "text", item: text(s.item, 40) || null,
    color: (LIST_COLORS as readonly unknown[]).includes(s.color) ? (s.color as ListColor) : "forest", bg: text(s.bg, 40) || null, text: text(s.text, LIST_TITLE_MAX),
  };
}
/** 畫面上要畫的封面。text 是空的＝圖上不疊字。 */
export type ListCover = { text: string; color: ListColor; pic: Pic | null };

export type ListHead = { id: string; title: string; sub: string; slug: string; /** 分享網址；主人還沒有會員編號是 null。 */ path: string | null; count: number; cover: ListCover; clicks: number; people: number };
/** 可以建立幾份：基本的份數，加上拿到指定徽章多給的。 */
export type ListQuota = { max: number; used: number; base: number; more: { badge: string; title: string; about: string; add: number; done: boolean }[] };
export type MyLists = { items: ListHead[]; quota: ListQuota };
/** 「加入清單」按鈕全站共用：哪個內容在哪幾份清單裡。 */
export type ListMarks = { lists: { id: string; title: string; count: number }[]; marks: Record<string, string[]> };
export type ListItem = { id: string; kind: TileKind; ref: string; note: string; /** null＝已經下架或刪除。 */ tile: Tile | null };
export type ListPage = {
  list: ListHead;
  mine: boolean;
  /** 最上面的名片；主人關掉了是 null。 */
  by: Card | null;
  showCard: boolean;
  /** 主人才有：封面怎麼設的。 */
  set: ListCoverSet | null;
  items: ListItem[];
};
export type ListStats = {
  clicks: number;
  people: number;
  shares: number;
  copies: number;
  /** 近 14 天，舊的在前。 */
  days: { day: string; n: number }[];
  sources: { label: string; n: number }[];
  top: { id: string; title: string; n: number }[];
  /** 還沒有人點過的（至少有一個被點過才列）。 */
  cold: string[];
};
export type ListBackdrop = { id: string; name: string; pic: Pic };

/** 網址名稱：英文、數字、連字號，3～30 個字；line 是雲端檔案在用的。 */
export const listSlug = (v: unknown): string | null => {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(s) && s !== "line" ? s : null;
};
/** 從哪裡點進來的（看上一頁的網址和 App 自己的記號）。 */
export function clickSource(ref: string, ua: string): string {
  const s = `${ref} ${ua}`.toLowerCase();
  const hit = ([["line/", "LINE"], ["line.me", "LINE"], ["fbav", "Facebook"], ["facebook.", "Facebook"], ["instagram", "Instagram"], ["micromessenger", "微信"]] as const).find(([k]) => s.includes(k));
  return hit ? hit[1] : ref ? "其他" : "直接打開";
}
