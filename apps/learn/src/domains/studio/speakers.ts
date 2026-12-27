/** 上台的人：把打進來的名字對到人。對得到就用同一個人；從名冊挑的會員直接連到他；都沒有就新增一位（之後在「認人」頁合併）。 */
import { type LessonDoc, type PersonDoc, type RankStep, type StudioDoc, norm, same } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import type { Catalog, Person } from "../catalog/types.ts";
import { insertAll, updateAll } from "./bulk.ts";

/** 對好人的文件＋要新增的人。沒改到的教材原樣不動。 */
export async function matchPeople(b: Base, cat: Catalog, cur: StudioDoc | null, next: StudioDoc): Promise<{ doc: StudioDoc; stmts: (Stmt | null)[] }> {
  const touched = Object.values(next.lessons).filter((l) => !same(l.people, cur?.lessons[l.id]?.people ?? []));
  const members = [...new Set(touched.flatMap((l) => l.people.flatMap((p) => (p.member ? [p.member] : []))))];
  const cards = members.length ? await b.roster.cards(members) : new Map();
  const fresh = new Map<string, { id: string; name: string; member: string | null; rank: string; title: string }>();
  const byName = (name: string): Person | undefined => cat.names.get(norm(name));
  const match = (p: PersonDoc): { id: string; name: string } => {
    const known = p.id ? cat.people.get(p.id) : undefined;
    // 挑了人又把名字改掉＝不是這個人了。
    if (known && (!p.name || p.name === known.name || byName(p.name) === known)) return { id: known.id, name: known.name };
    if (p.member) {
      const linked = cat.speakers.get(p.member)?.[0];
      if (linked) return { id: linked.id, name: linked.name };
      const card = cards.get(p.member) ?? fail(400, "bad_input", `找不到會員「${p.name}」，請重新選一次`);
      // 還沒填本名的，不拿登入帳號的名稱去認人
      const twin = card.noName ? undefined : byName(card.name);
      // 已經有同名、還沒認過是哪位會員的人：放在同一個人底下，是不是這位會員由「認人」頁確認，不自動認。
      if (twin && !twin.member) return { id: twin.id, name: twin.name };
      const k = `m:${p.member}`;
      const made = fresh.get(k) ?? { id: newId("u-"), name: card.name, member: p.member, rank: p.rank, title: p.title };
      fresh.set(k, made);
      return { id: made.id, name: made.name };
    }
    const had = byName(p.name);
    if (had) return { id: had.id, name: had.name };
    const k = norm(p.name);
    const made = fresh.get(k) ?? { id: newId("u-"), name: p.name, member: null, rank: p.rank, title: p.title };
    fresh.set(k, made);
    return { id: made.id, name: made.name };
  };
  if (!touched.length) return { doc: next, stmts: [] };
  const lessons = { ...next.lessons };
  for (const l of touched) {
    const seen = new Set<string>();
    const people = l.people.map(({ member: _, ...p }) => ({ ...p, ...match({ ...p, member: _ }) })).filter((p) => !seen.has(p.id) && seen.add(p.id));
    // 封面照片只用一位；沒指定就不寫（畫面自己用第一位）。
    const face = people.findIndex((p) => p.face);
    lessons[l.id] = { ...l, people: people.map((p, i) => ({ ...p, face: i === face })) } satisfies LessonDoc;
  }
  const made = [...fresh.values()];
  return {
    doc: { ...next, lessons },
    stmts: [
      insertAll(b.db, "people", made.map((p) => ({ id: p.id, name: p.name, member_id: p.member, rank: p.rank, title: p.title, created_at: b.now, updated_at: b.now }))),
      // 名字已經是別人的寫法（同名的會員）：不蓋掉，這一位先沒有自己的寫法。
      insertAll(b.db, "person_names", made.map((p) => ({ key: norm(p.name), person_id: p.id, name: p.name })), { how: "OR IGNORE" }),
    ],
  };
}

/** 之後新增教材時預設帶出來的獎銜、傳統職業：獎銜只往上，傳統職業用最近填的。 */
export async function rememberTitles(b: Base, ranks: readonly RankStep[], cur: StudioDoc | null, next: StudioDoc): Promise<Stmt | null> {
  const said = new Map<string, { rank: string; title: string; on: string }>();
  const level = (code: string) => ranks.find((r) => r.code === code)?.level ?? 0;
  for (const l of Object.values(next.lessons)) {
    if (same(l.people, cur?.lessons[l.id]?.people ?? [])) continue;
    const on = l.on ?? next.course.starts ?? "";
    for (const p of l.people) {
      const had = said.get(p.id);
      said.set(p.id, { rank: had && level(had.rank) >= level(p.rank) ? had.rank : p.rank, title: p.title && (!had?.title || on >= had.on) ? p.title : (had?.title ?? ""), on: had && had.on > on ? had.on : on });
    }
  }
  const ids = [...said.keys()];
  if (!ids.length) return null;
  const now = await rows<{ id: string; rank: string; title: string }>(b.db, "SELECT id, rank, title FROM people WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(ids));
  return updateAll(
    b.db,
    "people",
    now.flatMap((r) => {
      const s = said.get(r.id)!;
      const rank = level(s.rank) > level(r.rank) ? s.rank : r.rank;
      const title = s.title || r.title;
      return rank === r.rank && title === r.title ? [] : [{ id: r.id, rank, title, updated_at: b.now }];
    }),
  );
}
