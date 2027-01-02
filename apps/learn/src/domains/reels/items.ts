/** 把挑好的影片變成短影音舞台要的樣子；讚、留言、觀看、訂閱、誰說讚一趟查完。 */
import { type Reel, isSuper, twDay } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, st } from "../../kernel/db.ts";
import { type CourseGate, brandPath, coverOf, lessonPic, pubUrl, seriesOf, seriesPath, whoOf } from "../catalog/index.ts";
import type { Brand, Catalog, Course, Lesson } from "../catalog/types.ts";
import { clipUrl } from "../media/clip.ts";
import { allTags } from "../depot/tags.ts";
import { muxPlay } from "../media/mux.ts";
import { lessonHasCues } from "../speech/cues.ts";
import { nasUrl } from "../media/nas.ts";
import type { Clip } from "./clips.ts";
import { FILM_TAG, type FilmNow, filmPic } from "./films.ts";
import { atOf } from "./pass.ts";
import { dayOf } from "./pool.ts";

/** 要播的一支：哪一筆教材的哪一段，或一支開場短片。id＝這一則在清單裡的編號。 */
export type Show = { id: string; l: Lesson; start: number; end: number; /** 來不及的時候改播的那一段（只有 YouTube 用）。 */ quick?: { start: number; end: number } | null } | { id: string; clip: Clip } | { id: string; film: FilmNow; file: string };
type Target = Reel["target"];
type Owner = Pick<Reel["owner"], "kind" | "id" | "name" | "image"> & { href: string };

/** 自己主機的圖一定要寫寬度，才會拿到壓好的小檔（和 packages/kit/src/ui/media-url.ts 同一組寬度）。 */
const sized = (src: string | null | undefined, w: 160 | 960): string | null => (src?.startsWith("/api/v2/media/pub?") ? `${src}&w=${w}&r=3` : (src ?? null));
/** 影片的封面：這一堂自己的畫面，沒有就用課程的。 */
export const posterOf = (l: Lesson): string | null => sized((lessonPic(l) ?? coverOf(l.course.art, l.course.series?.art ?? null))?.src, 960);
export const clipPoster = (x: Clip): string | null => (x.cover ? pubUrl(x.cover) : null);
const firstPic = (c: Course): string | undefined => c.lessons.map(lessonPic).find((p) => p)?.src;
const logoOf = (b: Brand | undefined): string | undefined => (b?.logo ? pubUrl(b.logo, b.ver) : undefined);

/** 左下角的頭像與訂閱：有系列就是系列，沒有就是這門課。圖：課程封面 > 系列封面 > 海報 > 品牌標誌 > 第一支影片的畫面。 */
function ownerOf(c: Course): Owner {
  const image = sized(coverOf(c.art, c.series?.art ?? null)?.src ?? logoOf(c.brands[0]) ?? firstPic(c), 160);
  const s = seriesOf(c);
  return s ? { kind: "series", id: s.id, name: s.title || s.name, image, href: seriesPath(s) } : { kind: "course", id: c.id, name: c.title, image, href: c.path };
}
/** 微信影片的頭像：「微信」這個標籤，可以訂閱，按了打開標籤頁。 */
async function filmOwner(c: Ctx): Promise<Owner | null> {
  const t = (await allTags(c)).list.find((x) => x.kind === "cat" && x.ref === FILM_TAG);
  return t ? { kind: "tag", id: String(t.no), name: t.name, image: sized(t.pic?.src, 160), href: t.path } : null;
}
function clipOwner(cat: Catalog, x: Clip): Owner | null {
  if (x.kind === "brand") {
    const b = cat.brands.get(x.target);
    return b ? { kind: "brand", id: b.id, name: b.name, image: sized(logoOf(b), 160), href: brandPath(b) } : null;
  }
  const s = cat.series.get(x.target);
  return s ? { kind: "series", id: s.id, name: s.title || s.name, image: sized(coverOf(s.art)?.src ?? s.courses.map((c) => coverOf(c.art)?.src).find((p) => p), 160), href: seriesPath(s) } : null;
}

