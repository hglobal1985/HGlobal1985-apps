/** 為什麼看不到：選一位會員（或沒登入的訪客）、一堂課（或一支影片），一關一關告訴你差在哪。判斷用的就是平常那一支 gate()。 */
import { viewerOf } from "../../../../../packages/member-kit/src/session.ts";
import { explainGate, hasRole, isHq, norm, type PersonRow, type Pic, REVIEWERS, type Viewer, type WhyItem, type WhyPage, type WhyPeople } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { coverOf, gateFor, lessonPic } from "../catalog/index.ts";
import type { Course, Lesson } from "../catalog/types.ts";
import { lessonAt, resolveAt } from "../share/index.ts";
import { findPeople, personRow } from "./people.ts";

/** 會長、審核員只能查自己中心的人；總部全部都可以。 */
const mayLook = (c: Ctx, center: string | null): boolean => isHq(c.viewer) || (!!center && hasRole(c.viewer, REVIEWERS, center));

export async function whyPeople(c: Ctx): Promise<WhyPeople> {
  const list = (await findPeople(c)).items;
  if (isHq(c.viewer)) return { items: list, note: "" };
  const cards = await c.roster.people({ ids: list.map((x) => x.id) });
  const own = new Set(cards.filter((x) => mayLook(c, x.center?.id ?? null)).map((x) => x.id));
  const items = list.filter((x) => own.has(x.id));
  return { items, note: items.length < list.length ? "只找得到你負責的中心的會員。" : "" };
}

const picOf = (x: Course): Pic | null => coverOf(x.art, x.series?.art ?? null);
const STATE = { published: "", draft: "・還沒上架", archived: "・已經下架" } as const;
function itemOf(x: Course, l: Lesson | null = null): WhyItem {
  if (!l) return { course: x.id, lesson: null, title: x.title, sub: `整堂課・${x.learn.length} 筆教材${STATE[x.status]}`, path: x.path, pic: picOf(x) };
  const no = x.nos.get(l.id) ?? l.no;
  return { course: x.id, lesson: l.id, title: l.title, sub: x.title, path: no ? `${x.path}?${no}` : x.path, pic: lessonPic(l) ?? picOf(x) };
}

/** 沒上架的課只有可以編它的人找得到。 */
const findable = (reach: Awaited<ReturnType<Ctx["reach"]>>, x: Course): boolean => x.status === "published" || reach.staffs(x);
/** 找課、找影片：打名字，或直接貼會員傳來的網址。 */
export async function whyItems(c: Ctx): Promise<{ items: WhyItem[] }> {
  const text = (c.q("q") ?? "").trim().slice(0, 600);
  if (!text) return { items: [] };
  const [cat, reach] = await Promise.all([c.catalog(), c.reach()]);
  const mine = (x: Course) => findable(reach, x);
  const url = /https?:\/\/[^\s]+/.exec(text)?.[0] ?? (text.startsWith("/") ? c.url.origin + text : "");
  if (url) {
    const u = URL.canParse(url) ? new URL(url) : null;
    const at = u && (await resolveAt(c, u.pathname, u.search));
    const x = at?.kind === "course" ? cat.courses.get(at.id) : undefined;
    if (!u || !x || !mine(x)) return { items: [] };
    const l = lessonAt(x, u.searchParams);
    return { items: l ? [itemOf(x, l), itemOf(x)] : [itemOf(x)] };
  }
  const q = norm(text);
  const list = [...cat.courses.values()].filter(mine);
  return {
    items: [
      ...list.filter((x) => norm(x.title).includes(q)).slice(0, 20).map((x) => itemOf(x)),
      ...list.flatMap((x) => x.learn.filter((l) => l.course === x && norm(l.title).includes(q)).map((l) => itemOf(x, l))).slice(0, 40),
    ],
  };
}

export async function whyPage(c: Ctx): Promise<WhyPage> {
  const [cat, topics, audience, reach] = await Promise.all([c.catalog(), c.settings("topics"), c.settings("audience"), c.reach()]);
  const x = cat.courses.get(c.q("course") ?? "");
  if (!x || !findable(reach, x)) return fail(404, "not_found", "找不到這一堂課，可能已經刪掉了");
  const l = c.q("lesson") ? (x.items.find((y) => y.id === c.q("lesson")) ?? x.full.find((y) => y.id === c.q("lesson")) ?? fail(404, "not_found", "找不到這一支影片，可能已經刪掉或搬走了")) : null;
  const id = c.q("who") ?? "";
  let v: Viewer | null = null;
  let who: PersonRow | null = null;
  if (id !== "guest") {
    const a = (await c.roster.viewer(id)) ?? fail(404, "not_found", "這一位還沒有註冊，或帳號已經停用");
    if (!mayLook(c, a.card.center?.id ?? null)) return fail(403, "not_yours", "只能查你負責的中心的會員");
    v = viewerOf("why", a);
    who = personRow(a.card);
  }
  const g = await gateFor(c, v);
  const names = {
    band: (key: string) => (key.startsWith("brand:") ? cat.brands.get(key.slice(6))?.name : cat.series.get(key.slice(7))?.title || cat.series.get(key.slice(7))?.name) ?? "",
    topic: (t: string) => topics.groups.find((y) => y.id === t)?.name ?? "",
  };
  const r = l ? g.lesson(l) : g.course(x);
  const own = l?.course ?? x; // 連結區塊帶進來的教材，看它自己那一門課
  const wait = [v?.waiting.includes("center") ? "中心" : "", v?.waiting.includes("rank") ? "獎銜" : ""].filter(Boolean).join("、");
  return {
    who,
    note: wait ? `他填的${wait}還在等審核，審核通過以前先照原本的算。` : "",
    item: itemOf(x, l),
    see: r.see,
    open: r.open,
    text: r.text,
    rows: explainGate(v, g.shape(own), l ? g.lessonShape(l) : null, g.facts(own), audience, names, l ? null : g.insideOf(own)),
    edit: reach.course(own).edit ? own.id : null,
  };
}
