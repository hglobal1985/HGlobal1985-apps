/** 誰可以改什麼、系列固定住什麼、合好之後還要順便整理的。畫面上看到的權限（StudioCan）和存檔時的檢查都從這裡來。 */
import { autoParts, hostUnder, outerOf, type CourseFields, type Edits, HQ_GUIDANCE, OWNER_FIELDS, type Problem, type RankStep, SPEAKER_FIELDS, type StudioCan, type DownloadWho, type StudioDoc, type Unit, type Viewer, UNSORTED, checkDoc, courseSpecials, isSuper, tidyArt, readPath } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { fail } from "../../kernel/http.ts";
import { ranksOf, unitsList } from "../../kernel/org.ts";
import type { Reach } from "../catalog/access.ts";
import type { Catalog, Series } from "../catalog/types.ts";

/** 沒有選系列的卡放這裡：中心辦的自動算「教育中心」，其他的等杜杜龍歸類（packages/shared/src/where.ts）。 */
export { UNSORTED };
/** 總部當指導單位：報名由總部審核，只有總部能設。 */
export { HQ_GUIDANCE };
export type Desk = { cat: Catalog; reach: Reach; units: Unit[]; ranks: RankStep[]; me: Viewer };
export async function deskOf(c: Ctx): Promise<Desk> {
  if (!c.fresh) c.fresh = true; // 小編、幫手、上台的人沒有職務，平常會先看到一分鐘內的舊目錄；編輯一定要最新的
  const [cat, reach, units, ranks] = await Promise.all([c.catalog(), c.reach(), unitsList(c), ranksOf(c)]);
  return { cat, reach, units, ranks, me: c.me };
}
export const unsortedOf = (cat: Catalog): Series | null => [...cat.series.values()].find((s) => s.name === UNSORTED) ?? null;

/** id 空白＝新增一張卡。 */
export function canOf(d: Desk, id: string | null): StudioCan {
  const owner = isSuper(d.me);
  const c = id ? d.cat.courses.get(id) : null;
  if (!c) return { all: d.reach.all, owner, manage: false, course: d.reach.create, materials: d.reach.create, remove: false, restore: d.reach.create, mine: [] };
  const can = d.reach.course(c);
  const mine = (d.cat.speakers.get(d.me.id) ?? []).flatMap((p) => p.lessons.filter((l) => l.course === c).map((l) => l.id));
  return { all: d.reach.all, owner, manage: d.reach.manages(c), course: can.edit, materials: d.reach.materials(c), remove: can.remove, restore: can.restore, mine };
}
export const canOpen = (x: StudioCan): boolean => x.course || x.materials || x.mine.length > 0;

/** 系列固定的是「整個系統」（安麗公司）：底下每張卡自己選是哪一個中心，不會被蓋掉（杜杜龍 2027-01-01）。 */
export const wholeSystem = (host: { name: string } | null | undefined): string => (host && outerOf(host.name) === host.name ? host.name : "");
/** 系列固定的主辦、指導單位：打勾「繼承」的卡不能改、一定要是什麼（其他往下帶的設定在 inherit.ts，讀的時候才換）。 */
export function locksOf(cat: Catalog, series: string): { why: Record<string, string>; must: Partial<CourseFields> } {
  const s = cat.series.get(series);
  const why: Record<string, string> = {};
  const must: Partial<CourseFields> = {};
  if (s?.host && !wholeSystem(s.host)) {
    must.hosts = [{ unit: s.host.unit, name: s.host.name }];
    why.hosts = `系列「${s.name}」固定由${s.host.name}主辦，要改請到系列設定`;
  }
  if (s?.guidanceUnit) {
    must.guidance = s.guidanceUnit;
    why.guidance = `系列「${s.name}」固定的指導單位，要改請到系列設定`;
  }
  return { why, must };
}

