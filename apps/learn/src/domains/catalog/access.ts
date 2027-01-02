/** 誰可以編、誰看得到。規則本身在 packages/shared/src/gate.ts；這裡只負責把目錄和這個人的資料湊給它。 */
import { type Audience, type DownloadGate, type DownloadRule, downloadRule, type DownloadWho, GATE_TEXT, gateDownload, gateLook, gateOwn, lookRule, type GateCourse, type GateFacts, type GateLesson, type GateResult, type MemberKind, type WatchKind, type RankStep, type TopicDoc, type Viewer, fits, flagOn, gate, hasRole, isHq, watchKindOf, kindsOf, openText, reelAllows, topicsOf, twDay } from "../../shared.ts";
import { viewerOf } from "../../../../../packages/member-kit/src/session.ts";
import type { Base } from "../../kernel/base.ts";
import { many, rows, st } from "../../kernel/db.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { ranksOf } from "../../kernel/org.ts";
import type { Attach, Block, Catalog, Course, Lesson } from "./types.ts";

/** 只想知道「不算下載資格，能不能預覽」時用的。 */
const SHUT_SAVE: DownloadGate = { open: false, why: "none", title: "", note: "" };

// ───────────── 可以編哪些課 ─────────────
export type Can = { edit: boolean; remove: boolean; restore: boolean };
const NONE: Can = { edit: false, remove: false, restore: false };
/** 這個人在編輯上的範圍（packages 的規則：總部全部；中心的會長、主編、音控管自己中心主辦的；小編看設定；幫手只有那一堂）。 */
export class Reach {
  readonly all: boolean;
  /** 以會長、主編、音控身分管的中心。 */
  readonly unit: string | null;
  readonly editor: { unit: string; create: boolean; editOthers: boolean; deleteOthers: boolean } | null;
  readonly helps: ReadonlyMap<string, { review: boolean; edit: boolean }>;
  private readonly me: string;
  constructor(v: Viewer | null, cat: Catalog, today: string) {
    this.me = v?.id ?? "";
    this.all = isHq(v);
    const center = v?.center?.id ?? null;
    this.unit = center && !this.all && hasRole(v, ["president", "sound"], center) ? center : null;
    // 小編只在「還屬於當初被指派的那個中心」時有效，換中心自動失效。
    this.editor = center && !this.all && !this.unit ? (cat.editors.find((e) => e.member === this.me && e.unit === center) ?? null) : null;
    this.helps = new Map(cat.helpers.filter((h) => h.member === this.me && this.me && !isOver(cat.courses.get(h.course), today)).map((h) => [h.course, h]));
  }
  /** 有沒有任何編輯的權限（要不要出現編輯入口）。 */
  get any(): boolean {
    return this.all || !!this.unit || !!this.editor || [...this.helps.values()].some((h) => h.edit);
  }
  get create(): boolean {
    return this.all || !!this.unit || !!this.editor?.create;
  }
  /** 這一堂歸不歸他管：看報名和訂閱名單、指定幫手。總部、主辦中心的會長／主編／音控；小編沒有（杜杜龍 2026-12-28）。 */
  manages(c: Course): boolean {
    return this.all || (!!this.unit && c.hosts.some((h) => h.unit === this.unit));
  }
  course(c: Course): Can {
    if (this.all) return { edit: true, remove: true, restore: true };
    const mine = c.hosts.some((h) => h.unit && (h.unit === this.unit || h.unit === this.editor?.unit));
    if (mine && this.unit) return { edit: true, remove: true, restore: true };
    if (mine && this.editor) {
      const own = !!c.by && c.by === this.me;
      return { edit: own || this.editor.editOthers, remove: own || this.editor.deleteOthers, restore: false };
    }
    return NONE;
  }
  /** 可以改這一堂的教材（幫手只有這個，不能改課程設定、不能刪課）。 */
  materials(c: Course): boolean {
    return this.course(c).edit || !!this.helps.get(c.id)?.edit;
  }
  /** 這一堂的管理者：看課不受獎銜、範圍限制。 */
  staffs(c: Course): boolean {
    return this.course(c).edit || this.helps.has(c.id);
  }
}
/** 有結束日的課過了最後一天，幫手自動收回；沒有日期的清單由給的人自己收回。 */
export const isOver = (c: Course | undefined, today: string): boolean => !c || (!!(c.ends ?? c.starts) && (c.ends ?? c.starts)! < today);
export const reachOf = (cat: Catalog, v: Viewer | null, now: string): Reach => new Reach(v, cat, twDay(Date.parse(now)));

