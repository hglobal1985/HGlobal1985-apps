import type { D1Database } from "../d1.ts";
import { centerKey } from "../central.ts";
import type { ChatLive, ChatMe } from "./chat.ts";
import { newCode } from "./chat.ts";
import { nameIndex, normName, uplineSubs } from "./chat-uplinks.ts";
import { background, createTurns } from "../../../../packages/server-shared/src/request-scope.ts";

/**
 * 聊天的「全體已註冊會員名冊」（杜杜龍 2026-12-18：中心、上線、下線不論對方有沒有用過聊天，只要已註冊就一律列出）。
 * 會員名冊＝主資料庫 member_profiles；每個人的中心、上手名字向中央查（lookup），**只放記憶體 5 分鐘、不寫資料庫、不寫日誌**。
 * 從上手名字比對出「誰是誰的上線」（同名多位的不連）。中央這次讀不到：沿用上一次成功的結果（還沒成功過就當作沒有）。
 */
export type ChatDirectory = {
  people: Map<string, { name: string; avatar: string }>;
  centerOf: Map<string, string>;
  upsOf: Map<string, string[]>;
  /** 會後會小組（杜杜龍 2026-12-18）：每位會員屬於哪一組（組別＝「會後會小組白金領導人」比對出來的會員代號，比對不到就用名字本身）、每一組的領導人。 */
  amgOf?: Map<string, string>;
  amgLeaders?: Map<string, string[]>;
};
export type DirDeps = {
  members: () => Promise<{ sub: string; name: string; avatar: string }[]>;
  centers: (subs: string[]) => Promise<Map<string, string> | undefined>;
  uplines: (subs: string[]) => Promise<Map<string, { platinum: string | null; diamond: string | null }> | undefined>;
  /** 會後會小組白金領導人（讀不到回空的 Map）。 */
  afterMeeting?: (subs: string[]) => Promise<Map<string, string | null>>;
  main: D1Database;
};

let cache: { at: number; dir: ChatDirectory } | null = null;
/**
 * 模組最外層只放「讀好的名冊」與「幾點開始讀的」時間，不放還沒完成的等待（會員中心串接指令 2026-12-23.1）：
 * 以前把正在讀的 Promise 給大家一起等，發起的人一關掉頁面，之後同一台機器上的聊天請求就全部卡住，而且不會自己好。
 */
const turn = createTurns(4000, 8000);
/** 名冊多新可以直接用。 */
const FRESH_MS = 300_000;
/** 舊名冊最多先頂著用多久（同時在背景讀新的）；更舊的就等新的，讀不到才用。 */
const KEEP_MS = 1_800_000;
/** 會員按了重新整理：下次一定重讀，但舊的留著，讀不到時還有得用。 */
export const clearChatDirectory = () => {
  if (cache) cache.at = 0;
};
/** 測試用：全部清掉。 */
export const resetChatDirectory = () => {
  cache = null;
  turn.clear();
};

async function build(d: DirDeps, old: ChatDirectory | null): Promise<{ dir: ChatDirectory; whole: boolean } | null> {
  const list = await d.members();
  const subs = list.map((m) => m.sub);
  const centerOf = new Map<string, string>();
  const ups = new Map<string, { platinum: string | null; diamond: string | null }>();
  const amgName = new Map<string, string>();
  let ok = false;
  let whole = true;
  const upsKept = new Map<string, string[]>();
  const amgKept = new Map<string, string>();
  for (let i = 0; i < subs.length; i += 100) {
    const chunk = subs.slice(i, i + 100);
    const [c, u, a] = await Promise.all([d.centers(chunk).catch(() => undefined), d.uplines(chunk).catch(() => undefined), d.afterMeeting?.(chunk).catch(() => undefined)]);
    for (const [k, v] of a ?? []) if (v && !NO_AMG.has(v.trim())) amgName.set(k, v);
    // 會後會小組這次沒問到的人（不在回來的名單裡）：沿用上一份的組別，不可以讓整組突然消失。
    if (d.afterMeeting) for (const x of chunk) if (!a?.has(x) && old?.amgOf?.has(x)) amgKept.set(x, old.amgOf.get(x)!);
    if (c || u) ok = true;
    // 這一批會員中心沒有回答：這幾位沿用上一份名冊的中心與上線，不可以當成「沒有中心、沒有上線」。
    if (!c || !u) {
      whole = false;
      for (const x of chunk) {
        const oc = old?.centerOf.get(x);
        const ou = old?.upsOf.get(x);
        if (oc && !c?.has(x)) centerOf.set(x, oc);
        if (ou && !u?.has(x)) upsKept.set(x, ou);
      }
    }
    for (const [k, v] of c ?? []) if (v) centerOf.set(k, v);
    for (const [k, v] of u ?? []) ups.set(k, v);
  }
  if (subs.length && !ok) return null;
  const index = await nameIndex(d.main);
  const upsOf = new Map<string, string[]>(upsKept);
  for (const [sub, u] of ups) {
    const s = uplineSubs([u.platinum, u.diamond], index, sub);
    if (s.length) upsOf.set(sub, s);
  }
  // 會後會小組：填同一位領導人的人＝同一組（夫妻寫法、不同寫法比對到同一批會員也算同一組）。
  const amgOf = new Map<string, string>(amgKept);
  const amgLeaders = new Map<string, string[]>();
  for (const key of new Set(amgKept.values())) if (old?.amgLeaders?.has(key)) amgLeaders.set(key, old.amgLeaders.get(key)!);
  for (const [sub, name] of amgName) {
    const leaders = uplineSubs([name], index, "").sort();
    const key = leaders.length ? `@${leaders.join("+")}` : normName(name);
    amgOf.set(sub, key);
    if (leaders.length) amgLeaders.set(key, leaders);
  }
  return { dir: { people: new Map(list.map((m) => [m.sub, { name: m.name, avatar: m.avatar ?? "" }])), centerOf, upsOf, amgOf, amgLeaders }, whole };
}
/** 會後會小組欄位裡「不是人名」的寫法。 */
const NO_AMG = new Set(["無", "不固定", "同上", "沒有", "-"]);