/** 這張卡和別張不一樣的地方。 */
export function specialsOf(d: Desk, doc: StudioDoc): string[] {
  const s = d.cat.series.get(doc.course.series);
  return courseSpecials(doc.course, {
    series: s && doc.course.inherit ? { name: s.name, host: s.host?.name, guidance: s.guidanceUnit } : null,
    amway: Object.values(doc.lessons).filter((l) => l.files.some((f) => f.type === "amway_learn")).length,
  });
}

/** 自己中心的人（會長、主編、音控、小編）新增的卡一定是自己中心主辦。 */
const myUnit = (d: Desk): Unit | null => d.units.find((u) => u.id === (d.reach.unit ?? d.reach.editor?.unit)) ?? null;

/** 合好之後順便整理：互相牽動的欄位、系列固定的欄位、主辦單位的正式名稱。 */
export function settle(d: Desk, cur: StudioDoc | null, next: StudioDoc): StudioDoc {
  const c: CourseFields = { ...next.course };
  if (c.ends === c.starts) c.ends = null; // 只有一天的不用寫結束日
  if (!c.price) c.early = null;
  if (!c.series && c.head !== "brands") c.series = unsortedOf(d.cat)?.id ?? "";
  // 專區跟著系列走：換系列就跟新系列其他的卡放在同一區；不選系列的各自留在原本那一區。
  if (c.series && c.series !== cur?.course.series && d.cat.series.get(c.series)?.name !== UNSORTED) c.head = d.cat.series.get(c.series)?.courses.find((x) => x.status !== "archived")?.head ?? c.head;
  const unit = d.reach.all ? null : myUnit(d);
  if (!cur && unit) c.hosts = [{ unit: unit.id, name: unit.name }];
  if (c.inherit) {
    Object.assign(c, locksOf(d.cat, c.series).must);
    // 系列固定整個安麗公司：卡上沒有選底下的中心（剛搬進這個系列、新增的）就先寫整個系統；他自己改成別的單位由 badRefs 說明
    const host = d.cat.series.get(c.series)?.host;
    const whole = wholeSystem(host);
    const moved = !cur || cur.course.series !== c.series || !cur.course.inherit || !c.hosts.length;
    if (whole && moved && !(c.hosts.length && c.hosts.every((h) => hostUnder(h, whole)))) c.hosts = [{ unit: host!.unit, name: host!.name }];
  }
  c.hosts = c.hosts.map((h) => ({ unit: h.unit, name: d.units.find((u) => u.id === h.unit)?.name ?? h.name }));
  return autoParts({ ...next, course: tidyArt(c) });
}