// ───────────── 看不看得到 ─────────────
/** 內容分類用的標籤：品牌、分類、系列；教材還有自己的關鍵字。 */
export function courseTags(c: Course): string[] {
  return [...c.brands.map((b) => `brand:${b.id}`), ...c.cats.map((x) => `cat:${x}`), ...(c.series ? [`series:${c.series.id}`] : [])];
}
export function lessonTags(l: Lesson): string[] {
  const b = l.block;
  return [...new Set([...courseTags(l.course), ...(b ? [...b.brands.map((x) => `brand:${x.id}`), ...b.cats.map((x) => `cat:${x}`)] : []), ...l.words.map((w) => `kw:${w}`)])];
}
type Shapes = { course: Map<string, GateCourse>; lesson: Map<string, GateLesson>; inside: Map<string, Set<string>> };
/** 同一份目錄＋同一份分色＋同一份獎銜階梯，算一次就好。 */
const shapes = new WeakMap<Catalog, WeakMap<TopicDoc, WeakMap<readonly RankStep[], Shapes>>>();
function shapesOf(cat: Catalog, topics: TopicDoc, ranks: readonly RankStep[]): Shapes {
  let a = shapes.get(cat);
  if (!a) shapes.set(cat, (a = new WeakMap()));
  let b = a.get(topics);
  if (!b) a.set(topics, (b = new WeakMap()));
  let s = b.get(ranks);
  if (!s) b.set(ranks, (s = { course: new Map(), lesson: new Map(), inside: new Map() }));
  return s;
}

export class CourseGate {
  readonly viewer: Viewer | null;
  readonly reach: Reach;
  /** 報名通過的／審核中的／學過的課程。 */
  readonly enrolled: ReadonlySet<string>;
  readonly pending: ReadonlySet<string>;
  readonly started: ReadonlySet<string>;
  /** 這個人現在不要看到金額（手機 App）。 */
  readonly noPrice: boolean;
  /** 這次用的是哪一份目錄（卡片要寫中心的網址）。 */
  readonly cat: Catalog;
  /** 帶著登入憑證，會員中心還沒回答他是誰。 */
  private readonly unknown: boolean;
  private readonly mineC = new Set<string>();
  private readonly shapes: Shapes;
  private readonly ranks: Map<string, RankStep>;
  private readonly audience: Audience;
  /** 全站預設給誰下載。 */
  private readonly downloads: DownloadWho;
  private readonly topics: TopicDoc;
  private readonly memo = new Map<string, GateResult>();

