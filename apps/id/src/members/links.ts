/**
 * 認名字：會員填上手時打的字，是名冊上的哪一位。
 * 沒有人按之前，寫法一模一樣（而且只有一位這樣叫）就先當他；要不要真的連起來，全部由杜杜龍按。
 */
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import { norm } from "../../../../packages/shared/src/text.ts";
import type { Ctx } from "../env.ts";
import { type Who, Work } from "../lib/changes.ts";
import { inChunks, marks, rows, st, batch } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import type { UplineKind } from "./fields.ts";
import { addToBook } from "./book.ts";
import { FIND_NAMES } from "./names.ts";
import { type Book, placeBook, rankName, unitName } from "./place.ts";
import { UPLINE_LABEL } from "./uplines.ts";

type Open = { norm: string; text: string; n: number; kinds: string; guess: string | null; suggest_id: string | null; reason: string | null };
export type Who1 = { id: string; name: string; sub: string; registered: boolean };
export type NameAsk = {
  norm: string; text: string; /** 幾個人這樣填。 */ n: number; kinds: string[]; by: string[];
  /** AI 或系統建議是哪一位，和為什麼。 */ suggest: Who1 | null; reason: string | null;
  /** 還可以選的人。 */ options: Who1[];
};
/** 還沒決定的寫法（最多人填的排前面）。 */
const OPEN = `SELECT u.norm, MIN(u.text) AS text, COUNT(*) AS n, group_concat(DISTINCT u.kind) AS kinds, MAX(u.target_id) AS guess, l.suggest_id, l.reason
  FROM uplines u LEFT JOIN name_links l ON l.norm = u.norm WHERE u.state = 'text' AND u.norm IS NOT NULL AND (l.state IS NULL OR l.state = 'waiting') GROUP BY u.norm ORDER BY n DESC, u.norm LIMIT ?`;
const count = `SELECT COUNT(*) AS n FROM (SELECT DISTINCT u.norm FROM uplines u LEFT JOIN name_links l ON l.norm = u.norm WHERE u.state = 'text' AND u.norm IS NOT NULL AND (l.state IS NULL OR l.state = 'waiting'))`;
export const namesOpen = async (c: Ctx): Promise<number> => (await rows<{ n: number }>(c.roster, count))[0]?.n ?? 0;

export async function nameList(c: Ctx): Promise<{ list: NameAsk[]; total: number }> {
  const [open, total, b] = await Promise.all([rows<Open>(c.roster, OPEN, 100), namesOpen(c), placeBook(c)]);
  const [same, by, near] = await Promise.all([
    inChunks(open.map((x) => x.norm), 90, (part) => rows<{ norm: string; id: string }>(c.roster, FIND_NAMES(marks(part.length)), ...part)),
    inChunks(open.map((x) => x.norm), 90, (part) => rows<{ norm: string; name: string }>(c.roster, `SELECT u.norm, p.display AS name FROM uplines u JOIN persons p ON p.id = u.member_id WHERE u.state = 'text' AND u.norm IN (${marks(part.length)}) LIMIT 1000`, ...part)),
    closeNames(c, open.map((x) => x.norm)),
  ]);
  const ids = open.map((x) => [...new Set([x.suggest_id, ...same.filter((s) => s.norm === x.norm).map((s) => s.id), x.guess, ...(near.get(x.norm) ?? [])])].filter((v): v is string => !!v).slice(0, 6));
  const people = await smallOf(c, b, ids.flat());
  return {
    total,
    list: open.map((x, i) => {
      const exact = same.filter((s) => s.norm === x.norm);
      const suggest = people.get(x.suggest_id ?? "") ?? (exact.length === 1 ? people.get(exact[0]!.id) : undefined) ?? null;
      return {
        norm: x.norm, text: x.text, n: x.n, kinds: x.kinds.split(",").map((k) => UPLINE_LABEL[k as UplineKind] ?? k), by: by.filter((p) => p.norm === x.norm).slice(0, 5).map((p) => p.name),
        suggest, reason: x.reason ?? (suggest && exact.length === 1 ? "名字一模一樣" : null), options: ids[i]!.flatMap((id) => (id === suggest?.id ? [] : (people.get(id) ?? []))),
      };
    }),
  };
}
async function smallOf(c: Ctx, b: Book, ids: string[]): Promise<Map<string, Who1>> {
  const list = await inChunks([...new Set(ids)], 90, (part) =>
    rows<{ id: string; name: string; registered: number; unit: string | null; rank: string | null }>(c.roster, `SELECT p.id, COALESCE((SELECT n.name FROM person_names n WHERE n.member_id = p.id AND n.kind = 'couple' LIMIT 1), p.display) AS name, p.registered, p.unit, COALESCE(p.rank_own, d.rank) AS rank FROM persons p LEFT JOIN dists d ON d.id = p.dist WHERE p.state = 'ok' AND p.id IN (${marks(part.length)})`, ...part),
  );
  return new Map(list.map((x) => [x.id, { id: x.id, name: x.name, sub: [rankName(b, x.rank), unitName(b, x.unit), x.registered ? null : "還沒註冊"].filter(Boolean).join(" · "), registered: x.registered === 1 }]));
}
/** 差一個字的（賴忠廷／賴宗廷）：每個字各找一次，對到一半以上才算。 */
async function closeNames(c: Ctx, norms: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const asks = norms.map((n) => ({ n, letters: [...new Set(n.replace(/[^\p{L}]/gu, ""))].slice(0, 6) })).filter((x) => x.letters.length >= 2 && x.letters.length <= 6).slice(0, 60);
  await inChunks(asks, 5, async (part) => {
    const each = part.flatMap((x) => x.letters.map((ch) => ({ n: x.n, ch, need: Math.max(2, Math.ceil(x.letters.length / 2)) })));
    const found = await rows<{ n: string; member_id: string }>(
      c.roster,
      `SELECT w.n, t.member_id FROM (SELECT json_extract(value, '$.n') AS n, json_extract(value, '$.ch') AS ch, json_extract(value, '$.need') AS need FROM json_each(?)) w CROSS JOIN person_parts t ON t.part >= w.ch AND t.part < w.ch || char(1114111)
       GROUP BY w.n, t.member_id HAVING COUNT(DISTINCT w.ch) >= MAX(w.need) ORDER BY w.n, COUNT(DISTINCT w.ch) DESC LIMIT 400`,
      JSON.stringify(each) as SqlValue,
    );
    for (const x of found) out.set(x.n, [...(out.get(x.n) ?? []), x.member_id].slice(0, 4));
    return [];
  });
  return out;
}