const no = (text: string): never => fail(403, "forbidden", text);
/** 這些修改，這個人可不可以做；不行就直接說明。 */
export function mayEdit(d: Desk, can: StudioCan, cur: StudioDoc | null, next: StudioDoc, edits: Edits): void {
  const c = next.course;
  for (const [path, [was, now]] of Object.entries(edits)) {
    const p = readPath(path)!;
    if (p.on !== "course") {
      if (can.materials || (p.on === "lesson" && can.mine.includes(p.id) && SPEAKER_FIELDS.has(p.field))) {
        if (p.on === "lesson" && !can.owner && next.lessons[p.id]?.media?.startsWith("mux:") && cur?.lessons[p.id]?.media !== next.lessons[p.id]!.media) no("Mux 影片只有超級管理員可以設定，請改用 YouTube、乾淨世界或聲音檔");
        continue;
      }
      no("你可以看這張卡，但不能改它的教材");
    }
    if (p.field === "status" && cur) {
      if (now === "archived" ? can.remove : was === "archived" ? can.restore : can.course) continue;
      no(now === "archived" ? "你沒有把這張卡下架封存的權限" : was === "archived" ? "還原封存的卡，只有總部、會長和音控可以做" : "你沒有改這張卡的權限");
    }
    if (!can.course) no("你可以改這一堂的教材，但不能改課程資料");
    if (OWNER_FIELDS.has(p.field) && !can.owner && (cur || (p.field !== "series" && p.field !== "head") || (now && now !== unsortedOf(d.cat)?.id && now !== "courses"))) no(p.field === "blockPhotos" ? "「區塊可以放照片」只有超級管理員可以打開" : p.field === "inherit" ? "「繼承系列卡的設定」只有超級管理員可以改" : "系列、專區和網址只有超級管理員可以設定");
    if (p.field === "blockPhotos" && now && c.head !== "brands") no("「區塊可以放照片」只有品牌館的品牌卡可以打開");
    if (p.field === "guidance" && now === HQ_GUIDANCE && !can.all) no("指導單位「寰宇總部」只有總部可以設定");
    if (p.field === "hosts" && !can.all && !c.hosts.every((h) => h.unit === myUnit(d)?.id)) no("主辦單位只能是你自己的中心");
  }
}
/** 指到別的資料的欄位要真的有那一筆。舊資料裡原本就有的（例如已經停用的中心）不擋。 */
export function badRefs(d: Desk, cur: StudioDoc | null, next: StudioDoc): Problem[] {
  const out: Problem[] = [];
  const was = cur?.course;
  const c = next.course;
  const bad = (path: string, x: unknown, text: string) => void (x && out.push({ path, text }));
  bad("c.series", c.series && c.series !== was?.series && !d.cat.series.has(c.series), "找不到這個系列，可能剛被刪掉，請重新選");
  bad("c.brands", c.brands.some((x) => !was?.brands.includes(x) && !d.cat.brands.has(x)), "找不到這個品牌，可能剛被刪掉，請重新選");
  bad("c.minRank", c.minRank !== "none" && c.minRank !== was?.minRank && !d.ranks.some((r) => r.code === c.minRank), "這個獎銜不在會員中心的選單裡");
  const noRank = (who: DownloadWho | undefined, old: DownloadWho | undefined) => !!who?.startsWith("rank:") && who !== old && !d.ranks.some((r) => r.code === who.slice(5));
  for (const k of ["look", "download"] as const) bad(`c.${k}`, noRank(c[k], was?.[k]), "這個獎銜不在會員中心的選單裡");
  for (const l of Object.values(next.lessons)) {
    const old = new Map(cur?.lessons[l.id]?.files.map((f) => [f.id, f]));
    bad(`l:${l.id}.files`, l.files.some((f) => noRank(f.look, old.get(f.id)?.look) || noRank(f.save, old.get(f.id)?.save)), "檔案選的獎銜不在會員中心的選單裡");
  }
  bad("c.hosts", c.hosts.some((h) => !was?.hosts.some((x) => x.unit === h.unit && x.name === h.name) && !d.units.some((u) => u.id === h.unit && u.active)), "主辦單位只能選會員中心有的中心");
  const whole = c.inherit ? wholeSystem(d.cat.series.get(c.series)?.host) : "";
  bad("c.hosts", whole && !c.hosts.every((h) => hostUnder(h, whole)), `這個系列固定由「${whole}」主辦，請選它底下的中心`);
  for (const b of Object.values(next.blocks)) {
    const old = cur?.blocks[b.id];
    bad(`b:${b.id}.brands`, b.brands.some((x) => !old?.brands.includes(x) && !d.cat.brands.has(x)), "找不到這個品牌，可能剛被刪掉，請重新選");
    if (!b.link || b.link === old?.link) continue;
    const from = d.cat.blocks.get(b.link);
    bad(`b:${b.id}.link`, !from || from.link || next.blocks[b.link], from?.link ? "那個區塊本身也是連過去的，請改連原本的區塊" : "找不到要連的區塊，請重新選");
  }
  return out;
}
/** 發布前的檢查；原本就有的老問題不擋（不是他這次弄的）。 */
export function newProblems(d: Desk, cur: StudioDoc | null, next: StudioDoc): Problem[] {
  const old = new Set((cur ? checkDoc(cur) : []).map((p) => `${p.path}|${p.text}`));
  return [...checkDoc(next).filter((p) => !old.has(`${p.path}|${p.text}`)), ...badRefs(d, cur, next)];
}