  constructor(o: { viewer: Viewer | null; reach: Reach; cat: Catalog; audience: Audience; topics: TopicDoc; ranks: readonly RankStep[]; enrolled: Set<string>; pending: Set<string>; started: Set<string>; downloads: DownloadWho; noPrice?: boolean; unknown?: boolean }) {
    this.viewer = o.viewer;
    this.reach = o.reach;
    this.cat = o.cat;
    this.enrolled = o.enrolled;
    this.pending = o.pending;
    this.started = o.started;
    this.noPrice = !!o.noPrice;
    this.unknown = !!o.unknown;
    this.audience = o.audience;
    this.downloads = o.downloads;
    this.topics = o.topics;
    this.shapes = shapesOf(o.cat, o.topics, o.ranks);
    this.ranks = new Map(o.ranks.map((r) => [r.code, r]));
    // 自己上台分享過的課：整堂都直接看，不用報名。
    for (const p of (o.viewer && o.cat.speakers.get(o.viewer.id)) ?? []) for (const l of p.lessons) this.mineC.add(l.course.id);
  }
  /** 獎銜代碼 → 名稱（白金）；沒有、階梯裡找不到的是空字串。 */
  rankName(code: string): string {
    return code === "none" ? "" : (this.ranks.get(code)?.name ?? "");
  }
  shape(c: Course): GateCourse {
    let x = this.shapes.course.get(c.id);
    if (!x) {
      const rank = c.minRank === "none" || c.inviteOnly ? null : this.ranks.get(c.minRank);
      // 獎銜階梯裡找不到的代碼：寧可鎖住，也不要不小心開給所有人。
      const level = c.minRank === "none" || c.inviteOnly ? 0 : (rank?.level ?? Number.MAX_SAFE_INTEGER);
      x = { id: c.id, status: c.status, head: c.head, series: c.series?.id ?? null, brands: c.brands.map((b) => b.id), topics: topicsOf(this.topics, courseTags(c)), scope: c.scope, minLevel: level, minRankName: rank?.name ?? null, presidentOk: c.presidentOk, freeTo: c.freeTo, needsEnroll: c.needsEnroll, paid: c.paid, follows: c.follows };
      this.shapes.course.set(c.id, x);
    }
    return x;
  }
  lessonShape(l: Lesson): GateLesson {
    let x = this.shapes.lesson.get(l.id);
    if (!x) this.shapes.lesson.set(l.id, (x = { id: l.id, blockId: l.block?.id ?? null, brands: l.block?.brands.map((b) => b.id) ?? [], topics: topicsOf(this.topics, lessonTags(l)) }));
    return x;
  }
  /** 這門課裡面所有章節、教材的代碼。 */
  insideOf(c: Course): Set<string> {
    let x = this.shapes.inside.get(c.id);
    if (!x) this.shapes.inside.set(c.id, (x = new Set([...c.blocks.map((b) => `block:${b.id}`), ...c.lessons.map((l) => `lesson:${l.id}`)])));
    return x;
  }
  facts(c: Course, byLink = false): GateFacts {
    return { staff: this.reach.staffs(c), mine: this.mineC.has(c.id), enrolled: this.enrolled.has(c.id), pending: this.pending.has(c.id), started: this.started.has(c.id), byLink };
  }
  /** 整門課。byLink＝從網址直接打開的（私密連結要看這個）。 */
  course(c: Course, byLink = false): GateResult {
    const k = `${c.id}|${byLink}`;
    let r = this.memo.get(k);
    if (!r) this.memo.set(k, (r = this.honest(gate(this.viewer, this.shape(c), null, this.facts(c, byLink), this.audience, this.insideOf(c)))));
    return r;
  }
  /** 還不知道是誰的人打不開：不可以說「請先登入」，一律說網站忙（草稿照樣當作沒有這一堂）。 */
  private honest(r: GateResult): GateResult {
    return this.unknown && !r.open && r.why !== "draft" ? { ...r, why: "busy", text: GATE_TEXT.busy } : r;
  }
  /** 一筆教材：一律看它自己那一門課的規則（連結區塊帶進來的也是）。 */
  lesson(l: Lesson, byLink = false): GateResult {
    return this.honest(gate(this.viewer, this.shape(l.course), this.lessonShape(l), this.facts(l.course, byLink), this.audience));
  }
  block(b: Block, byLink = false): GateResult {
    const from = b.link ?? b;
    const l: GateLesson = { id: "", blockId: from.id, brands: from.brands.map((x) => x.id), topics: topicsOf(this.topics, [...courseTags(from.course), ...from.brands.map((x) => `brand:${x.id}`), ...from.cats.map((x) => `cat:${x}`)]) };
    return this.honest(gate(this.viewer, this.shape(from.course), l, this.facts(from.course, byLink), this.audience));
  }
  /** 這門課開給誰：哪幾種身分，和寫成一句話的「誰可以看」。 */
  openTo(c: Course): { kinds: WatchKind[]; who: string } {
    return { kinds: kindsOf(this.shape(c), null, this.audience), who: openText(this.shape(c), this.audience) };
  }
  /** 附件給誰預覽；file＝那個檔案自己另外設的。 */
  lookRule(c: Course, file?: Attach): DownloadRule {
    return lookRule(file?.look ?? "", c.look, [...this.ranks.values()]);
  }
  /** 他能不能在網站上打開這個附件（看不看得到這門課由 lesson() 先擋）。 */
  look(c: Course, file: Attach): DownloadGate {
    return this.honestly(gateLook(this.viewer, this.lookRule(c, file), this.fileFacts(c, false), this.download(c, false, file)));
  }
  private fileFacts(c: Course | null, manages: boolean): { manages: boolean; enrolled?: boolean } {
    return c ? { manages: manages || this.reach.staffs(c) || this.mineC.has(c.id), enrolled: this.enrolled.has(c.id) } : { manages };
  }
  private honestly(r: DownloadGate): DownloadGate {
    return !r.open && this.unknown ? { ...r, why: "busy", title: GATE_TEXT.busy, note: "" } : r;
  }
  /** 附件給誰下載。c 是 null＝不屬於任何課程的檔案（檔案下載專區、中心的附件），照全站預設。 */
  downloadRule(c: Course | null, file?: Pick<Attach, "save">): DownloadRule {
    return downloadRule(file?.save || (c?.download ?? ""), this.downloads, [...this.ranks.values()], c?.downloadEnrolled);
  }
  /** 他能不能下載。manages＝這個檔案歸他管（課程的由這裡判斷）。看不看得到檔案本身由上面幾個先擋。 */
  download(c: Course | null, manages = false, file?: Pick<Attach, "save"> & Partial<Attach>): DownloadGate {
    const f = this.fileFacts(c, manages);
    const look = !c || gateLook(this.viewer, this.lookRule(c, file as Attach | undefined), f, SHUT_SAVE).open;
    return this.honestly(gateDownload(this.viewer, this.downloadRule(c, file), f, c && !file?.save ? "這門課的附件" : undefined, look));
  }
  /** 放在附件的影片、聲音：他能不能打開原本的影片網站（open）、下載原始檔。沒有另外設就照這門課的「誰可以下載」。 */
  own(l: Lesson, open: boolean): DownloadGate {
    const c = l.course;
    return this.honestly(gateOwn(this.viewer, downloadRule(l.save || c.download, this.downloads, [...this.ranks.values()], !l.save && c.downloadEnrolled), this.fileFacts(c, false), open));
  }
  /** 是不是開給他這種人的（推薦給他、通知他之前問這個；清單用 course().see）。 */
  fits(c: Course): boolean {
    return fits(this.viewer, this.shape(c), this.facts(c), this.audience, this.insideOf(c));
  }
  /** 可不可以出現在他的短影音（試看不看獎銜和報名，只看身分）。 */
  reel(l: Lesson): boolean {
    return reelAllows(watchKindOf(this.viewer), this.shape(l.course), this.lessonShape(l), this.audience);
  }
  /** 他看得到的課程，照順序。 */
  visible(list: readonly Course[]): Course[] {
    return list.filter((c) => this.course(c).see);
  }
}

