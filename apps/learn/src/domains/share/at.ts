/**
 * 網址是什麼：分享出去的短網址（/013/5、/u40、/TW…、/icook/001）和要查資料才知道去哪裡的舊網址。
 * 課程、系列、品牌、中心、人物在這裡回答；雲端檔案、清單、食譜、相簿由那一區自己的 at 回答（kernel/at.ts）。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { pickOwner } from "../../kernel/at.ts";
import { unitById, unitsList } from "../../kernel/org.ts";
import { fullName } from "../../kernel/unit-names.ts";
import { type At, MEMBER_CODE, NOWHERE, type Unit, pickHref, plain } from "../../shared.ts";
import { brandPath, centerPath, courseAt, seriesPath, slugKey } from "../catalog/index.ts";
import type { Catalog, Course, Series } from "../catalog/types.ts";
import { allOf } from "../people/who.ts";

const decode = (x: string): string => {
  try {
    return decodeURIComponent(x);
  } catch {
    return x;
  }
};
export const partsOf = (path: string): string[] => path.split("/").filter(Boolean).map(decode);
/** 名字比對：空白、全形半形、大小寫不一樣也算同一個。 */
const loose = (s: string): string => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

export async function resolveAt(c: Ctx, path: string, search = ""): Promise<At> {
  const parts = partsOf(path);
  const a = parts[0];
  if (!a) return NOWHERE;
  const q = new URLSearchParams(search);
  const cat = await c.catalog();
  /** 這一頁自己的網址和現在打開的不一樣：請瀏覽器換過去。 */
  const at = (kind: At["kind"], id: string, own: string, first: string, title?: string): At => ({ kind, id, to: plain(own).toLowerCase() === plain(path).toLowerCase() ? null : own, first: [first], ...(title ? { title } : {}) });
  // 還沒上架、封存的課不把名稱說出去；打不打得開由課程頁自己判斷。
  // 要報名的課多帶一份「能不能報名、誰審核」：封面上的按鈕一次就畫對，不會先畫一種再跳成另一種。
  const course = (x: Course, own = x.path): At => {
    const page = `/courses/${x.id}`;
    return { ...at("course", x.id, own, page, x.status === "published" ? x.title : undefined), first: x.needsEnroll && x.status === "published" ? [page, `${page}/join`] : [page] };
  };
  const series = (x: Series): At => at("series", x.id, seriesPath(x), `/series/${x.id}`, x.title);
  const center = (u: Pick<Unit, "id" | "name">): At => at("center", u.id, centerPath(cat, u.id), `/centers/${u.id}`, u.name);
  /** 人物頁：上過台的人用人物編號，其他會員用會員編號；網址本身就是代碼，不用換。 */
  const person = (id: string, own = path): At => {
    const p = allOf(cat, id)[0];
    return at("person", p?.id ?? id, own, `/people/${p?.id ?? id}`, p?.name);
  };
  const ask = async (owners: string[]): Promise<At> => {
    for (const d of c.app.domains) {
      const hit = await d.at?.(c, parts, owners, q);
      if (hit) return hit;
    }
    return NOWHERE;
  };

  if (MEMBER_CODE.test(a)) {
    const who = await c.roster.byCode(a);
    // 換過國碼、換過編號：後面不管是什麼都帶到新的代碼。
    if (who.code) return { ...NOWHERE, kind: "person", to: `/${[who.code, ...parts.slice(1)].map(encodeURIComponent).join("/")}` };
    // 夫妻換過誰是 -1：以前分享的清單、檔案也可能是另一位的，兩位都找
    if (parts.length > 1) return ask(who.mate ? [...who.members, who.mate] : who.members);
    if (!who.members.length) return ask([]);
    return who.members.length > 1 ? pickOwner(c, who.members) : person(who.members[0]!);
  }

  const b = parts[1] ?? "";
  switch (a.toLowerCase()) {
    case "course": {
      const x = courseBy(cat, b);
      return x ? course(x) : NOWHERE;
    }
    // 舊的教材網址 /learn/課程/教材：課程頁＋那一筆的分享編號。
    case "learn": {
      const x = courseBy(cat, b);
      const no = x?.nos.get(parts[2] ?? "");
      return x ? course(x, x.path + (no ? `?${no}` : parts[2] ? `?lesson=${encodeURIComponent(parts[2])}` : "")) : NOWHERE;
    }
    case "comments": {
      const x = courseBy(cat, b);
      return x ? { ...course(x, `/course/${x.id}/comments`), title: "全部留言" } : NOWHERE;
    }
    case "series": {
      const x = cat.series.get(b) ?? [...cat.series.values()].find((s) => loose(s.name) === loose(b) || loose(s.title) === loose(b));
      // 以前有一個系列的名字就是中心（後來改成中心了）：帶到那個中心
      const u = x ? null : await unitBy(c, cat, b);
      return x ? series(x) : u ? center(u) : NOWHERE;
    }
    case "brand": {
      const x = cat.brands.get(b) ?? [...cat.brands.values()].find((r) => loose(r.name) === loose(b));
      return x ? at("brand", x.id, brandPath(x), `/brands/${x.id}`, x.name) : NOWHERE;
    }
    case "center":
    case "courses": {
      const x = await unitBy(c, cat, a.toLowerCase() === "center" ? b : (q.get("center") ?? ""));
      return x ? center(x) : NOWHERE;
    }
    // 舊的人物頁 /people?sub=會員、?name=名字、?code=代碼。
    case "person":
    case "people": {
      const code = q.get("code");
      const name = q.get("name");
      const id = b || q.get("sub") || (name && [...cat.names].find(([, p]) => loose(p.name) === loose(name))?.[1].id);
      if (code) return resolveAt(c, `/${encodeURIComponent(code)}`).then((x) => ({ ...x, to: x.to ?? (x.kind === "none" ? null : `/${code}`) }));
      return id ? person(id, `/person/${id}`) : NOWHERE;
    }
  }
  const hit = b ? courseAt(cat, a, b) : null;
  if (hit) return course(hit.course);
  const s = b ? undefined : cat.slugs.get(slugKey(a));
  if (s?.kind === "series" && cat.series.has(s.id)) return series(cat.series.get(s.id)!);
  if (s?.kind === "center") return center((await unitById(c, s.id)) ?? { id: s.id, name: "" });
  if (s?.kind === "person") return person(s.id);
  if (s?.kind === "cat") return { ...NOWHERE, to: pickHref("cat", s.id) };
  return ask([]);
}

const courseBy = (cat: Catalog, key: string): Course | undefined => cat.courses.get(key) ?? cat.list.find((x) => String(x.no) === key);
/** 舊的中心網址用名稱（「示範中心 288」）：比編號、比名稱，最後比名稱後面的數字（就是它的網址名稱）。 */
async function unitBy(c: Ctx, cat: Catalog, key: string): Promise<Unit | null> {
  if (!key) return null;
  const list = await unitsList(c);
  const name = loose(key);
  const no = /\d+$/.exec(name)?.[0];
  const slug = cat.slugs.get(slugKey(no ?? key));
  // 併掉的中心，舊編號要帶到併進去的那一個
  const byId = (id: string) => list.find((u) => u.id === id || u.was?.includes(id));
  return byId(key) ?? list.find((u) => loose(fullName(u)) === name || loose(u.name) === name) ?? list.find((u) => !!no && loose(u.name) === name.slice(0, -no.length)) ?? (slug?.kind === "center" ? byId(slug.id) : null) ?? null;
}
