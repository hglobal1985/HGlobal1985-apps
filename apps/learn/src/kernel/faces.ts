/**
 * 大頭照（杜杜龍 2026-12-18 永久）：全站每一個地方都先用上傳過的人物照，好幾張會每秒輪流換；都沒有才用登入帳號帶來的那一張。
 * 這裡把名冊給的名片換好第一張，每個畫面都不用另外處理；其他幾張由 GET /faces 給前台的 Avatar 自己輪流換。
 * 人物照＝「上台的人」的照片，加上他每一堂聲音教材上傳過的封面。
 */
import type { Roster } from "../../../../packages/member-kit/src/types.ts";
import { pubUrl } from "../domains/catalog/cards.ts";
import type { Card } from "../shared.ts";
import type { Base } from "./base.ts";
import { rows } from "./db.ts";

/** 一個人的人物照；m＝對到的會員。member 照名冊的編號找（還沒加入的，人名簿和上台的人用同一個編號）。 */
type Row = { p: string; m: string | null; urls: string[] };
/** plain＝Google 自動產生的「一個底色加名字」，不算大頭照（domains/people/plain.ts 看的）。 */
type Kept = { list: Row[]; plain: string[] };
export type Faces = { list: readonly Row[]; plain: ReadonlySet<string>; member: ReadonlyMap<string, readonly string[]>; person: ReadonlyMap<string, readonly string[]> };
const NONE: Faces = { list: [], plain: new Set(), member: new Map(), person: new Map() };
const made = new WeakMap<Kept, Faces>();

const SQL = `SELECT x.person_id AS p, p.member_id AS m, x.key, x.ver FROM (
    SELECT person_id, cover_key AS key, art_ver AS ver, 0 AS part, updated_at AS at FROM person_photos WHERE hidden = 0
    UNION ALL
    SELECT s.person_id, l.cover_key, l.art_ver, 1, l.created_at FROM lessons l JOIN media d ON d.id = l.media_id AND d.type = 'audio' JOIN courses c ON c.id = l.course_id AND c.status = 'published' JOIN lesson_people s ON s.lesson_id = l.id AND s.pos = 0
      WHERE l.cover_key IS NOT NULL
  ) x JOIN people p ON p.id = x.person_id ORDER BY x.person_id, x.part, x.at`;
async function load(b: Base): Promise<Kept> {
  const out = new Map<string, Row & { keys: Set<string> }>();
  const [photos, plain] = await Promise.all([
    rows<{ p: string; m: string | null; key: string; ver: number }>(b.db, SQL),
    rows<{ url: string }>(b.db, "SELECT url FROM plain_avatars WHERE plain = 1"),
  ]);
  for (const r of photos) {
    const had = out.get(r.p) ?? { p: r.p, m: r.m, urls: [], keys: new Set() };
    out.set(r.p, had);
    if (had.keys.has(r.key)) continue;
    had.keys.add(r.key);
    had.urls.push(pubUrl(r.key, r.ver));
  }
  return { list: [...out.values()].map(({ p, m, urls }) => ({ p, m, urls })), plain: plain.map((r) => r.url) };
}
/** 全部有人物照的人。讀不到就先當作沒有（用登入帳號的照片），不可以因為一張照片讓整頁打不開。 */
export async function facesOf(b: Base): Promise<Faces> {
  const kept = await b.snapshot("faces2", ["catalog"], () => load(b)).catch((e: unknown) => (console.error("讀不到人物照：", (e as Error).message), null));
  if (!kept) return NONE;
  const { list } = kept;
  let f = made.get(kept);
  if (!f) {
    const member = new Map<string, string[]>();
    for (const x of list) member.set(x.m ?? x.p, [...(member.get(x.m ?? x.p) ?? []), ...x.urls]);
    made.set(kept, (f = { list, plain: new Set(kept.plain), member, person: new Map(list.map((x) => [x.p, x.urls])) }));
  }
  return f;
}

/** 這個人全部的大頭照，第一張是平常顯示的。自己換過的大頭照排最前面；登入帳號帶來的，有人物照就不用。 */
export function facesFor(f: Faces, card: Pick<Card, "id" | "avatar" | "own"> | null, person?: string): string[] {
  const mine = [...new Set([...((card && f.member.get(card.id)) ?? []), ...((person && f.person.get(person)) ?? [])])];
  if (card?.avatar && !card.own && f.plain.has(card.avatar)) return mine;
  return card?.avatar && (card.own || !mine.length) ? [card.avatar, ...mine.filter((u) => u !== card.avatar)] : mine;
}

/** 平常顯示的那一張；沒有照片＝null（畫面用名字的第一個字）。card＝名冊的名片（沒加入會員的人沒有）、person＝上台的人的編號。 */
export const faceOf = (f: Faces, card: Pick<Card, "id" | "avatar" | "own"> | null | undefined, person?: string): string | null => facesFor(f, card ?? null, person)[0] ?? null;

/** 名冊窗口：拿到的每一張名片都換成他的人物照。 */
export function withFaces(roster: Roster, faces: () => Promise<Faces>): Roster {
  const put = (c: Card, f: Faces): Card => {
    if (c.state === "gone") return c; // 刪除帳號的人不留照片，用名字的第一個字
    if (c.avatar && !c.own && f.plain.has(c.avatar)) return { ...c, avatar: facesFor(f, c)[0] ?? null };
    const first = f.member.has(c.id) ? facesFor(f, c)[0] : undefined;
    return first && first !== c.avatar ? { ...c, avatar: first } : c;
  };
  const all = async (list: Promise<Card[]>): Promise<Card[]> => {
    const [cards, f] = await Promise.all([list, faces()]);
    return cards.map((c) => put(c, f));
  };
  return {
    ...roster,
    // 版本號跟著「我是誰」那一趟回來，等它回來再看人物照，不用多問一次。
    viewer: async (id) => {
      const a = await roster.viewer(id);
      return a && { ...a, card: put(a.card, await faces()) };
    },
    cards: async (ids) => {
      const [cards, f] = await Promise.all([roster.cards(ids), faces()]);
      return new Map([...cards].map(([id, c]) => [id, put(c, f)]));
    },
    card: async (id) => {
      const [c, f] = await Promise.all([roster.card(id), faces()]);
      return c && put(c, f);
    },
    people: (q) => all(roster.people(q)),
    filter: async (q) => {
      const [page, f] = await Promise.all([roster.filter(q), faces()]);
      return { ...page, cards: page.cards.map((c) => put(c, f)) };
    },
  };
}