/** v 不給＝正在用的這個人；給了就是替別人看（後台「為什麼看不到」）。 */
export async function gateFor(c: Ctx, v: Viewer | null = c.viewer): Promise<CourseGate> {
  const [cat, audience, topics, ranks, flags, downloads, reach, mine, seen] = await Promise.all([
    c.catalog(),
    c.settings("audience"),
    c.settings("topics"),
    ranksOf(c),
    c.settings("flags"),
    c.settings("downloads"),
    v === c.viewer ? c.reach() : c.catalog().then((x) => reachOf(x, v, c.now)),
    v ? many<[{ course_id: string; state: string }]>(c.db, st(c.db, "SELECT course_id, state FROM enrollments WHERE member_id = ?", v.id)).then((r) => r[0]) : [],
    v ? many<[{ course_id: string }]>(c.watch, st(c.watch, "SELECT course_id FROM course_state WHERE member_id = ? AND started_at IS NOT NULL", v.id)).then((r) => r[0]) : [],
  ]);
  return new CourseGate({
    viewer: v, reach, cat, audience, topics, ranks, downloads: downloads.who,
    enrolled: new Set(mine.filter((r) => r.state === "ok").map((r) => r.course_id)),
    pending: new Set(mine.filter((r) => r.state === "pending").map((r) => r.course_id)),
    started: new Set(seen.map((r) => r.course_id)),
    noPrice: c.platform !== "web" && flagOn(flags, "noPrice", v),
    unknown: v === c.viewer && c.unknown,
  });
}
/** 一次替很多人看（發通知、寄報告以前用）。查不到名片的人不在裡面：當作看不到，不發給他。as＝假裝是這種身分的一般會員（後台預覽）。 */
export async function gatesOf(b: Base, members: readonly string[], as?: MemberKind): Promise<Map<string, CourseGate>> {
  const [cat, cards, audience, topics, ranks, downloads, joined] = await Promise.all([
    b.catalog(), b.roster.cards(members), b.settings("audience"), b.settings("topics"), ranksOf(b), b.settings("downloads"),
    rows<{ m: string; c: string }>(b.db, "SELECT e.member_id AS m, e.course_id AS c FROM json_each(?) j CROSS JOIN enrollments e ON e.member_id = j.value WHERE e.state = 'ok'", JSON.stringify(members)),
  ]);
  const enrolled = new Map<string, Set<string>>();
  for (const x of joined) enrolled.set(x.m, (enrolled.get(x.m) ?? new Set()).add(x.c));
  const none = new Set<string>();
  const out = new Map<string, CourseGate>();
  for (const m of members) {
    const card = cards.get(m);
    if (!card) continue;
    const viewer = viewerOf("tell", { card: as ? { ...card, kind: as, roles: [] } : card, needsSetup: false, waiting: [], badgeSet: null });
    out.set(m, new CourseGate({ viewer, reach: reachOf(cat, viewer, b.now), cat, audience, topics, ranks, downloads: downloads.who, enrolled: enrolled.get(m) ?? none, pending: none, started: none }));
  }
  return out;
}
