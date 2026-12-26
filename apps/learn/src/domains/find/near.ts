/**
 * 意思相近：把名稱、介紹、海報上的字變成一串數字（AI 的「照意思找」），搜尋的字也變成數字，看哪幾筆最接近。
 * 所以搜「疼痛」找得到「不舒服」。目錄或照片改過才重做，每 10 分鐘看一次；全部重做一次也用不到免費額度的 1%。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, st, write } from "../../kernel/db.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { NEAR_KINDS, type NearKind, type SearchSetting, chunk, isListed } from "../../shared.ts";
import { AiFailed, AiStopped, runAi } from "../ai/gate.ts";
import { foldersOf } from "../albums/book.ts";
import { bookOf, centersList, nameOf } from "../centers/data.ts";

type Text = { kind: NearKind; id: string; txt: string };
/** 一次請 AI 做幾筆、一輪最多幾次（每 10 分鐘一輪）。 */
const [BATCH, ROUNDS] = [100, 10];
const keyOf = (x: { kind: string; id: string }): string => `${x.kind}\u0001${x.id}`;

/** 現在有哪些文字要找得到。草稿、下架、只給網址的不放；介紹和海報只取前 200 個字。 */
export async function textsOf(b: Base, on: (k: NearKind) => boolean): Promise<Text[]> {
  const [cat, folders, book, units] = await Promise.all([b.catalog(), foldersOf(b), bookOf(b), centersList(b)]);
  const out: Text[] = [];
  const add = (kind: NearKind, id: string, text: string, least = 1) => {
    const txt = text.replace(/\s+/g, " ").trim().slice(0, 200);
    if (on(kind) && txt.length >= least) out.push({ kind, id, txt });
  };
  for (const x of cat.list) {
    if (!isListed(x)) continue;
    add("course", x.id, x.title);
    add("intro", x.id, x.about, 4);
    for (const l of x.lessons) add("lesson", l.id, l.title);
  }
  for (const k of cat.blocks.values()) if (isListed(k.course)) add("section", k.id, k.title);
  for (const s of cat.series.values()) if (s.courses.some(isListed)) add("series", s.id, s.title || s.name);
  for (const u of units) add("center", u.id, nameOf(book, u));
  for (const f of folders) for (const s of f.shots) if (s.text) add(f.group === "edm" ? "edm" : "photo", s.id, s.text, 2);
  return out;
}

/** 一串小數 → 長度變成 1、每個數字變成 -127～127。 */
function pack(v: readonly number[]): Int8Array {
  const long = Math.hypot(...v) || 1;
  return Int8Array.from(v, (x) => Math.max(-127, Math.min(127, Math.round((x / long) * 127))));
}
const toText = (v: Int8Array): string => btoa(String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset, v.length)));
const fromText = (s: string): Int8Array => Int8Array.from(atob(s), (ch) => (ch.charCodeAt(0) << 24) >> 24);
/** 有多像：1＝一模一樣。 */
function like(a: Int8Array, b: Int8Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * (b[i] ?? 0);
  return sum / (127 * 127);
}
async function vecsOf(b: Base, texts: readonly string[], item?: string): Promise<Int8Array[]> {
  const got = await runAi<{ data?: number[][] }>(b, { job: "meaning", input: { text: texts }, work: { input: texts.reduce((n, t) => n + t.length * 2 + 2, 0) }, item });
  if (got?.data?.length !== texts.length) throw new AiFailed("AI 回來的筆數不對");
  return got.data.map(pack);
}