type Numbers = Pick<Reel, "likes" | "liked" | "comments" | "views" | "likers">;
const DAYS = 7 * 86_400;
export async function reelsOf(c: Ctx, g: CourseGate, shows: readonly Show[]): Promise<Reel[]> {
  if (!shows.length) return [];
  const cat = await c.catalog();
  const wx = shows.some((x) => "film" in x) ? await filmOwner(c) : null;
  const own = shows.map((x) => ("l" in x ? ownerOf(x.l.course) : "film" in x ? wx : clipOwner(cat, x.clip)));
  const targets = shows.map((x): Target => ("l" in x ? { kind: "play", id: x.l.play } : "film" in x ? { kind: "file", id: x.file } : { kind: "clip", id: x.clip.id }));
  const [n, subs] = await numbers(c, targets, own.flatMap((o) => (o ? [o] : [])));
  const list = await Promise.all(
    shows.map(async (x, i): Promise<Reel | null> => {
      const o = own[i];
      if (!o) return null;
      const f = subs.get(`${o.kind}:${o.id}`);
      const owner = { kind: o.kind, id: o.id, name: o.name, image: o.image, subs: f?.n ?? 0, subscribed: !!f?.mine };
      const common = { id: x.id, target: targets[i]!, owner, ...n[i]! };
      if ("film" in x) {
        const part = await filmPart(c, x.film, x.file);
        return part && { ...common, ...part, ...(c.viewer && isSuper(c.viewer) ? { nas: true as const } : {}) };
      }
      if (!("l" in x)) return { ...common, ...clipPart(x.clip, o.href) };
      const source = await sourceOf(c, x.l, x.start, x.end);
      const quick = x.quick && x.start > 40 ? { quick: { ...x.quick, ...(await saidAt(c, x.l, x.quick)) } } : {};
      return source && { ...common, ...(await lessonPart(c, g, x.l, x.start, x.end)), ...quick, source };
    }),
  );
  return list.filter((r): r is Reel => !!r);
}
type Part = Omit<Reel, "id" | "target" | "owner" | "source" | keyof Numbers>;
function clipPart(x: Clip, href: string): Part & Pick<Reel, "source"> {
  const end = Math.max(1, Math.round(x.seconds));
  return {
    kind: "clip", lessonId: null, courseId: null, title: x.title, courseTitle: "", who: "", desc: "", date: "", href, source: { type: "mp4", url: clipUrl(x.file) },
    start: 0, end, at: "0", ratio: x.w && x.h ? Math.round((x.w / x.h) * 1000) / 1000 : null, poster: clipPoster(x), captions: null,
  };
}
/** 微信影片本來就短：整支播，不截。 */
async function filmPart(c: Ctx, x: FilmNow, id: string): Promise<(Part & Pick<Reel, "source">) | null> {
  const [url, poster] = await Promise.all([nasUrl(c.env, x.key, c.ms, { sec: DAYS }), filmPic(c, x)]);
  return url ? {
    kind: "clip", lessonId: null, courseId: null, title: x.title, courseTitle: "", who: x.author, desc: x.caption.slice(0, 300), date: twDay(Date.parse(x.at)), href: `/f/${id}`, source: { type: "mp4", url },
    start: 0, end: Math.max(1, Math.round(x.sec)), at: "0", ratio: x.ratio && Math.round(x.ratio * 1000) / 1000, poster, captions: null,
  } : null;
}
async function lessonPart(c: Ctx, g: CourseGate, l: Lesson, start: number, end: number): Promise<Part> {
  const no = l.course.nos.get(l.id);
  return {
    kind: "lesson", lessonId: l.id, courseId: l.course.id, title: l.title, courseTitle: l.course.title,
    who: l.people.map((p) => [p.person.name, whoOf(g, p).rank].filter(Boolean).join(" ")).join("、"),
    desc: l.course.about.slice(0, 300), date: dayOf(l), href: `${l.course.path}?${no ?? `lesson=${encodeURIComponent(l.id)}`}`,
    start, end, ...(await saidAt(c, l, { start, end })), ratio: l.media?.ratio ?? null, poster: posterOf(l),
  };
}
/** 這一段的分享密碼，和有逐字稿才有的字幕網址（密碼對才拿得到那一段，不能拿來看整份）。 */
async function saidAt(c: Ctx, l: Lesson, r: { start: number; end: number }): Promise<{ at: string; captions: string | null }> {
  const at = await atOf(c.env, l.id, r.start);
  return { at, captions: (await lessonHasCues(c, l, r)) ? `/api/v3/reels/captions/${encodeURIComponent(l.id)}?at=${at}` : null };
}
/** 從哪裡播。串流的網址只開放這一段、可以用七天（離線程式會先存起來等下次打開）。 */
async function sourceOf(c: Ctx, l: Lesson, from: number, to: number): Promise<Reel["source"] | null> {
  const m = l.media!;
  if (m.type === "youtube") return { type: "yt", id: m.ref };
  if (m.type === "gj") return m.hls ? { type: "hls", url: m.hls, whole: true } : null;
  const url = await muxPlay(c.env, m.ref, { from, to, max: "720p", seconds: DAYS });
  return url ? { type: "hls", url } : null;
}

