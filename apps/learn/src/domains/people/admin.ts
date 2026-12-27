/**
 * 後台「上台的人」：名字和其他寫法、認成哪一位會員、兩種寫法合起來。只有超級管理員能用，每一步都能復原。
 * 還在人名簿上的人（人物編號和名冊編號一樣），認成會員、合併時會員中心那邊也一起合起來，七天內可以拆回。
 */
import { IdError } from "../../../../../packages/member-kit/src/types.ts";
import type { Dup, MergeRow, NameMatch } from "../../../../../packages/shared/src/id-api.ts";
import { type Card, SPEAKER_NAME, SPEAKER_TITLE, type SpeakerEdit, type SpeakerHint, type SpeakerList, type SpeakerMember, clip, norm, uniq } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, inserts, many, rows, st, write } from "../../kernel/db.ts";
import { facesFor, facesOf } from "../../kernel/faces.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import type { Catalog, Person } from "../catalog/index.ts";
import { follow } from "../members/follow.ts";
import { rosterId } from "./who.ts";

type Named = { key: string; person_id: string; name: string };
type Row = Record<string, string | number | null>;
type Done = { undo: UndoInfo; note?: string };

const memberOf = (x: Card): SpeakerMember => ({ id: x.id, code: x.code, name: x.name, avatar: x.avatar, rankName: x.rankName, registered: x.registered, center: x.center?.name ?? "" });
const day = (l: Person["lessons"][number]): string => l.on ?? l.course.starts ?? "";

/** GET /admin/speakers */
export async function speakerList(c: Ctx): Promise<SpeakerList> {
  const cat = await c.catalog();
  const list = [...cat.people.values()];
  const [[names, skips], cards, faces, ranks] = await Promise.all([
    many<[Named, { id: string; skip_json: string }]>(c.db, st(c.db, "SELECT key, person_id, name FROM person_names"), st(c.db, SKIPS)),
    c.roster.cards(list.map(rosterId)), facesOf(c), ranksOf(c),
  ]);
  const others = new Map<string, string[]>();
  for (const n of names) if (n.key !== norm(cat.people.get(n.person_id)?.name ?? "")) others.set(n.person_id, [...(others.get(n.person_id) ?? []), n.name]);
  const items = list.map((p) => {
    const card = cards.get(rosterId(p));
    const live = p.lessons.filter((l) => l.course.status !== "archived");
    return {
      id: p.id, name: p.name, others: others.get(p.id) ?? [], path: card?.code ? `/${card.code}` : p.code ? `/${p.code}` : `/person/${p.id}`,
      member: p.member && card?.registered ? memberOf(card) : null, book: !!card && !card.registered,
      pic: facesFor(faces, card ?? null, p.id)[0] ?? null, photos: p.photos.length, lessons: live.length,
      last: live.reduce((a, l) => (day(l) > a ? day(l) : a), "") || null, rank: p.rank, title: p.title, askOff: p.askOff,
    };
  });
  const hints = await hintsOf(c, list, cards, skipsOf(skips)).catch((e: unknown) => (console.error("認人的建議列不出來：", (e as Error).message), null));
  return {
    items: items.sort((a, b) => b.lessons - a.lessons || a.name.localeCompare(b.name, "zh-Hant")), hints: hints ?? [],
    ranks: ranks.map((r) => ({ code: r.code, name: r.name })), ...(hints ? {} : { unsure: true as const }),
  };
}
/** 「今天」的那一張卡用：現在有幾位可以認。 */
export async function speakerHints(c: Ctx): Promise<{ name: string }[]> {
  const cat = await c.catalog();
  const list = [...cat.people.values()].filter((p) => !p.member);
  if (!list.length) return [];
  const [cards, skips] = await Promise.all([c.roster.cards(list.map(rosterId)), rows<{ id: string; skip_json: string }>(c.db, SKIPS)]);
  return (await hintsOf(c, list, cards, skipsOf(skips))).map((h) => ({ name: cat.people.get(h.id)!.name }));
}
const SKIPS = "SELECT id, skip_json FROM people WHERE skip_json <> '[]'";
const skipsOf = (list: { id: string; skip_json: string }[]) => new Map(list.map((x) => [x.id, new Set(JSON.parse(x.skip_json) as string[])]));
/** 還沒認過、名字剛好和一位會員一模一樣的，再加上會員中心自己找到的「像同一個人」。按過「不是他」的不再列。 */
async function hintsOf(c: Ctx, list: readonly Person[], cards: ReadonlyMap<string, Card>, skip: ReadonlyMap<string, ReadonlySet<string>>): Promise<SpeakerHint[]> {
  const free = new Map(list.filter((p) => !p.member || cards.get(p.member)?.registered === false).map((p) => [rosterId(p), p]));
  if (!free.size) return [];
  const [match, dups] = await Promise.all([
    c.id.call<{ list: NameMatch[] }>("names/match", { names: uniq([...free.values()].map((p) => p.name)).slice(0, 500), members: true }),
    c.id.call<{ list: Dup[] }>("dups/list", {}, c.token),
  ]);
  const same = new Map(match.list.flatMap((x) => (x.id && x.registered ? [[x.name, x.id] as const] : [])));
  const found = new Map([...free.values()].flatMap((p) => (same.has(p.name) ? [[p.id, same.get(p.name)!] as const] : [])));
  for (const { a, b } of dups.list)
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const p = !x.registered && y.registered ? free.get(x.id) : undefined;
      if (p && !found.has(p.id)) found.set(p.id, y.id);
    }
  const who = await c.roster.cards([...found.values()]);
  return [...found].flatMap(([id, m]) => {
    const card = who.get(m);
    return card?.registered && card.state === "ok" && !skip.get(id)?.has(m) ? [{ id, member: memberOf(card) }] : [];
  });
}
/** POST /admin/speakers/:id/skip { member }：「不是他」，以後不再建議這一位。 */
export async function speakerSkip(c: Ctx): Promise<{ ok: true }> {
  const { member } = await c.body<{ member?: unknown }>();
  if (typeof member !== "string" || !member) return fail(400, "bad_input", "少了會員編號");
  const { p } = await find(c);
  await write(c.db, [st(c.db, "UPDATE people SET skip_json = json_insert(skip_json, '$[#]', ?1) WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM json_each(skip_json) WHERE value = ?1)", member, p.id)]);
  return { ok: true };
}

