/** 聽課模式（/listen）：一門課、一份清單、自己排的那幾筆，哪些現在可以聽、關掉螢幕能不能繼續。 */
import { type Heard, type HeardList, type ListenMore, MOST_HEARD, type TileKind } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows } from "../../kernel/db.ts";
import { notFound } from "../../kernel/http.ts";
import type { Catalog, Course, CourseGate, Lesson } from "../catalog/index.ts";
import { lessonTile } from "../find/tiles.ts";
import { type OpenRow, openStmt } from "../home/data.ts";
import { spotOf } from "../home/spot.ts";
import { soundFiles } from "../speech/youtube.ts";

type Sounds = ReadonlyMap<string, string>;
/** 關掉螢幕也會繼續的：聲音檔、我們主機的串流（裡面有一條只有聲音的）、存過聲音檔的 YouTube。 */
const darkOf = (l: Lesson, sounds: Sounds): boolean => l.media?.type === "audio" || l.media?.type === "mux" || (l.media?.type === "youtube" && sounds.has(l.media.ref));
type Look = { cat: Catalog; g: CourseGate; sounds: Sounds };
/** 沒有影音、現在打不開的回 null。 */
function heard({ g, sounds }: Look, l: Lesson, on: Course, pct = 0): Heard | null {
  if (!l.media || !g.lesson(l, true).open) return null;
  return { tile: { ...lessonTile(g, l, on), gate: null }, course: on.id, dark: darkOf(l, sounds), pct };
}
async function lookOf(c: Ctx): Promise<Look> {
  const [cat, g, sounds] = await Promise.all([c.catalog(), c.gate(), soundFiles(c)]);
  return { cat, g, sounds };
}
/** 整門課照順序；只有完整版影片的課就聽完整版。 */
const whole = (w: Look, x: Course): Heard[] => (x.items.some((l) => l.media) ? x.items : x.full).flatMap((l) => heard(w, l, x) ?? []);

/**
 * GET /listen?course=課程&from=教材（從這一筆開始）、?list=清單、?ids=教材,教材~在哪門課（手機裡排好的，拿新的名稱、看看還能不能聽）。
 */
export async function listenItems(c: Ctx): Promise<HeardList> {
  const items = await asked(c, await lookOf(c));
  return { items: items.slice(0, MOST_HEARD), sure: !c.unknown && !c.viewer?.unsure };
}
async function asked(c: Ctx, w: Look): Promise<Heard[]> {
  const [course, list] = [c.q("course"), c.q("list")];
  if (course) {
    const x = w.cat.courses.get(course) ?? notFound("這門課");
    const from = w.cat.lessons.get(c.q("from") ?? "");
    if (from && x.full.includes(from)) return [heard(w, from, x) ?? []].flat();
    const all = whole(w, x);
    return all.slice(Math.max(0, all.findIndex((h) => h.tile.id === from?.id)));
  }
  if (list) {
    const items = await rows<{ kind: TileKind; ref: string; on_course: string }>(c.db, "SELECT kind, ref, on_course FROM list_items WHERE list_id = ? ORDER BY pos, at DESC LIMIT 300", list);
    return once(items.flatMap((r) => (r.kind === "course" ? wholeOf(w, r.ref) : r.kind === "lesson" ? one(w, r.ref, r.on_course) : [])));
  }
  return (c.q("ids") ?? "").split(",").slice(0, MOST_HEARD).flatMap((s) => one(w, ...(s.split("~") as [string, string?])));
}
const wholeOf = (w: Look, id: string): Heard[] => {
  const x = w.cat.courses.get(id);
  return x ? whole(w, x) : [];
};
const one = (w: Look, id: string, on = ""): Heard[] => {
  const l = w.cat.lessons.get(id);
  return l ? [heard(w, l, w.cat.courses.get(on) ?? l.course) ?? []].flat() : [];
};
const once = (list: Heard[]): Heard[] => [...new Map(list.map((x) => [x.tile.id, x])).values()];

const SOME = 10;
/** GET /listen/more：聽到一半的、最新的（一門課最多兩筆），給他挑。 */
export async function listenMore(c: Ctx): Promise<ListenMore> {
  const me = c.viewer?.id;
  const { startPct } = await c.settings("learn");
  const [w, [open = []]] = await Promise.all([lookOf(c), me ? many<[OpenRow]>(c.watch, openStmt(c, me, startPct)) : [[]]]);
  const resume = open.flatMap((r) => {
    const at = spotOf(w.cat, w.g, r.play_id, r.course_id);
    return at ? (heard(w, at.l, at.on, r.pct) ?? []) : [];
  });
  const fresh: Heard[] = [];
  for (const x of w.cat.list) {
    if (fresh.length >= SOME) break;
    if (w.g.course(x).see && w.g.fits(x)) fresh.push(...whole(w, x).filter((h) => h.dark).slice(0, 2));
  }
  const mine = new Set(resume.map((x) => x.tile.id));
  return { resume: resume.slice(0, SOME), fresh: fresh.filter((x) => !mine.has(x.tile.id)).slice(0, SOME) };
}
