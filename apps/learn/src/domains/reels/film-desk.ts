/** 後台「微信影片分類」：看每一支自動分到哪一類，一次選很多支改。 */
import { type FilmMove, type FilmShelf, type ReelFilm, type ReelFilms, FILM_SHELVES, REEL_TAB_NAMES, REEL_TOPIC_TABS, clip, norm } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { goneNow } from "../depot/nas-gone.ts";
import { type Film, type Films, FILM_TAG, filmPic, loadFilms } from "./films.ts";

const PAGE = 60;
const LIST = "(SELECT value FROM json_each(?))";
const shelfIn = (v: unknown): FilmShelf => FILM_SHELVES.find((k) => k === v) ?? "all";
const on = (x: Film, shelf: FilmShelf): boolean => (shelf === "all" ? true : shelf === "off" ? x.how === "off" : x.how !== "off" && (shelf === "none" ? !x.topics.length : x.topics.includes(shelf)));
const wordsIn = (v: unknown): string => (typeof v === "string" ? norm(clip(v.trim(), 60)) : "");
const found = (f: Films, q: string): Film[] => (q ? f.list.filter((x) => norm([x.title, x.from, ...x.tags.map((t) => t.name)].join("|")).includes(q)) : f.list);

/** GET /admin/reel-films?shelf=&q=&after= */
export async function filmsPage(c: Ctx): Promise<ReelFilms> {
  const [f, gone] = await Promise.all([loadFilms(c, true), goneNow(c)]);
  const all = found(f, wordsIn(c.q("q")));
  const list = all.filter((x) => on(x, shelfIn(c.q("shelf"))));
  const from = c.qn("after", 0, 0, 1e6);
  const shut = (x: Film) => f.locks[x.lock]!.level === "private";
  return {
    items: await Promise.all(list.slice(from, from + PAGE).map(async (x): Promise<ReelFilm> => ({ id: x.id, title: x.title, pic: await filmPic(c, x), seconds: x.sec, tags: x.tags.flatMap((t) => (t.ref === FILM_TAG ? [] : [t.name])), topics: x.topics, how: x.how, shut: shut(x) }))),
    next: from + PAGE < list.length ? String(from + PAGE) : null, total: list.length,
    counts: Object.fromEntries(FILM_SHELVES.map((k) => [k, all.filter((x) => on(x, k)).length])) as ReelFilms["counts"],
    live: f.list.filter((x) => !shut(x) && x.how !== "off").length, gone,
  };
}
/** POST /admin/reel-films：改成哪幾類。選好的，或這個篩選的每一支。 */
export async function moveFilms(c: Ctx): Promise<{ n: number; undo: UndoInfo }> {
  const b = await c.body<Partial<FilmMove>>();
  const to = b.to === "auto" || b.to === "off" ? b.to : Array.isArray(b.to) ? REEL_TOPIC_TABS.filter((k) => (b.to as string[]).includes(k)) : fail(400, "bad_to", "請選要放哪一類");
  const f = await loadFilms(c, true);
  const want = new Set(Array.isArray(b.ids) ? b.ids : []);
  const ids = (b.all ? found(f, wordsIn(b.all.q)).filter((x) => on(x, shelfIn(b.all!.shelf))) : f.list.filter((x) => want.has(x.id))).map((x) => x.id);
  if (!ids.length) return fail(400, "empty", "請先選影片");
  const key = JSON.stringify(ids);
  const was = await rows<{ file_id: string; topics: string }>(c.db, `SELECT file_id, topics FROM reel_films WHERE file_id IN ${LIST}`, key);
  const say = to === "auto" ? "照標籤自動分類" : to === "off" ? "不放進短影音" : to.length ? `放到${to.map((k) => REEL_TAB_NAMES[k]).join("、")}` : "只在推薦出現";
  const u = undoable(c, "reels.films", `${ids.length} 支已改成${say}`, { ids, was: was.map((x) => [x.file_id, x.topics]) });
  await write(c.db, [
    to === "auto"
      ? st(c.db, `DELETE FROM reel_films WHERE file_id IN ${LIST}`, key)
      : st(c.db, "INSERT INTO reel_films (file_id, topics, by_id, at) SELECT value, ?, ?, ? FROM json_each(?) WHERE true ON CONFLICT(file_id) DO UPDATE SET topics = excluded.topics, by_id = excluded.by_id, at = excluded.at", to === "off" ? "off" : to.join(), c.me.id, c.now, key),
    audit(c, "reels.films", "reel", "", `${ids.length} 支微信影片${say}`), bump(c.db, "reels"), u.stmt,
  ]);
  return { n: ids.length, undo: u.undo };
}
export async function undoFilms(c: Ctx, d: { ids: string[]; was: [string, string][] }): Promise<void> {
  await write(c.db, [
    st(c.db, `DELETE FROM reel_films WHERE file_id IN ${LIST}`, JSON.stringify(d.ids)),
    d.was.length > 0 && st(c.db, "INSERT INTO reel_films (file_id, topics, by_id, at) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), ?, ? FROM json_each(?)", c.me.id, c.now, JSON.stringify(d.was)),
    bump(c.db, "reels"),
  ]);
}