export type NameDecision = { norm: string; /** 是這一位；null＝清單上沒有這個人，照原來的字；"new"＝新增到人名簿。 */ to: string | null };
/** 決定：是哪一位，或「不是」。填過這個名字的人一起接上。 */
export async function nameDecide(c: Ctx, list: NameDecision[], who: Who): Promise<{ batch: string | null; members: string[]; done: number }> {
  const w = new Work(c, "name.link", who);
  const wanted = list.slice(0, 100).filter((x) => norm(x.norm));
  const asked = wanted.map((x) => x.norm);
  const [people, links, ups] = await Promise.all([
    smallOf(c, await placeBook(c), wanted.flatMap((x) => (x.to && x.to !== "new" ? [x.to] : []))),
    inChunks(asked, 90, (part) => rows<{ norm: string; text: string; suggest_id: string | null; reason: string | null; state: string; target_id: string | null; at: string; by_id: string | null }>(c.roster, `SELECT * FROM name_links WHERE norm IN (${marks(part.length)})`, ...part)),
    inChunks(asked, 90, (part) => rows<{ member_id: string; kind: string; target_id: string | null; text: string | null; norm: string; state: string; updated_at: string }>(c.roster, `SELECT member_id, kind, target_id, text, norm, state, updated_at FROM uplines WHERE state = 'text' AND norm IN (${marks(part.length)})`, ...part)),
  ]);
  let done = 0;
  for (const x of wanted) {
    const mine = ups.filter((u) => u.norm === x.norm);
    const text = mine[0]?.text ?? links.find((l) => l.norm === x.norm)?.text ?? x.norm;
    const to = x.to === "new" ? addToBook(w, { name: text }) : x.to;
    if (to && x.to !== "new" && !people.has(to)) return fail(404, "no_member", `找不到「${text}」要接的那個人`);
    const old = links.find((l) => l.norm === x.norm);
    w.put(null, "name_links", { norm: x.norm }, old ? { ...old } : null, { text, suggest_id: old?.suggest_id ?? null, reason: old?.reason ?? null, state: to ? "yes" : "no", target_id: to, at: c.at, by_id: who.by });
    for (const u of mine) {
      // 不能是自己的上手
      const next = to && to !== u.member_id ? { target_id: to, state: "linked", updated_at: c.at } : { target_id: null, state: "text", updated_at: c.at };
      if (w.set(u.member_id, "uplines", { member_id: u.member_id, kind: u.kind }, { target_id: u.target_id, state: u.state, updated_at: u.updated_at }, next)) w.touch(u.member_id);
    }
    done++;
  }
  return { ...(await w.save()), done };
}

/** 給行動大學的 AI 看的：還沒有建議、也沒有一模一樣的人的那些字，附上差一點點的人選。 */
export async function namesForAi(c: Ctx, limit: number): Promise<{ list: { norm: string; text: string; options: { id: string; name: string; sub: string }[] }[] }> {
  const { list } = await nameList(c);
  return { list: list.filter((x) => !x.suggest && !x.reason && x.options.length).slice(0, limit).map((x) => ({ norm: x.norm, text: x.text, options: x.options.map(({ id, name, sub }) => ({ id, name, sub })) })) };
}
/** AI 的建議：只是寫在旁邊，杜杜龍按了才算。id＝null 也要記，才不會一直重問。 */
export async function nameSuggest(c: Ctx, list: { norm: string; id: string | null; reason: string }[]): Promise<{ ok: true }> {
  await batch(
    c.roster,
    list.slice(0, 100).filter((x) => x.norm).map((x) =>
      st(
        `INSERT INTO name_links (norm, text, suggest_id, reason, state, at) SELECT ?, COALESCE((SELECT MIN(text) FROM uplines WHERE norm = ? AND state = 'text'), ?), (SELECT id FROM persons WHERE id = ?), ?, 'waiting', ?
         ON CONFLICT (norm) DO UPDATE SET suggest_id = excluded.suggest_id, reason = excluded.reason, at = excluded.at WHERE name_links.state = 'waiting'`,
        x.norm, x.norm, x.norm, x.id, x.reason.slice(0, 200) || "看不出來是誰", c.at,
      ),
    ),
  );
  return { ok: true };
}
