/** 後台「全站統計」的排行：這段時間（或到現在一共）最多人打開的課、最多人看的影片、按讚和訂閱最多的、哪些功能最常用。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, st } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { unitsList } from "../../kernel/org.ts";
import { titleOf } from "../../../../../packages/shared/src/titles.ts";
import { addDays, centerTitle, DEVICES, TOPS, type TopItem, type TopKind, type TopPage, twDay } from "../../shared.ts";
import { brandPath, centerPath, coverOf, lessonPic, pubUrl, seriesPath } from "../catalog/index.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";
import { periodOf } from "./page.ts";

/** 看內容決定是哪一頁的那幾種（其他頁的名字在 titles.ts）。 */
const PAGE_NAMES: Record<string, string> = { reels: "短影音", course: "課程頁", series: "系列頁", brand: "品牌頁", center: "中心頁", person: "人物頁", locker: "雲端檔案", list: "別人分享的清單", recipe: "食譜", comments: "全部留言" };
const pageTitle = (page: string): string => PAGE_NAMES[page] ?? titleOf(`/${page}`) ?? page;

type Raw = { kind: string; id: string; n: number; times?: number };
type Show = Pick<TopItem, "title" | "sub" | "path" | "pic">;
const MOST = 30;

/** GET /admin/stats/top?kind=course&days=7&device=iphone&self=1&all=1（all＝到現在一共） */
export async function topPage(c: Ctx): Promise<TopPage> {
  const top = TOPS.find((t) => t.key === c.q("kind")) ?? fail(400, "bad_input", "沒有這種排行");
  const all = c.q("all") === "1";
  const list = await (all ? everOf(c, top.key) : spanOf(c, top.key));
  const names = await namesOf(c, list);
  const items = list.flatMap((x) => {
    const show = names(x);
    return show ? [{ id: `${x.kind}:${x.id}`, ...show, n: x.n, note: x.times ? `打開 ${x.times.toLocaleString("en-US")} 次` : "" }] : [];
  });
  return { items: items.slice(0, MOST), unit: top.key === "likes" ? "個" : top.key === "follows" ? "人" : top.people && !all ? "人" : "次" };
}
/** 這段時間。 */
async function spanOf(c: Ctx, kind: TopKind): Promise<Raw[]> {
  const from = addDays(twDay(c.ms), 1 - periodOf(c.q("days")));
  const self = Number(c.q("self") === "1");
  const start = new Date(Date.parse(`${from}T00:00:00Z`) - 8 * 3_600_000).toISOString();
  const device = DEVICES.find((d) => d === c.q("device")) ?? "";
  switch (kind) {
    case "likes":
      return rows<Raw>(c.db, "SELECT kind, target_id AS id, COUNT(*) AS n FROM likes WHERE at >= ? AND kind IN ('play', 'photo') GROUP BY 1, 2 ORDER BY n DESC LIMIT 60", start);
    case "follows":
      return rows<Raw>(c.db, "SELECT kind, target_id AS id, COUNT(*) AS n FROM follows WHERE at >= ? GROUP BY 1, 2 ORDER BY n DESC LIMIT 60", start);
    case "lesson": {
      // 課程頁播滿三秒的，加上短影音播滿三秒的。
      const [on, reels] = await many<[{ id: string; n: number }, { id: string; n: number }]>(
        c.events,
        st(c.events, "SELECT target_id AS id, SUM(n) AS n FROM views WHERE page = 'lesson' AND day >= ? AND self <= ? AND (?3 = '' OR device = ?3) GROUP BY 1 ORDER BY n DESC LIMIT 300", from, self, device),
        st(c.events, "SELECT reel AS id, SUM(views) AS n FROM reel_days WHERE day >= ? AND (who <> 'super' OR ?) AND ?3 = '' GROUP BY 1 HAVING n > 0 ORDER BY n DESC LIMIT 300", from, self, device),
      );
      const by = new Map<string, number>();
      for (const x of [...on, ...reels]) by.set(x.id, (by.get(x.id) ?? 0) + x.n);
      return [...by].map(([id, n]) => ({ kind, id, n })).sort((a, b) => b.n - a.n).slice(0, 60);
    }
    case "page":
      return rows<Raw>(c.events, "SELECT 'page' AS kind, page AS id, COUNT(DISTINCT who) AS n, SUM(n) AS times FROM views WHERE day >= ?1 AND +page NOT IN ('open', 'lesson') AND self <= ?2 AND (?3 = '' OR device = ?3) GROUP BY 2 ORDER BY 3 DESC, times DESC LIMIT 60", from, self, device);
    default:
      return rows<Raw>(c.events, "SELECT ?1 AS kind, target_id AS id, COUNT(DISTINCT who) AS n, SUM(n) AS times FROM views WHERE page = ?1 AND day >= ?2 AND self <= ?3 AND (?4 = '' OR device = ?4) GROUP BY 2 ORDER BY 3 DESC, times DESC LIMIT 60", kind, from, self, device);
  }
}
/** 到現在一共：次數加總表 counts、訂閱表。 */
async function everOf(c: Ctx, kind: TopKind): Promise<Raw[]> {
  if (kind === "page") return [];
  if (kind === "follows") return rows<Raw>(c.db, "SELECT kind, target_id AS id, COUNT(*) AS n FROM follows WHERE kind IN ('center', 'series', 'course', 'brand', 'channel') GROUP BY 1, 2 ORDER BY n DESC LIMIT 60");
  if (kind === "likes") return rows<Raw>(c.db, "SELECT kind, target_id AS id, likes + guest_likes AS n FROM counts WHERE kind IN ('play', 'photo') AND likes + guest_likes > 0 ORDER BY n DESC LIMIT 60");
  const at = kind === "lesson" ? "play" : kind;
  return rows<Raw>(c.db, "SELECT kind, target_id AS id, views AS n FROM counts WHERE kind = ? AND views > 0 ORDER BY views DESC LIMIT 60", at);
}