/** 排程：新的、改過的補上，不在了的拿掉。沒有變動就只讀一列。 */
export async function fillNear(j: Job): Promise<JobOut> {
  const set = await j.settings("search");
  if (!set.semanticEnabled) return { note: "照意思找關著" };
  const on = (k: NearKind) => set.near[k].on;
  const ver = `${await j.stamp(["catalog", "centers"])}|${(Object.keys(NEAR_KINDS) as NearKind[]).filter(on).join()}`;
  if ((await row<{ txt: string }>(j.db, "SELECT txt FROM search_vecs WHERE kind = '' AND id = ''"))?.txt === ver) return;
  const [want, had] = await Promise.all([textsOf(j, on), rows<Text>(j.db, "SELECT kind, id, txt FROM search_vecs WHERE kind <> ''")]);
  const now = new Map(want.map((x) => [keyOf(x), x.txt]));
  const old = new Map(had.map((x) => [keyOf(x), x.txt]));
  // 後台關掉的那幾類先留著，打開馬上又能用。
  const gone = had.filter((x) => on(x.kind) && !now.has(keyOf(x)));
  for (const part of chunk(gone, 90)) await write(j.db, part.map((x) => st(j.db, "DELETE FROM search_vecs WHERE kind = ? AND id = ?", x.kind, x.id)));
  const todo = want.filter((x) => old.get(keyOf(x)) !== x.txt);
  let done = 0;
  let missed = 0;
  for (const part of chunk(todo, BATCH).slice(0, ROUNDS)) {
    if (j.left() < 60_000) break;
    await j.guard();
    try {
      const vecs = await vecsOf(j, part.map((x) => x.txt), `near:${keyOf(part[0]!)}:${part.length}`);
      await write(j.db, part.map((x, i) => st(j.db, "INSERT OR REPLACE INTO search_vecs (kind, id, txt, vec) VALUES (?, ?, ?, ?)", x.kind, x.id, x.txt, toText(vecs[i]!))));
      done += part.length;
    } catch (e) {
      if (e instanceof AiStopped) return { note: `做了 ${done} 筆；${e.message}` };
      if (!(e instanceof AiFailed)) throw e;
      missed += part.length; // 這一批試過好幾次都不行：先跳過，不要卡住後面的
      if (!e.gaveUp) break;
    }
  }
  if (done + missed === todo.length) await write(j.db, [st(j.db, "INSERT OR REPLACE INTO search_vecs (kind, id, txt, vec) VALUES ('', '', ?, '')", ver)]);
  j.mem.notes.delete(ALL);
  return { note: todo.length || gone.length ? `補了 ${done} 筆，還有 ${todo.length - done} 筆${gone.length ? `，拿掉 ${gone.length} 筆` : ""}` : "" };
}

type Vec = Text & { v: Int8Array };
const ALL = "find.vecs";
async function allVecs(b: Base): Promise<Vec[]> {
  const had = b.mem.note<Vec[]>(ALL);
  if (had) return had;
  const list = (await rows<Text & { vec: string }>(b.db, "SELECT kind, id, txt, vec FROM search_vecs WHERE kind <> ''")).map((r) => ({ kind: r.kind, id: r.id, txt: r.txt, v: fromText(r.vec) }));
  b.mem.keep(ALL, list, 600_000);
  return list;
}

/**
 * 只看意思會誤判（搜「晚安面膜」跑出不相干的海報），所以再看字面：打的字裡相鄰兩個字有幾成出現，出現越多加越多；
 * 一個都沒出現就扣分，字多又雜的（海報、照片、課程介紹）扣得多。
 */
export function byWords(q: string, txt: string, kind: NearKind, s: SearchSetting): number {
  const plain = (t: string) => t.toLowerCase().replace(/\s+/g, "");
  const [ask, text] = [plain(q), plain(txt)];
  const pairs = new Set(Array.from({ length: Math.max(0, ask.length - 1) }, (_, i) => ask.slice(i, i + 2)));
  if (!pairs.size) return 0;
  const hit = [...pairs].filter((p) => text.includes(p)).length;
  return hit ? (s.lexBonus * hit) / pairs.size : -(kind === "edm" || kind === "photo" || kind === "intro" ? s.lexPenalty : s.lexPenaltyAll);
}

export type Close = Text & { /** 加分、扣分以後的分數。 */ score: number; pass: boolean };
/** 照意思排好，最像的在前面；pass＝過得了門檻。AI 沒有回答會丟錯誤，叫的人自己決定要不要當成沒有。 */
export async function closest(b: Base, q: string, s: SearchSetting, n: number, only?: readonly NearKind[]): Promise<Close[]> {
  const list = (await allVecs(b)).filter((x) => s.near[x.kind].on && (!only || only.includes(x.kind)));
  if (!list.length || [...q].length < 2) return [];
  const slot = `find.ask:${q}`;
  let mine = b.mem.note<Int8Array>(slot);
  if (!mine) b.mem.keep(slot, (mine = (await vecsOf(b, [q]))[0]!), 3600_000);
  return list
    .map((x) => {
      const score = like(mine, x.v) + s.near[x.kind].boost + byWords(q, x.txt, x.kind, s);
      return { kind: x.kind, id: x.id, txt: x.txt, score, pass: score >= s.semanticMin };
    })
    .sort((a, z) => z.score - a.score)
    .slice(0, n);
}
/** 過得了門檻的，照後台排的先後：同一類放一起，再比分數。 */
export async function nearest(c: Ctx, q: string, s: SearchSetting, only?: readonly NearKind[]): Promise<Close[]> {
  if (!s.semanticEnabled) return [];
  const list = (await closest(c, q, s, s.semanticLimit, only)).filter((x) => x.pass);
  return list.sort((a, z) => s.near[a.kind].prio - s.near[z.kind].prio || z.score - a.score);
}