async function find(c: Ctx, id = c.params["id"]!): Promise<{ cat: Catalog; p: Person }> {
  const cat = await c.catalog();
  return { cat, p: cat.people.get(id) ?? notFound("這一位") };
}
/** 這個編號還在人名簿上、不是會員。 */
async function inBook(c: Ctx, id: string): Promise<boolean> {
  const x = await c.roster.card(id);
  return x?.id === id && !x.registered && x.state === "ok";
}

// ───────────── 名字、獎銜、傳統職業、問 AI ─────────────
type Was = { id: string; name: string; rank: string; title: string; ask_off: number; names: Named[] };
const cleanName = (v: unknown): string => clip(String(v ?? "").replace(/\s+/g, " ").trim(), SPEAKER_NAME);
const namesOf = (c: Ctx, id: string): Promise<Named[]> => rows<Named>(c.db, "SELECT key, person_id, name FROM person_names WHERE person_id = ?", id);

/** PUT /admin/speakers/:id：改名字、其他寫法、預設的獎銜、傳統職業、要不要讓人問 AI。改名後舊的寫法留著，以前打的教材照樣對得到。 */
export async function speakerEdit(c: Ctx): Promise<Done> {
  const [{ cat, p }, b, ranks] = await Promise.all([find(c), c.body<SpeakerEdit>(), ranksOf(c)]);
  const name = b.name === undefined ? p.name : cleanName(b.name);
  if (!name) return fail(400, "check", "請輸入名字");
  if (b.rank && !ranks.some((r) => r.code === b.rank)) return fail(400, "check", "沒有這個獎銜");
  const now = await namesOf(c, p.id);
  const others = b.others === undefined ? now.map((n) => n.name) : (Array.isArray(b.others) ? b.others : []).map(cleanName).slice(0, 20);
  const want = new Map([...others, ...(name === p.name ? [] : [p.name]), name].filter(Boolean).map((n) => [norm(n), n]));
  for (const [key, text] of want) {
    const other = cat.names.get(key);
    if (other && other.id !== p.id) return fail(409, "taken", text === other.name ? `「${text}」已經是另一位上台的人` : `「${text}」已經是「${other.name}」的其他寫法`);
  }
  const was: Was = { id: p.id, name: p.name, rank: p.rank, title: p.title, ask_off: Number(p.askOff), names: now };
  const next: Was = {
    id: p.id, name, rank: b.rank ?? p.rank, title: b.title === undefined ? p.title : clip(String(b.title ?? "").trim(), SPEAKER_TITLE), ask_off: Number(b.askOff ?? p.askOff),
    names: [...want].map(([key, text]) => ({ key, person_id: p.id, name: text })),
  };
  const renamed = name !== p.name;
  const back = undoable(c, "people.edit", renamed ? `已改名為「${name}」` : "已儲存", was);
  await write(c.db, [...putPerson(c, next), audit(c, renamed ? "person.rename" : "person.edit", "person", p.id, renamed ? `${p.name} → ${name}` : name), back.stmt, bump(c.db, "catalog")]);
  const note = renamed ? await bookName(c, p.id, name) : undefined;
  return { undo: back.undo, ...(note ? { note } : {}) };
}
const putPerson = (c: Ctx, w: Was): Stmt[] => [
  st(c.db, "UPDATE people SET name = ?, rank = ?, title = ?, ask_off = ?, updated_at = ? WHERE id = ?", w.name, w.rank, w.title, w.ask_off, c.now, w.id),
  st(c.db, "DELETE FROM person_names WHERE person_id = ?", w.id),
  ...inserts(c.db, "person_names", ["key", "person_id", "name"], w.names.map((n) => [n.key, n.person_id, n.name]), "OR IGNORE"),
];
/** 人名簿上的名字跟著改；那邊改不了不擋，回一句原因。 */
async function bookName(c: Ctx, id: string, name: string): Promise<string | undefined> {
  if (!(await inBook(c, id))) return undefined;
  return c.id.call("book/save", { id, name }, c.token).then(() => undefined, (e: unknown) => `人名簿上的名字沒有一起改：${e instanceof IdError ? e.message : "會員中心沒有回答，請到人名簿再改一次"}`);
}
export async function undoEdit(c: Ctx, w: Was): Promise<void> {
  const { p } = await find(c, w.id);
  await write(c.db, [...putPerson(c, w), bump(c.db, "catalog")]);
  if (p.name !== w.name) await bookName(c, w.id, w.name);
}