/** 取得名冊：5 分鐘內用記憶體的；過期的先用舊的、這個請求自己在背景讀新的；讀不到就用舊資料（還沒成功過回 null）。 */
export async function chatDirectory(d: DirDeps): Promise<ChatDirectory | null> {
  const peek = () => (cache && Date.now() - cache.at < FRESH_MS ? { v: cache.dir as ChatDirectory | null } : undefined);
  const ready = peek();
  if (ready) return ready.v;
  const load = async (): Promise<ChatDirectory | null> => {
    const old = cache?.dir ?? null;
    const got = await build(d, old).catch(() => null);
    if (got) cache = { at: got.whole ? Date.now() : Date.now() - 240_000, dir: got.dir }; // 有幾批沒問到：1 分鐘後再補
    else if (cache) cache.at = Date.now() - 240_000; // 中央失敗：舊的再用 1 分鐘後重試
    return cache?.dir ?? null;
  };
  const bg = background();
  if (cache && cache.at && Date.now() - cache.at < KEEP_MS && bg) {
    if (!turn.busy("dir")) bg(turn("dir", peek, load).catch(() => null));
    return cache.dir;
  }
  return turn("dir", peek, load).catch(() => cache?.dir ?? null);
}

/** 對我來說，名冊裡誰是同中心、誰是上線、誰是下線。 */
export function liveFor(dir: ChatDirectory | null, me: ChatMe): ChatLive {
  const out: ChatLive = { center: [], up: [], down: [], amg: [] };
  if (!dir) return out;
  const keys = new Set([me.centerKey, me.centerLabel].filter(Boolean).map(centerKey));
  if (keys.size)
    for (const [sub, label] of dir.centerOf) if (sub !== me.sub && keys.has(centerKey(label))) out.center.push(sub);
  out.up = (dir.upsOf.get(me.sub) ?? []).filter((s) => s !== me.sub);
  for (const [sub, ups] of dir.upsOf) if (sub !== me.sub && ups.includes(me.sub)) out.down.push(sub);
  // 會後會：我那一組的人＋領導人；我自己是領導人的組也算（領導人看得到自己帶的小組）。
  const groups = new Set<string>();
  const mine = dir.amgOf?.get(me.sub);
  if (mine) groups.add(mine);
  for (const [k, leaders] of dir.amgLeaders ?? []) if (leaders.includes(me.sub)) groups.add(k);
  const amg = new Set<string>();
  for (const g of groups) for (const l of dir.amgLeaders?.get(g) ?? []) amg.add(l);
  for (const [sub, k] of dir.amgOf ?? []) if (groups.has(k)) amg.add(sub);
  amg.delete(me.sub);
  out.amg = [...amg];
  return out;
}

/** 名冊裡的人還沒進聊天名錄的，先放名字、頭像（不放中心），清單才列得出來、點了才能聊。 */
export async function ensurePeople(chat: D1Database, dir: ChatDirectory | null, subs: string[]): Promise<void> {
  if (!dir || !subs.length) return;
  const uniq = [...new Set(subs)];
  const { results } = await chat.prepare("SELECT sub FROM chat_people WHERE sub IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(uniq)).all<{ sub: string }>();
  const have = new Set(results.map((r) => r.sub));
  const stmts = uniq
    .filter((s) => !have.has(s) && dir.people.has(s))
    .map((s) => chat.prepare("INSERT OR IGNORE INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?, ?, ?, ?, '')").bind(s, dir.people.get(s)!.name, dir.people.get(s)!.avatar, newCode()));
  for (let i = 0; i < stmts.length; i += 90) await chat.batch(stmts.slice(i, i + 90));
}
