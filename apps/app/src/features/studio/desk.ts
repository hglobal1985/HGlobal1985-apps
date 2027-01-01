/**
 * 編輯台：一張卡從打開到發布，畫面上只有這一份內容。每一列、每一格只看自己那一塊，改一個字不會整頁重畫。
 *   const desk = useDesk();
 *   const title = useDoc((d) => d.lessons[id]?.title);
 *   desk.lesson(id, { title: "新的" }, `l:${id}.title`);   // 第三個給同一格的名字：連續打字只算一步
 * 沒有草稿：改了只在自己的畫面上，按「發布」才送出去。手機把網頁關掉時怕白改，會在這支手機留一份，發布或放棄就清掉。
 */
import { createContext, useContext, useMemo } from "react";
import { api } from "@kit/data";
import { createStore, kv, type Store } from "@kit/store";
import { type BlockDoc, type Clash, type CourseFields, describe, diff, type Edits, type LessonDoc, type MediaInfo, OWNER_FIELDS, type Problem, SPEAKER_FIELDS, type StudioCourse, type StudioDoc, studioId } from "@shared/studio.ts";
import { onlyFiles } from "@shared/watch/steps.ts";
import type { After } from "./imports/pour.ts";
import type { Look } from "./order.ts";
import { back, begin, change, forward, rebase, resume, type Steps } from "./steps.ts";

/** 現在打開哪一個的設定。 */
export type Open = { on: "course"; tab?: string } | { on: "lesson"; id: string; tab?: string } | { on: "block"; id: string } | null;
type Kept = { at: number; edits: Edits; after?: After[]; tag?: string };

export class Desk {
  readonly id: string;
  /** 還沒存過的新卡：第一次發布才會有編號。 */
  readonly fresh: boolean;
  /** 誰在改（會員編號）：留在手機的那一份只給他自己接著改。 */
  private readonly me: string;
  /** 編輯畫面還開著：離開以後才傳好的海報要直接放上去（art-send.ts）。 */
  live = true;
  readonly steps: Store<Steps>;
  /** 伺服器給的其他資料：可以改什麼、哪些被系列固定、連過來的區塊。 */
  readonly course: Store<StudioCourse>;
  readonly media: Store<Record<string, MediaInfo>>;
  readonly open = createStore<Open>(null);
  /** 現在看哪一個分頁：列表、縮圖、附件。 */
  readonly look: Store<Look>;
  /** 正在新增教材：要放進哪一個區塊（空白＝沒有區塊）；asFile＝從「附件」分頁按的，影片只放在附件。 */
  readonly adding = createStore<{ block: string; asFile?: boolean } | null>(null);
  /** 正在把這幾筆移到別的地方。 */
  readonly moving = createStore<readonly string[] | null>(null);
  /** 正在挑教材搬進這個區塊。 */
  readonly gather = createStore<string | null>(null);
  /** 正在排區塊的順序。 */
  readonly ordering = createStore(false);
  /** 正在問這個區塊要怎麼刪。 */
  readonly dropping = createStore<string | null>(null);
  /** 選取好幾筆；null＝沒有在選。 */
  readonly picked = createStore<ReadonlySet<string> | null>(null);
  readonly busy = createStore(false);
  readonly clashes = createStore<Clash[] | null>(null);
  readonly problems = createStore<Problem[]>([]);
  /** 發布成功之後才做：這些播放清單、資料夾以後自動檢查。 */
  after: After[] = [];
  /** 新卡的編號先取好：發布時斷線、再按一次，伺服器認得是同一張，不會變成兩張。 */
  tag = studioId("c");
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(course: StudioCourse, fresh: boolean, me: string) {
    this.id = course.id;
    this.fresh = fresh;
    this.me = me;
    this.steps = createStore(begin(course.doc));
    this.course = createStore(course);
    this.media = createStore(course.media);
    this.look = createStore<Look>(firstLook(course.doc));
  }
  /** 留在這支手機的那一份叫什麼；還沒發布過的新卡共用同一個。 */
  private get slot(): string {
    return `hg-studio:${this.me}:${this.fresh ? "new" : this.id}`;
  }
  get doc(): StudioDoc {
    return this.steps.get().doc;
  }
  edits(): Edits {
    const { base, doc } = this.steps.get();
    return diff(base, doc);
  }

  // ───────────── 改 ─────────────
  set(make: (d: StudioDoc) => StudioDoc, key = ""): void {
    this.steps.set((s) => change(s, make(s.doc), key));
    this.keep();
  }
  field<K extends keyof CourseFields>(k: K, v: CourseFields[K], more: Partial<CourseFields> = {}): void {
    this.set((d) => ({ ...d, course: { ...d.course, [k]: v, ...more } }), `c.${k}`);
  }
  lesson(id: string, patch: Partial<LessonDoc>, key = `l:${id}.${Object.keys(patch).join("+")}`): void {
    this.set((d) => (d.lessons[id] ? { ...d, lessons: { ...d.lessons, [id]: { ...d.lessons[id], ...patch } } } : d), key);
  }
  block(id: string, patch: Partial<BlockDoc>, key = `b:${id}.${Object.keys(patch).join("+")}`): void {
    this.set((d) => (d.blocks[id] ? { ...d, blocks: { ...d.blocks, [id]: { ...d.blocks[id], ...patch } } } : d), key);
  }
  sort(order: string[] | null): void {
    if (order) this.set((d) => ({ ...d, order }));
  }
  know(...list: (MediaInfo | null)[]): void {
    const add = list.filter((x): x is MediaInfo => !!x);
    if (add.length) this.media.set((m) => ({ ...m, ...Object.fromEntries(add.map((x) => [x.id, x])) }));
  }
  undo(): void {
    this.steps.set(back);
    this.keep();
  }
  redo(): void {
    this.steps.set(forward);
    this.keep();
  }