// ───────────── 認成哪一位會員 ─────────────
const joinBook = (c: Ctx, kept: string, dropped: string): Promise<unknown> => c.id.call("merge/do", { kept, dropped, ok: "ok" }, c.token);
/** 把當時在會員中心合起來的那一次拆回；沒有合過、超過七天的拆不了，回 false。 */
async function splitBook(c: Ctx, kept: string, dropped: string): Promise<boolean> {
  const { list } = await c.id.call<{ list: MergeRow[] }>("merge/list", {}, c.token);
  const hit = list.find((x) => x.kept.id === kept && x.dropped.id === dropped && x.canUndo && !x.undoneAt);
  if (hit) await c.id.call("merge/undo", { id: hit.id }, c.token);
  return !!hit;
}
const catchUp = (c: Ctx): void => c.after(() => follow(c), "跟上會員中心");

/** 換成認哪一位（null＝誰都不是）：先和原來那一位拆開，再和新的那一位合起來。 */
async function relink(c: Ctx, p: Person, to: string | null, more: (Stmt | false)[] = []): Promise<void> {
  if (to) {
    const card = await c.roster.card(to);
    if (!card?.registered || card.state !== "ok") return fail(404, "not_found", "找不到這位會員");
  }
  const split = p.member && p.member !== to ? await splitBook(c, p.member, p.id) : false;
  if (to && to !== p.member && (split || (await inBook(c, p.id)))) await joinBook(c, to, p.id);
  await write(c.db, [
    st(c.db, "UPDATE people SET member_id = ?, updated_at = ? WHERE id = ?", to, c.now, p.id), audit(c, to ? "person.link" : "person.unlink", "person", p.id, p.name), ...more, bump(c.db, "catalog"),
  ]);
  catchUp(c);
}
/** PUT /admin/speakers/:id/member { member }；null＝解除。 */
export async function speakerLink(c: Ctx): Promise<Done> {
  const [{ p }, { member }] = await Promise.all([find(c), c.body<{ member?: string | null }>()]);
  if (member !== null && (typeof member !== "string" || !member)) return fail(400, "bad_input", "少了會員編號");
  const back = undoable(c, "people.link", member ? `「${p.name}」認好了` : `「${p.name}」解除了`, { id: p.id, member: p.member });
  await relink(c, p, member, [back.stmt]);
  return { undo: back.undo };
}
export async function undoLink(c: Ctx, d: { id: string; member: string | null }): Promise<void> {
  const { p } = await find(c, d.id);
  await relink(c, p, d.member);
}

