import type { D1Database } from "../d1.ts";
import { CHAT_REL } from "../contract/chat.ts";
import { iso } from "./base.ts";
import { newCode } from "./chat.ts";

/**
 * 上手名字 → 聊天的上線／下線（杜杜龍 2026-12-18）：
 * 會員資料填的「上手白金」「上手鑽石」（不論審核是否通過），只要和某位已註冊會員的名字一樣，就自動連結：
 * 他是那位上手的「下線」、那位上手是他的「上線」。名字比對用全形半形、空白、大小寫都不計較的寫法；夫妻名字（A/B、A、B）拆開各自比對。
 * 同名的會員不只一位時不連（避免連錯人）。只存「誰是誰的上線」這個關係，不存上手名字本身。
 * 會員改了上手名字：從名字比對出來的舊連結自動拿掉（中央團隊名單同步來的不動）。
 */
export const normName = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const parts = (s: string) => [s, ...s.split(/[/／、,，&＆+＋]|和|與/)].map(normName).filter((x) => x.length >= 2);

/** 已註冊會員：名字 → 會員代號（同名多位的記成空字串＝不連）。 */
export async function nameIndex(main: D1Database): Promise<Map<string, string>> {
  const { results } = await main.prepare("SELECT sub, name FROM member_profiles WHERE name <> '' AND sub NOT LIKE 'demo-%'").all<{ sub: string; name: string }>();
  const m = new Map<string, string>();
  for (const r of results) {
    const k = normName(r.name);
    if (!k) continue;
    m.set(k, m.has(k) && m.get(k) !== r.sub ? "" : r.sub);
  }
  return m;
}

/** 已註冊會員的名字與頭像（還沒開過聊天的人放進聊天名錄用）。 */
export async function profilesOf(main: D1Database): Promise<Map<string, { name: string; avatar: string }>> {
  const { results } = await main.prepare("SELECT sub, name, avatar FROM member_profiles WHERE sub NOT LIKE 'demo-%'").all<{ sub: string; name: string; avatar: string }>();
  return new Map(results.map((r) => [r.sub, { name: r.name, avatar: r.avatar ?? "" }]));
}

/** 一位會員填的上手名字 → 上手的會員代號（自己、找不到、同名多位的都略過）。 */
export function uplineSubs(names: (string | null | undefined)[], index: Map<string, string>, self: string): string[] {
  const out = new Set<string>();
  for (const n of names) {
    if (!n) continue;
    const full = index.get(normName(n));
    if (full) {
      out.add(full);
      continue;
    }
    for (const p of parts(n)) {
      const s = index.get(p);
      if (s) out.add(s);
    }
  }
  out.delete(self);
  return [...out];
}

/** 把一位會員「從上手名字比對出來的上線」寫成剛好這幾位（多的加上、少的拿掉）。 */
export async function setNamedUplines(chat: D1Database, sub: string, ups: string[], people: Map<string, { name: string; avatar: string }> = new Map()): Promise<void> {
  const { results } = await chat.prepare(`SELECT other_sub FROM chat_links WHERE sub = ? AND named = 1 AND (rel & ${CHAT_REL.up}) <> 0`).bind(sub).all<{ other_sub: string }>();
  const old = new Set(results.map((r) => r.other_sub));
  const want = new Set(ups);
  const at = iso();
  const stmts = [];
  for (const o of old)
    if (!want.has(o)) stmts.push(chat.prepare("DELETE FROM chat_links WHERE sub = ? AND other_sub = ? AND named = 1").bind(sub, o), chat.prepare("DELETE FROM chat_links WHERE sub = ? AND other_sub = ? AND named = 1").bind(o, sub));
  for (const u of want) {
    if (old.has(u)) continue;
    // 兩個人都要在聊天名錄裡（還沒打開過聊天的先放名字、頭像），名單才列得出來。
    for (const s of [sub, u]) {
      const p = people.get(s);
      if (p) stmts.push(chat.prepare("INSERT OR IGNORE INTO chat_people (sub, name, avatar, code, seen_at) VALUES (?, ?, ?, ?, '')").bind(s, p.name, p.avatar, newCode()));
    }
    stmts.push(
      chat.prepare("INSERT INTO chat_links (sub, other_sub, rel, at, named) VALUES (?, ?, ?, ?, 1) ON CONFLICT(sub, other_sub) DO UPDATE SET rel = rel | excluded.rel").bind(sub, u, CHAT_REL.up, at),
      chat.prepare("INSERT INTO chat_links (sub, other_sub, rel, at, named) VALUES (?, ?, ?, ?, 1) ON CONFLICT(sub, other_sub) DO UPDATE SET rel = rel | excluded.rel").bind(u, sub, CHAT_REL.down, at),
    );
  }
  for (let i = 0; i < stmts.length; i += 90) await chat.batch(stmts.slice(i, i + 90));
}

export type UplineLookup = (subs: string[]) => Promise<Map<string, { platinum: string | null; diamond: string | null }> | undefined>;

/**
 * 排程（每分鐘）：依序掃已註冊會員，每次最多 200 位，問中央他們的上手名字，連好上線／下線。
 * 一輪掃完休息 10 分鐘再從頭（新註冊的會員最晚十幾分鐘內就會出現在上手的「下線」）。進度記在 chat_settings。
 */
export async function sweepUplines(chat: D1Database, main: D1Database, lookup: UplineLookup, batch = 200): Promise<void> {
  const st = await chat.prepare("SELECT value FROM chat_settings WHERE key = 'upline_sweep'").first<{ value: string }>();
  const s = (st ? JSON.parse(st.value) : {}) as { cursor?: string; restAt?: string };
  if (s.restAt && Date.now() - Date.parse(s.restAt) < 600_000) return;
  const after = s.cursor ?? "";
  const { results: page } = await main.prepare("SELECT sub, name, avatar FROM member_profiles WHERE sub > ? AND sub NOT LIKE 'demo-%' AND sub NOT LIKE '@%' ORDER BY sub LIMIT ?").bind(after, batch).all<{ sub: string; name: string; avatar: string }>();
  const save = (v: { cursor?: string; restAt?: string }) => chat.prepare("INSERT INTO chat_settings (key, value) VALUES ('upline_sweep', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(v)).run();
  if (!page.length) return void (await save({ cursor: "", restAt: iso() }));
  const ups = await lookup(page.map((p) => p.sub));
  if (!ups) return; // 中央這次讀不到：下次再試同一批
  const [index, people] = await Promise.all([nameIndex(main), profilesOf(main)]);
  for (const p of page) {
    const u = ups.get(p.sub);
    if (!u) continue; // 中央沒回這位：不動他原本的連結
    await setNamedUplines(chat, p.sub, uplineSubs([u.platinum, u.diamond], index, p.sub), people);
  }
  await save(page.length < batch ? { cursor: "", restAt: iso() } : { cursor: page[page.length - 1]!.sub });
}