/** 編號 → 名字、連結、圖。已經刪掉的回 null，不列出來。 */
async function namesOf(c: Ctx, list: readonly Raw[]): Promise<(x: Raw) => Show | null> {
  const has = (k: string) => list.some((x) => x.kind === k);
  const cat = await c.catalog();
  const people = list.filter((x) => x.kind === "channel" || (x.kind === "person" && !cat.people.has(x.id))).map((x) => x.id);
  const [units, cards] = await Promise.all([has("center") ? unitsList(c) : [], people.length ? c.roster.cards(people).catch(() => null) : null]);
  return (x) => {
    switch (x.kind) {
      case "course": {
        const it = cat.courses.get(x.id);
        return it ? { title: it.title, sub: it.series?.title || it.series?.name || "", path: it.path, pic: coverOf(it.art, it.series?.art ?? null)?.src ?? null } : null;
      }
      case "play":
      case "lesson":
        return lessonShow(cat, x.kind === "play" ? cat.plays.get(x.id)?.[0] : cat.lessons.get(x.id));
      case "series": {
        const it = cat.series.get(x.id);
        return it ? { title: it.title || it.name, sub: "", path: seriesPath(it), pic: coverOf(it.art)?.src ?? null } : null;
      }
      case "brand": {
        const it = cat.brands.get(x.id);
        return it ? { title: it.name, sub: "", path: brandPath(it), pic: null } : null;
      }
      case "center": {
        const it = units.find((u) => u.id === x.id);
        return it ? { title: centerTitle(it.name), sub: "", path: centerPath(cat, it.id), pic: null } : null;
      }
      case "person":
      case "channel": {
        const p = cat.people.get(x.id);
        const card = cards?.get(x.id);
        const face = p?.photos[0];
        if (!p && !card) return null;
        return { title: p?.name ?? card!.name, sub: x.kind === "channel" ? "夥伴頻道" : [card?.rankName, card?.center?.name].filter(Boolean).join("・"), path: card?.code ? `${x.kind === "channel" ? "/channel" : ""}/${card.code}` : `/person/${x.id}`, pic: face ? pubUrl(face.key, face.ver) : (card?.avatar ?? null) };
      }
      case "page":
        return { title: pageTitle(x.id), sub: "", path: null, pic: null };
      case "photo":
        return { title: "相簿的照片", sub: "", path: "/album", pic: null };
      default:
        return null;
    }
  };
}
const lessonShow = (cat: Catalog, l: Lesson | undefined): Show | null => (l ? { title: l.title, sub: l.course.title, path: `${l.course.path}?${l.no ?? `lesson=${l.id}`}`, pic: (lessonPic(l) ?? coverOf(l.course.art, l.course.series?.art ?? null))?.src ?? null } : null);