// ───────────── 兩種寫法合成一位 ─────────────
/** 合起來之前的樣子：復原用。 */
type Joined = { into: string; intoMember: string | null; intoCode: string | null; merges: [kept: string, dropped: string][]; person: Row; lessons: Row[]; names: string[]; photos: string[]; slugs: Row[]; items: string[]; views: number };
const IN = "SELECT value FROM json_each(?)";

/** POST /admin/speakers/:id/merge { into }：這一位的教材、照片、寫法、網址全部歸到 into 那一位。 */
export async function speakerMerge(c: Ctx): Promise<Done> {
  const { into: to } = await c.body<{ into?: string }>();
  const [{ p: from }, { p: into }] = await Promise.all([find(c), find(c, String(to ?? ""))]);
  if (from.id === into.id) return fail(400, "same", "不能和自己合併");
  if (from.member && into.member && from.member !== into.member) return fail(409, "two_members", "兩位認成了不同的會員，請先解除其中一位");
  const [bf, bi] = await Promise.all([inBook(c, from.id), inBook(c, into.id)]);
  const member = into.member ?? from.member;
  // 會員中心那邊要合到誰：認過的會員 > 留下來的這一位 > 只有被合併的在人名簿上，就繼續用他那一筆。
  const home = member ?? (bi ? into.id : bf ? from.id : null);
  const merges = home ? [...(bf ? [from.id] : []), ...(bi ? [into.id] : [])].filter((x) => x !== home).map((x): [string, string] => [home, x]) : [];
  const [person, lessons, names, photos, slugs, items, twice, views] = await many<[Row, Row, { key: string }, { id: string }, Row, { id: string }, { lesson_id: string }, { views: number }]>(
    c.db,
    st(c.db, "SELECT * FROM people WHERE id = ?", from.id),
    st(c.db, "SELECT * FROM lesson_people WHERE person_id = ?", from.id),
    st(c.db, "SELECT key FROM person_names WHERE person_id = ?", from.id),
    st(c.db, "SELECT id FROM person_photos WHERE person_id = ?", from.id),
    st(c.db, "SELECT * FROM slugs WHERE kind = 'person' AND target_id = ?", from.id),
    st(c.db, "SELECT id FROM list_items i WHERE kind = 'person' AND ref = ?1 AND NOT EXISTS (SELECT 1 FROM list_items o WHERE o.list_id = i.list_id AND o.kind = 'person' AND o.ref = ?2)", from.id, into.id),
    st(c.db, "SELECT a.lesson_id FROM lesson_people a JOIN lesson_people b ON b.lesson_id = a.lesson_id AND b.person_id = ?2 WHERE a.person_id = ?1", from.id, into.id),
    st(c.db, "SELECT views FROM counts WHERE kind = 'person' AND target_id = ?", from.id),
  );
  for (const [kept, dropped] of merges) await joinBook(c, kept, dropped);
  const was: Joined = {
    into: into.id, intoMember: into.member, intoCode: into.code, merges, person: person[0]!, lessons, names: names.map((x) => x.key), photos: photos.map((x) => x.id), slugs, items: items.map((x) => x.id), views: views[0]?.views ?? 0,
  };
  const back = undoable(c, "people.merge", `「${from.name}」合併到「${into.name}」了`, was);
  await write(c.db, [
    // 同一筆教材兩種寫法都掛著：留下 into 那一個。
    st(c.db, `DELETE FROM lesson_people WHERE person_id = ? AND lesson_id IN (${IN})`, from.id, JSON.stringify(twice.map((x) => x.lesson_id))),
    st(c.db, "UPDATE lesson_people SET person_id = ? WHERE person_id = ?", into.id, from.id),
    st(c.db, "UPDATE person_names SET person_id = ? WHERE person_id = ?", into.id, from.id),
    st(c.db, "UPDATE person_photos SET person_id = ? WHERE person_id = ?", into.id, from.id),
    st(c.db, "UPDATE slugs SET target_id = ?1, moved = CASE WHEN ?3 = 1 AND slug = ?4 THEN 0 ELSE 1 END WHERE kind = 'person' AND target_id = ?2", into.id, from.id, Number(!into.code), from.code),
    // 舊編號也留一筆：清單、聊天、分享出去的 /person/… 照樣打得開。
    st(c.db, "INSERT OR IGNORE INTO slugs (slug, kind, target_id, moved, created_at) VALUES (?, 'person', ?, 1, ?)", from.id, into.id, c.now),
    st(c.db, `UPDATE list_items SET ref = ? WHERE id IN (${IN})`, into.id, JSON.stringify(was.items)),
    was.views > 0 && st(c.db, "INSERT INTO counts (kind, target_id, views) VALUES ('person', ?1, ?2) ON CONFLICT(kind, target_id) DO UPDATE SET views = views + ?2", into.id, was.views),
    st(c.db, "UPDATE people SET member_id = ?, code = COALESCE(code, ?), updated_at = ? WHERE id = ?", home === into.id ? null : home, from.code, c.now, into.id),
    st(c.db, "DELETE FROM people WHERE id = ?", from.id),
    audit(c, "person.merge", "person", into.id, `${from.name} → ${into.name}`), back.stmt, bump(c.db, "catalog"),
  ]);
  if (merges.length) catchUp(c);
  return { undo: back.undo };
}
export async function undoMerge(c: Ctx, d: Joined): Promise<void> {
  const from = String(d.person["id"]);
  for (const [kept, dropped] of [...d.merges].reverse()) await splitBook(c, kept, dropped);
  const put = (table: string, list: Row[], how: "OR IGNORE" | "OR REPLACE"): Stmt[] => (list[0] ? inserts(c.db, table, Object.keys(list[0]), list.map((r) => Object.values(r)), how) : []);
  await write(c.db, [
    ...put("people", [d.person], "OR REPLACE"),
    // 合併時改掛到 into 的那幾筆拿掉，再把原來的放回去（本來兩個都掛著的，into 那一筆位置不同，不會動到）。
    st(c.db, "DELETE FROM lesson_people WHERE person_id = ? AND (lesson_id, pos) IN (SELECT json_extract(value, '$.lesson_id'), json_extract(value, '$.pos') FROM json_each(?))", d.into, JSON.stringify(d.lessons)),
    ...put("lesson_people", d.lessons, "OR IGNORE"),
    st(c.db, `UPDATE person_names SET person_id = ? WHERE key IN (${IN})`, from, JSON.stringify(d.names)),
    st(c.db, `UPDATE person_photos SET person_id = ? WHERE id IN (${IN})`, from, JSON.stringify(d.photos)),
    st(c.db, "DELETE FROM slugs WHERE kind = 'person' AND slug = ? AND target_id = ?", from, d.into),
    ...put("slugs", d.slugs, "OR REPLACE"),
    st(c.db, `UPDATE list_items SET ref = ? WHERE id IN (${IN})`, from, JSON.stringify(d.items)),
    d.views > 0 && st(c.db, "UPDATE counts SET views = MAX(0, views - ?) WHERE kind = 'person' AND target_id = ?", d.views, d.into),
    st(c.db, "UPDATE people SET member_id = ?, code = ?, updated_at = ? WHERE id = ?", d.intoMember, d.intoCode, c.now, d.into),
    bump(c.db, "catalog"),
  ]);
  if (d.merges.length) catchUp(c);
}
