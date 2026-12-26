/** 個人頁上主推的清單和課程：本人挑、大家看。課程照「看的人」能不能看決定要不要出現。 */
import { type MyPicks, PICK_MAX, type Picks } from "../../../../../packages/shared/src/picks.ts";
import type { Card, TileRef } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { marks, rows, st } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import { get, post, type Routes } from "../../kernel/router.ts";
import { tilesOf } from "../../kernel/tiles.ts";
import type { Course, CourseGate } from "../catalog/index.ts";
import { COUNTED, type Counted, headsOf } from "../lists/data.ts";

type Row = { kind: "list" | "course"; ref: string };
const refsOf = (list: readonly Row[], kind: Row["kind"], max: number): string[] => list.filter((r) => r.kind === kind).map((r) => r.ref).slice(0, max);
const courses = async (c: Ctx, ids: readonly string[]) => {
  const got = await tilesOf(c, ids.map((id): TileRef => ({ kind: "course", id })));
  return ids.flatMap((id) => got.get(`course:${id}`) ?? []);
};
const mineLists = (c: Ctx, id: string): Promise<Counted[]> => rows<Counted>(c.db, `${COUNTED} WHERE l.member_id = ? ORDER BY l.pos, l.created_at`, id);
const picked = (c: Ctx, id: string): Promise<Row[]> => rows<Row>(c.db, "SELECT kind, ref FROM member_picks WHERE member_id = ? ORDER BY pos", id);

/** 某一位主推的（個人頁用）。沒有會員編號的人，清單沒有網址，就不列。 */
export async function picksOf(c: Ctx, who: Pick<Card, "id" | "code">): Promise<Picks> {
  const list = await picked(c, who.id);
  const ids = refsOf(list, "list", PICK_MAX.lists);
  const [rowsOf, tiles] = await Promise.all([
    ids.length && who.code ? rows<Counted>(c.db, `${COUNTED} WHERE l.member_id = ? AND l.id IN (${marks(ids.length)})`, who.id, ...ids) : [],
    courses(c, refsOf(list, "course", PICK_MAX.courses)),
  ]);
  const heads = await headsOf(c, rowsOf.filter((r) => r.n > 0), who.code);
  return { lists: ids.flatMap((id) => heads.find((h) => h.id === id) ?? []), courses: tiles };
}
async function theirs(c: Ctx): Promise<Picks> {
  const who = await c.roster.card(c.params.id!);
  return who?.state === "ok" ? picksOf(c, who) : notFound("這一位");
}

/** 可以推薦的課：上架的、不用私密連結的，而且自己報名過、學過或上過台。 */
const mayPick = (g: CourseGate, x: Course): boolean =>
  x.status === "published" && !x.scope.startsWith("link_") && g.course(x).see && (g.enrolled.has(x.id) || g.started.has(x.id) || !!g.facts(x).mine);
async function canPick(c: Ctx): Promise<{ lists: Counted[]; courses: string[] }> {
  const [cat, g, lists] = await Promise.all([c.catalog(), c.gate(), mineLists(c, c.me.id)]);
  return { lists, courses: [...cat.courses.values()].filter((x) => mayPick(g, x)).map((x) => x.id) };
}
async function shown(c: Ctx, can: { lists: Counted[]; courses: string[] }, list: readonly Row[]): Promise<MyPicks> {
  const [heads, tiles] = await Promise.all([headsOf(c, can.lists, c.me.code), courses(c, can.courses)]);
  return {
    lists: refsOf(list, "list", PICK_MAX.lists).flatMap((id) => heads.find((h) => h.id === id) ?? []),
    courses: refsOf(list, "course", PICK_MAX.courses).flatMap((id) => tiles.find((t) => t.id === id) ?? []),
    can: { lists: heads, courses: tiles },
  };
}
const mine = async (c: Ctx): Promise<MyPicks> => {
  const [can, list] = await Promise.all([canPick(c), picked(c, c.me.id)]);
  return shown(c, can, list);
};

const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : []);
/** 一次送整份（順序就是畫面上的順序）；不是自己的清單、不能推薦的課不會存。 */
async function save(c: Ctx): Promise<MyPicks> {
  const b = await c.body<{ lists?: unknown; courses?: unknown }>();
  const can = await canPick(c);
  const list: Row[] = [
    ...ids(b.lists).filter((id) => can.lists.some((l) => l.id === id)).slice(0, PICK_MAX.lists).map((ref) => ({ kind: "list" as const, ref })),
    ...ids(b.courses).filter((id) => can.courses.includes(id)).slice(0, PICK_MAX.courses).map((ref) => ({ kind: "course" as const, ref })),
  ];
  await c.db.batch([
    st(c.db, "DELETE FROM member_picks WHERE member_id = ?", c.me.id),
    st(c.db, "INSERT INTO member_picks (member_id, kind, ref, pos, at) SELECT ?, json_extract(value, '$.kind'), json_extract(value, '$.ref'), key, ? FROM json_each(?)", c.me.id, c.now, JSON.stringify(list)),
  ]);
  return shown(c, can, list);
}
export const pickRoutes: Routes = [get("/members/picks", "ready", mine), post("/members/picks", "ready", save), get("/members/:id/picks", "guest", theirs)];