/** 這幾支的數字和「誰說讚」（自己排第一，其他照時間，最多三位）、這幾個對象有幾人訂閱、我有沒有。 */
async function numbers(c: Ctx, targets: readonly Target[], owners: readonly Owner[]): Promise<[Numbers[], Map<string, { n: number; mine: number }>]> {
  const me = c.viewer?.id ?? "";
  const pairs = (list: readonly { kind: string; id: string }[]) => JSON.stringify([...new Map(list.map((x) => [`${x.kind}:${x.id}`, [x.kind, x.id]])).values()]);
  const at = "json_each(?1) j";
  const on = (t: string) => `${t}.kind = json_extract(j.value, '$[0]') AND ${t}.target_id = json_extract(j.value, '$[1]')`;
  const all = pairs(targets);
  const [sums, likers, subs] = await many<[{ k: string; likes: number; comments: number; views: number }, { k: string; m: string }, { k: string; n: number; mine: number }]>(
    c.db,
    st(c.db, `SELECT n.kind || ':' || n.target_id AS k, n.likes + n.guest_likes AS likes, n.comments, n.views FROM ${at} CROSS JOIN counts n ON ${on("n")}`, all),
    st(c.db, `SELECT k, m FROM (SELECT l.kind || ':' || l.target_id AS k, l.member_id AS m, ROW_NUMBER() OVER (PARTITION BY l.kind, l.target_id ORDER BY l.member_id = ?2 DESC, l.at DESC) AS r FROM ${at} CROSS JOIN likes l ON ${on("l")}) WHERE r <= 3 ORDER BY k, r`, all, me),
    st(c.db, `SELECT f.kind || ':' || f.target_id AS k, COUNT(*) AS n, MAX(f.member_id = ?2) AS mine FROM ${at} CROSS JOIN follows f ON ${on("f")} GROUP BY f.kind, f.target_id`, pairs(owners), me),
  );
  const sum = new Map(sums.map((r) => [r.k, r]));
  const by = new Map<string, string[]>();
  for (const r of likers) by.set(r.k, [...(by.get(r.k) ?? []), r.m]);
  const cards = await namesOf(c, [...new Set(likers.map((r) => r.m))]);
  return [
    targets.map((t) => {
      const k = `${t.kind}:${t.id}`;
      const s = sum.get(k);
      const ids = by.get(k) ?? [];
      return {
        likes: Math.max(0, s?.likes ?? 0), comments: s?.comments ?? 0, views: s?.views ?? 0, liked: !!me && ids[0] === me,
        likers: ids.flatMap((id) => {
          const x = cards.get(id);
          return x ? [{ name: x.name, avatar: sized(x.avatar, 160), ...(id === me ? { me: true } : {}) }] : [];
        }),
      };
    }),
    new Map(subs.map((r) => [r.k, r])),
  ];
}
/** 按讚的人的名字和頭像：多半已經在記憶體；要問名冊的最多等 150 毫秒，等不到就先不寫，不可以拖慢影片。 */
async function namesOf(c: Ctx, ids: string[]): Promise<Map<string, { name: string; avatar: string | null }>> {
  if (!ids.length) return new Map();
  const late = new Promise<null>((ok) => setTimeout(() => ok(null), 150));
  const cards = c.roster.cards(ids).catch(() => null);
  return (await Promise.race([cards, late])) ?? new Map();
}
