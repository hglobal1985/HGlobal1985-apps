import type { D1Database } from "../d1.ts";
import { centerKey } from "../central.ts";
import type { ChatLive, ChatMe } from "./chat.ts";
import { newCode } from "./chat.ts";
import { nameIndex, normName, uplineSubs } from "./chat-uplinks.ts";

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
let building: Promise<ChatDirectory | null> | null = null;
export const clearChatDirectory = () => ((cache = null), (building = null));

async function build(d: DirDeps): Promise<ChatDirectory | null> {
  const list = await d.members();
  const subs = list.map((m) => m.sub);
  const centerOf = new Map<string, string>();
  const ups = new Map<string, { platinum: string | null; diamond: string | null }>();
  const amgName = new Map<string, string>();
  let ok = false;
  for (let i = 0; i < subs.length; i += 100) {
    const chunk = subs.slice(i, i + 100);
    const [c, u, a] = await Promise.all([d.centers(chunk).catch(() => undefined), d.uplines(chunk).catch(() => undefined), d.afterMeeting?.(chunk).catch(() => undefined)]);
    for (const [k, v] of a ?? []) if (v && !NO_AMG.has(v.trim())) amgName.set(k, v);
    if (c || u) ok = true;
    for (const [k, v] of c ?? []) if (v) centerOf.set(k, v);
    for (const [k, v] of u ?? []) ups.set(k, v);
  }
  if (subs.length && !ok) return null;
  const index = await nameIndex(d.main);
  const upsOf = new Map<string, string[]>();
  for (const [sub, u] of ups) {
    const s = uplineSubs([u.platinum, u.diamond], index, sub);
    if (s.length) upsOf.set(sub, s);
  }
  // 會後會小組：填同一位領導人的人＝同一組（夫妻寫法、不同寫法比對到同一批會員也算同一組）。
  const amgOf = new Map<string, string>();
  const amgLeaders = new Map<string, string[]>();
  for (const [sub, name] of amgName) {
    const leaders = uplineSubs([name], index, "").sort();
    const key = leaders.length ? `@${leaders.join("+")}` : normName(name);
    amgOf.set(sub, key);
    if (leaders.length) amgLeaders.set(key, leaders);
  }
  return { people: new Map(list.map((m) => [m.sub, { name: m.name, avatar: m.avatar ?? "" }])), centerOf, upsOf, amgOf, amgLeaders };
}
/** 會後會小組欄位裡「不是人名」的寫法。 */
const NO_AMG = new Set(["無", "不固定", "同上", "沒有", "-"]);

/** 取得名冊（5 分鐘內用記憶體的；同時很多人要只查一次）。 */
export async function chatDirectory(d: DirDeps): Promise<ChatDirectory | null> {
  if (cache && Date.now() - cache.at < 300_000) return cache.dir;
  building ??= build(d)
    .then((dir) => {
      if (dir) cache = { at: Date.now(), dir };
      else if (cache) cache.at = Date.now() - 240_000; // 中央失敗：舊的再用 1 分鐘後重試
      return dir ?? cache?.dir ?? null;
    })
    .catch(() => cache?.dir ?? null)
    .finally(() => (building = null));
  return building;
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
