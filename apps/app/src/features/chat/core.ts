/** 聊天畫面的純計算：時間怎麼寫、網址怎麼認、新舊訊息怎麼合在一起、一列一列怎麼排。測試看 tests/chat-core.test.ts。 */
import type { AskTalk } from "@shared/asks.ts";
import { type ChatAs, type ChatEvent, type ChatHelper, type ChatHome, type ChatMsg, type ChatPeer, type ChatReply, type ChatRow, type ChatSort, type ChatTab, chatPreview, friendCodeOf, isChatRole } from "@shared/chat.ts";
import { centerShort } from "@shared/walk/center.ts";

// ── 時間（一律用看的人那裡的時間，人在國外也對） ───────────────────
const two = (n: number): string => String(n).padStart(2, "0");
const midnight = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysAgo = (d: Date, now: Date): number => Math.round((midnight(now) - midnight(d)) / 86_400_000);
const WEEK = "日一二三四五六";
/** 訊息旁邊：上午 10:05。 */
export function clockText(at: string): string {
  const d = new Date(at);
  const h = d.getHours();
  return `${h < 12 ? "上午" : "下午"} ${h % 12 || 12}:${two(d.getMinutes())}`;
}
/** 日期膠囊：今天、昨天、11月19日 週四；不是今年的加年份。 */
export function dayText(at: string, now = new Date()): string {
  const d = new Date(at);
  const ago = daysAgo(d, now);
  if (ago === 0) return "今天";
  if (ago === 1) return "昨天";
  return `${d.getFullYear() === now.getFullYear() ? "" : `${d.getFullYear()}年`}${d.getMonth() + 1}月${d.getDate()}日 週${WEEK[d.getDay()]}`;
}
/** 清單右邊：今天寫幾點、昨天、11/19、2025/11/19。 */
export function listTime(at: string, now = new Date()): string {
  if (!at) return "";
  const d = new Date(at);
  const ago = daysAgo(d, now);
  if (ago <= 0) return clockText(at);
  if (ago === 1) return "昨天";
  return `${d.getFullYear() === now.getFullYear() ? "" : `${d.getFullYear()}/`}${d.getMonth() + 1}/${d.getDate()}`;
}

// ── 名字 ─────────────────────────────────────────────────────
/** 聊天裡的名字後面一律接中心，去掉「中心」兩個字和後面的代碼：王示範・新竹（杜杜龍 2026-12-22）。 */
export const peerTitle = (p: Pick<ChatPeer, "id" | "name" | "center">): string => (p.center && !p.id.startsWith("@") ? `${p.name}・${centerShort(p.center.name)}` : p.name);