  // ───────────── 和網站上的對齊 ─────────────
  /** 網站上的換成新的了；自己還沒發布的修改接在新的上面。sent＝剛剛送出去的那一份（送出之後又改的才算還沒發布）。 */
  take(course: StudioCourse, sent?: StudioDoc): void {
    this.know(...Object.values(course.media));
    this.course.set(course);
    this.steps.set((s) => rebase(sent ? { ...s, base: sent } : s, course.doc));
    this.keep();
  }
  /** 兩個人改到同一個地方，選好要用哪一份之後：以網站上最新的為底。 */
  settle(course: StudioCourse, doc: StudioDoc): void {
    this.know(...Object.values(course.media));
    this.course.set(course);
    this.steps.set(begin(course.doc, doc));
    this.keep();
  }
  async reload(): Promise<void> {
    this.take(await api<StudioCourse>("GET", `/studio/courses/${this.id}`));
  }
  drop(): void {
    this.after = [];
    this.steps.set((s) => begin(s.base));
    this.forget();
  }

  // ───────────── 怕手機把網頁關掉：在這支手機留一份 ─────────────
  private keep(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keepNow(), 800);
  }
  keepNow(): void {
    clearTimeout(this.timer);
    const edits = this.edits();
    if (Object.keys(edits).length) kv.set(this.slot, JSON.stringify({ at: Date.now(), edits, after: this.after, tag: this.tag } satisfies Kept));
    else kv.del(this.slot);
  }
  forget(): void {
    clearTimeout(this.timer);
    kv.del(this.slot);
  }
  /** 上次改到一半的；沒有、太舊（超過 7 天）回 null。 */
  kept(): { n: number; at: number; take: () => number } | null {
    try {
      const old = JSON.parse(kv.get(this.slot) ?? "null") as Kept | null;
      if (!old || Date.now() - old.at > 7 * 86_400_000) return null;
      const next = resume(this.steps.get().base, old.edits);
      const n = describe(diff(next.steps.base, next.steps.doc), next.steps.doc).length;
      if (!n) return null;
      return { n, at: old.at, take: () => ((this.after = old.after ?? []), (this.tag = old.tag ?? this.tag), this.steps.set(next.steps), next.skipped) };
    } catch {
      return null;
    }
  }

  // ───────────── 可以改什麼 ─────────────
  /** 這一格不能改的原因；可以改回 undefined。 */
  whyCourse(k: keyof CourseFields): string | undefined {
    const { can, locked } = this.course.get();
    if (locked[k] && this.doc.course.inherit) return locked[k];
    if (!can.course) return "這張卡的資料由總部或主辦中心編輯";
    return OWNER_FIELDS.has(k) && !can.owner ? "只有超級管理員可以改" : undefined;
  }
  whyLesson(id: string, k?: keyof LessonDoc): string | undefined {
    const { can } = this.course.get();
    if (can.materials) return undefined;
    if (!can.mine.includes(id)) return "只能改自己上台分享的那一堂";
    return !k || SPEAKER_FIELDS.has(k) ? undefined : "這一項由編輯課程的人改";
  }
}

/** 一打開看哪一個分頁：整張卡只有附件的直接看附件（和課程頁一樣）。 */
function firstLook(d: StudioDoc): Look {
  const all = Object.values(d.lessons);
  return all.length && all.every(onlyFiles) ? "files" : "list";
}
const Ctx = createContext<Desk | null>(null);
export const DeskProvider = Ctx.Provider;
export function useDesk(): Desk {
  const d = useContext(Ctx);
  if (!d) throw new Error("要包在 DeskProvider 裡面");
  return d;
}
/** 不一定在編輯一張卡（例如從找課按「＋」貼一整份）：沒有就是 null。 */
export const useDeskHere = (): Desk | null => useContext(Ctx);
/** 只拿內容裡的一小塊；那一塊沒變就不會重畫（回傳的東西要是內容裡原本的，不可以現場組一個新的）。 */
export const useDoc = <T,>(pick: (d: StudioDoc) => T): T => useDesk().steps.use((s) => pick(s.doc));
/** 改了哪些（給人看的，一行一件）。 */
export function useChanges(): { lines: string[]; n: number; dirty: boolean } {
  const { base, doc } = useDesk().steps.use();
  return useMemo(() => {
    const edits = diff(base, doc);
    const dirty = Object.keys(edits).length > 0;
    const lines = dirty ? describe(edits, doc) : [];
    return { lines, n: Math.max(lines.length, dirty ? 1 : 0), dirty };
  }, [base, doc]);
}