// ── 文字：網址變連結、搜尋的字標出來 ─────────────────────────────
const URLS = /https?:\/\/[^\s<>"'）】」』，。！？]+/g;
export type Piece = { text: string; url?: string; /** 這則裡第幾個符合搜尋的字（0 起算）。 */ hit?: number };
export const urlsOf = (text: string): string[] => [...new Set(text.match(URLS) ?? [])];
/** 一段文字切成幾小塊：只有網址可以按；q＝正在搜尋的字。from＝前面已經有幾個符合的。 */
export function pieces(text: string, q = "", from = 0): Piece[] {
  const parts: Piece[] = [];
  let i = 0;
  for (const m of text.matchAll(URLS)) {
    if (m.index > i) parts.push({ text: text.slice(i, m.index) });
    parts.push({ text: m[0], url: m[0] });
    i = m.index + m[0].length;
  }
  if (i < text.length) parts.push({ text: text.slice(i) });
  const key = q.trim().toLowerCase();
  if (!key) return parts;
  let n = from;
  return parts.flatMap((p): Piece[] => {
    const low = p.text.toLowerCase();
    const out: Piece[] = [];
    let k = 0;
    for (let at = low.indexOf(key); at >= 0; at = low.indexOf(key, k)) {
      if (at > k) out.push({ ...p, text: p.text.slice(k, at) });
      out.push({ ...p, text: p.text.slice(at, at + key.length), hit: n++ });
      k = at + key.length;
    }
    if (k < p.text.length) out.push({ ...p, text: p.text.slice(k) });
    return out;
  });
}
/** 出現幾次（不分大小寫）。搜尋「第幾筆／共幾筆」算的是出現次數，不是幾則訊息（杜杜龍 2026-12-18）。 */
export function countWord(text: string, q: string): number {
  const key = q.trim().toLowerCase();
  return key ? text.toLowerCase().split(key).length - 1 : 0;
}

// ── 訊息 ─────────────────────────────────────────────────────
/** 兩段合成一段：同一則用 b 的（比較新），照第幾則排。 */
export function merge(a: readonly ChatMsg[], b: readonly ChatMsg[]): ChatMsg[] {
  if (!a.length) return [...b];
  if (!b.length) return [...a];
  if (a.at(-1)!.seq < b[0]!.seq) return [...a, ...b];
  const all = new Map(a.map((m) => [m.seq, m]));
  for (const m of b) all.set(m.seq, m);
  return [...all.values()].sort((x, y) => x.seq - y.seq);
}

/** 還在路上的一則：已經顯示在畫面上，伺服器還沒收到。 */
export type Out = {
  cid: string;
  /** 哪一間（store.ts 的 roomKey）。 */
  room: string;
  /** 畫面上長什麼樣子（先當作第 0 則）。 */
  m: ChatMsg;
  /** wait＝排隊或傳送中、fail＝伺服器不收（why 說原因，要他自己決定重傳還是刪掉）。 */
  state: "wait" | "fail";
  why?: string;
  /** 檔案上傳到幾成（0～1）；沒有檔案就沒有這一格。 */
  up?: number;
};
export type Line =
  | { t: "day"; key: string; text: string }
  | { t: "new"; key: string }
  | { t: "msg"; key: string; m: ChatMsg; /** 這個人連續說的第一則：旁邊放頭像。 */ first: boolean; out?: Out };

/** 畫面上從上到下的每一列：日期膠囊、「以下為尚未閱讀的訊息」、訊息、還在路上的。newFrom＝從第幾則起是還沒看的。 */
export function linesOf(items: readonly ChatMsg[], outs: readonly Out[], newFrom: number | null, now = new Date()): Line[] {
  const out: Line[] = [];
  let day = "";
  let who: boolean | null = null;
  let marked = newFrom === null;
  const add = (m: ChatMsg, key: string, o?: Out) => {
    const d = dayText(m.at, now);
    if (d !== day) {
      out.push({ t: "day", key: `d${d}`, text: d });
      day = d;
      who = null;
    }
    // 自己傳的不算「還沒看的」：從對方的第一則開始標。
    if (!marked && !o && m.seq >= newFrom! && !m.mine) {
      out.push({ t: "new", key: "new" });
      marked = true;
      who = null;
    }
    out.push({ t: "msg", key, m, first: who !== m.mine, ...(o ? { out: o } : {}) });
    who = m.mine;
  };
  // 自己傳的用手機取的編號當鑰匙：從「在路上」變成「傳到了」的那一刻，畫面上還是同一塊，不會閃。
  for (const m of items) add(m, m.mine && m.cid ? m.cid : `s${m.seq}`);
  for (const o of outs) if (!items.some((m) => m.cid === o.cid)) add(o.m, o.cid, o);
  return out;
}
/** 訊息收回之後，清單上那一行怎麼寫。 */
export const recalledText = (mine: boolean, name: string): string => (mine ? "你已收回訊息" : `${name}已收回訊息`);

/** 用誰的身分看：false＝自己、"sec"＝寰宇總部、"c-編號"＝那個中心。 */
export type Sec = ChatAs | false;
/** 網址上的 ?as= 是哪個身分；認不得就當自己。 */
export const secOf = (as: string | undefined): Sec => (as === "sec" || as?.startsWith("c-") ? (as as ChatAs) : false);

// ── 首頁清單 ───────────────────────────────────────────────────
export type HomeView = Required<Pick<ChatHome, "v" | "items" | "next">> & { pins: ChatRow[]; unread: Partial<Record<ChatTab, number>>; top: ChatHome["top"] | null } & Pick<ChatHome, "bots" | "desk" | "self" | "hidden">;
/** 版本「隨機代號:次數」差幾次；代號不同（或沒有）回 null＝要重抓。 */
export function verGap(have: string, got: string): number | null {
  const [a, b] = [have.split(":"), got.split(":")];
  return a.length === 2 && a[0] === b[0] ? Number(b[1]) - Number(a[1]) : null;
}
export const blankRow = (peer: ChatPeer): ChatRow => ({ id: null, peer, text: "", mine: false, at: "", unread: 0, pinned: false, bell: false, auto: [], own: [] });

/**
 * 一件即時送來的事放進清單。sure＝false：這一份清單算不準（不在這一頁、排序會變…），要再去問一次伺服器。
 * live＝「全部、最新在上」的那一份：新訊息直接移到最上面；其他排法只改字，位置等重抓。
 */
export function putHome(h: HomeView, e: ChatEvent, o: { sec: Sec; live: boolean }): { h: HomeView; sure: boolean } {
  if (e.t === "list") return { h, sure: false };
  const side: Sec = e.as ?? false;
  // 中心信箱的事：「中心廣播系統」那一列要重新算是哪一個中心的，直接再問一次。
  if (side && side !== "sec" && !o.sec) return { h, sure: false };
  if (side && !o.sec) {
    // 自己的清單上，「寰宇總部廣播系統」那一列。
    if (!h.top?.box) return { h, sure: true };
    const box = { ...h.top.box, ...(e.u === undefined ? {} : { unread: e.u }), ...(e.t === "msg" ? { text: chatPreview(e.m), at: e.m.at } : {}) };
    return { h: { ...h, top: { ...h.top, box } }, sure: true };
  }
  if (side !== o.sec) return { h, sure: true };
  const is = (r: ChatRow) => r.id === e.c || (e.t === "msg" && r.id === null && r.peer.id === e.peer.id);
  const old = h.top && is(h.top.hq) ? h.top.hq : (h.pins.find(is) ?? h.items.find(is));
  if (!old && e.t !== "msg") return { h: total(h, e.u), sure: e.t === "read" };
  const was = old ?? blankRow((e as { peer: ChatPeer }).peer);
  const row = next(was, e);
  if (!row) return { h, sure: false };
  const change = row.unread - was.unread;
  const unread = { ...h.unread, all: e.u ?? Math.max(0, (h.unread.all ?? 0) + change) };
  if (change) for (const t of new Set([...was.auto, ...was.own])) unread[t] = Math.max(0, (unread[t] ?? 0) + change);
  const swap = (r: ChatRow) => (is(r) ? row : r);
  const fresh = e.t === "msg" && e.m.at >= was.at;
  if (h.top && old === h.top.hq) return { h: { ...h, unread, top: { ...h.top, hq: row } }, sure: true };
  if (h.pins.some(is)) return { h: { ...h, unread, pins: h.pins.map(swap) }, sure: true };
  // 清單上本來沒有這個人：先放上去，分類和鈴鐺還要再問伺服器。
  if (fresh && o.live) return { h: { ...h, unread, items: [row, ...h.items.filter((r) => !is(r))] }, sure: !!old };
  return { h: { ...h, unread, items: h.items.map(swap) }, sure: !fresh };
}
const total = (h: HomeView, u: number | undefined): HomeView => (u === undefined || u === h.unread.all ? h : { ...h, unread: { ...h.unread, all: u } });
/** 那一列變成什麼樣子；算不出來（最後一則被整個刪掉）回 null。 */
function next(r: ChatRow, e: Exclude<ChatEvent, { t: "list" }>): ChatRow | null {
  if (e.t === "gone") return null;
  if (e.t === "read") return e.me ? { ...r, unread: 0 } : r.seen === false ? { ...r, seen: true } : r;
  const { m } = e;
  const text = m.recalled ? recalledText(m.mine, r.peer.name) : chatPreview(m);
  if (e.t === "fix") return m.at === r.at ? { ...r, text } : r;
  if (m.at < r.at) return r;
  return { ...r, id: e.c, text, mine: m.mine, at: m.at, unread: m.mine ? 0 : r.unread + 1, ...(r.seen === undefined ? {} : { seen: !m.mine }) };
}
/** 我問過的「AI 某某」照時間排進對話裡；還沒往下翻到的那幾位先不列，翻到了才出現，順序才不會跳。 */
export function withAi(items: readonly ChatRow[], ai: readonly AskTalk[], o: { more: boolean; old: boolean }): (ChatRow | AskTalk)[] {
  const early = (a: string, b: string): boolean => (o.old ? a <= b : a >= b);
  const end = items.at(-1)?.at;
  const show = o.more && end !== undefined ? ai.filter((x) => early(x.at, end)) : ai;
  return [...items, ...show].sort((a, b) => (a.at === b.at ? 0 : early(a.at, b.at) ? -1 : 1));
}
/** 「AI」那一類照「怎麼排」：只看未讀時只剩有新事情的 AI助理；最舊的在上面時，還沒問過的照樣在最後。 */
export function sortBots(b: NonNullable<ChatHome["bots"]>, sort: ChatSort): { helpers: ChatHelper[]; people: AskTalk[] } {
  if (sort === "unread") return { helpers: b.helpers.filter((x) => x.unread), people: [] };
  const asked = b.people.filter((x) => x.at);
  return { helpers: sort === "read" ? b.helpers.filter((x) => !x.unread) : b.helpers, people: [...(sort === "old" ? asked.reverse() : asked), ...b.people.filter((x) => !x.at)] };
}
/** 重抓第一頁以後，已經往下翻到的那幾頁留著，清單才不會忽然變短。 */
export function keepPages(old: HomeView | null, got: HomeView): HomeView {
  if (!old || old.items.length <= got.items.length || !got.next) return got;
  const here = new Set([...got.items, ...got.pins].map((r) => r.peer.id));
  return { ...got, items: [...got.items, ...old.items.filter((r) => !here.has(r.peer.id))], next: old.next };
}

// ── 小規則 ─────────────────────────────────────────────────────
/** 網址上的 /chat/… 是什麼：數字＝對話編號；其他＝要找誰聊（寰宇總部、會員）。 */
export const convOf = (id: string): number | null => (/^\d{1,15}$/.test(id) ? Number(id) : null);
/** 是不是掃條碼加好友的編號（TW…、短碼）。只有數字的一定是對話編號：不可以當成少打 TW 的會員編號，不然從清單點進去會變成加好友。 */
export const isFriendCode = (id: string): boolean => convOf(id) === null && friendCodeOf(id) !== null;
/** 對方是官方的（寰宇總部、中心），不是某一個人。 */
export const isHq = (p: Pick<ChatPeer, "id">): boolean => isChatRole(p.id);
/** 回覆別人的那一小塊：名字和一行字（和伺服器回來的寫法一樣，傳到的那一刻才不會閃）。 */
export const quoteOf = (m: ChatMsg, names: { me: string; peer: string }): ChatReply => ({ seq: m.seq, name: m.mine ? names.me : names.peer, text: chatPreview(m) });
/** 照片、影片在泡泡裡多大：橫的寬 220，直的照比例；高度 110～300。 */
export function mediaBox(ratio: number | undefined, max = 220): { w: number; h: number } {
  const r = ratio && ratio > 0 ? ratio : 4 / 3;
  const w = r >= 1 ? max : Math.max(130, Math.round(240 * r));
  return { w, h: Math.round(Math.min(300, Math.max(110, w / r))) };
}
