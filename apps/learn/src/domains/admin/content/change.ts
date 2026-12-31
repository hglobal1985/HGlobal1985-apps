/**
 * 「內容」勾很多個一次改。每一張卡都走編輯工作室的 publish()：權限、檢查、舊版本、復原和單張編輯完全一樣，也不通知訂閱的人。
 * 一次請求最多動 PUBLISH_MAX 張卡，沒輪到的放在 rest，畫面自己接著送。
 */
import type { Ctx } from "../../../kernel/ctx.ts";
import { fail, HttpError, notFound } from "../../../kernel/http.ts";
import { loadSetting, saveSetting } from "../../../kernel/setting.ts";
import { chunk, cleanWord, FOLLOWS_WHY, isSuper, WATCH_LABEL, KIND_LIST_MAX, KIND_TO_SAY, WATCH_KINDS, type KindPick, LIB_STATE, type LibDo, type LibDone, LIMITS, type StudioDoc, pointKinds, VIEW_SCOPE_LABEL } from "../../../shared.ts";
import { moveZone } from "../../studio/apply.ts";
import { gather, without } from "../../studio/move.ts";
import { publish, PUBLISH_MAX } from "../../studio/publish.ts";
import { editManyWords } from "../../words/one.ts";
import type { Lesson } from "../../catalog/types.ts";
import type { Item } from "./items.ts";
import { pickedOf } from "./list.ts";

/** 同一張卡裡勾到的放一起：課程本身、幾支影片、幾本相簿。 */
type Group = { course: Item["course"]; card: Item | null; lessons: Item[]; albums: Item[] };
function byCourse(list: readonly Item[]): Group[] {
  const out = new Map<string, Group>();
  for (const x of list) {
    let g = out.get(x.course.id);
    if (!g) out.set(x.course.id, (g = { course: x.course, card: null, lessons: [], albums: [] }));
    if (x.lesson) g.lessons.push(x);
    else if (x.album) g.albums.push(x);
    else g.card = x;
  }
  return [...out.values()];
}
/** 這一張卡要怎麼改；touch＝動到勾起來的哪幾個。用不到這個動作的回 null。 */
type Plan = { touch: Item[]; make: (doc: StudioDoc) => StudioDoc };
const onCard = (g: Group, change: (doc: StudioDoc) => Partial<StudioDoc["course"]>): Plan | null => (g.card ? { touch: [g.card], make: (doc) => ({ ...doc, course: { ...doc.course, ...change(doc) } }) } : null);

async function eachCard(c: Ctx, list: readonly Item[], label: string, plan: (g: Group) => Plan | null): Promise<LibDone> {
  const todo = byCourse(list).flatMap((g) => ((p) => (p ? [{ course: g.course, ...p }] : []))(plan(g)));
  const out: LibDone = { done: 0, skip: [], undo: [], rest: todo.slice(PUBLISH_MAX).flatMap((t) => t.touch.map((x) => x.id)) };
  const save = async (part: typeof todo): Promise<void> => {
    try {
      const { done, undo } = await publish(c, part.map((t) => ({ id: t.course.id, as: "server", quiet: true, note: label, make: (now) => ({ doc: t.make(now!.doc) }) })), label);
      done.forEach((d, i) => d.changed && (out.done += part[i]!.touch.length));
      if (undo) out.undo.unshift(undo);
    } catch (e) {
      // 其中一張不能改（沒有權限、檢查不過）：分兩半再試，只跳過那一張並說明原因，其他的照改。
      if (!(e instanceof HttpError) || e.status >= 500 || c.viewing) throw e;
      if (part.length === 1) return void out.skip.push({ title: part[0]!.course.title, why: e.message });
      const mid = part.length >> 1;
      await save(part.slice(0, mid));
      await save(part.slice(mid));
    }
  };
  if (todo.length) await save(todo.slice(0, PUBLISH_MAX));
  return out;
}

const names = (v: unknown, max: number, tidy: (s: string) => string): string[] => (Array.isArray(v) ? [...new Set(v.map((x) => tidy(String(x))).filter(Boolean))].slice(0, max) : []);
/** 加上、拿掉：原本的順序不變，新的接在後面。 */
const swap = (list: readonly string[], add: readonly string[], drop: readonly string[]): string[] => [...new Set([...list.filter((x) => !drop.includes(x)), ...add])];
const saySwap = (add: readonly string[], drop: readonly string[], name: (s: string) => string): string => [add.length ? `加上「${add.map(name).join("、")}」` : "", drop.length ? `拿掉「${drop.map(name).join("、")}」` : ""].filter(Boolean).join("，");
const none = (): LibDone => ({ done: 0, skip: [], rest: [], undo: [] });
const superOnly = (c: Ctx) => void (isSuper(c.me) || fail(403, "forbidden", "這一項只有超級管理員可以改"));

/** POST /admin/content { ids, do, … } */
export async function changeContent(c: Ctx): Promise<LibDone> {
  const b = await c.body<LibDo & { ids?: unknown }>();
  const list = await pickedOf(c, b.ids);
  if (c.viewing) return fail(403, "view_only", "檢視別人的身分時不能修改");
  switch (b.do) {
    case "who": {
      if (b.scope !== undefined && !Object.hasOwn(VIEW_SCOPE_LABEL, b.scope)) return fail(400, "bad_input", "請選誰能看");
      const put = { ...(b.scope ? { scope: b.scope } : {}), ...(typeof b.minRank === "string" ? { minRank: b.minRank, presidentOk: !!b.presidentOk } : {}) };
      if (!Object.keys(put).length) return none();
      // 跟著系列的卡：單獨改了也不會變，說清楚要去哪裡改。
      const [follow, own] = [list.filter((x) => x.course.follows && !x.lesson && !x.album), list.filter((x) => !x.course.follows || x.lesson || x.album)];
      const out = await eachCard(c, own, "改誰能看", (g) => onCard(g, () => put));
      return { ...out, skip: [...follow.map((x) => ({ title: x.title, why: FOLLOWS_WHY })), ...out.skip] };
    }
    case "state": {
      if (!Object.hasOwn(LIB_STATE, b.state)) return fail(400, "bad_input", "請選上架、下架或封存");
      return eachCard(c, list, { published: "已上架", draft: "已下架", archived: "已封存" }[b.state], (g) => onCard(g, () => ({ status: b.state })));
    }
    case "series": {
      const s = (await c.catalog()).series.get(String(b.series)) ?? notFound("這個系列");
      return eachCard(c, list, `換到「${s.title}」系列`, (g) => onCard(g, () => ({ series: s.id })));
    }
    case "head": {
      superOnly(c);
      const ids = list.filter((x) => !x.lesson && !x.album).map((x) => x.course.id);
      if (!ids.length) return none();
      const { moved, undo } = await moveZone(c, { head: b.head, ids });
      return { ...none(), done: moved, undo: [undo] };
    }
    case "tags": {
      const cat = await c.catalog();
      const [add, drop] = [b.add, b.drop].map((v) => names(v, 30, (s) => s.normalize("NFKC").replace(/\s+/g, " ").trim()));
      const of = (keys: string[], kind: "cat" | "brand") => keys.filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1).trim().slice(0, kind === "cat" ? LIMITS.cat : 80)).filter(Boolean);
      const [cats, brands] = (["cat", "brand"] as const).map((k) => ({ add: of(add!, k), drop: of(drop!, k) }));
      const put = <T extends { cats: string[]; brands: string[] }>(x: T): T => ({ ...x, cats: swap(x.cats, cats!.add, cats!.drop), brands: swap(x.brands, brands!.add, brands!.drop) });
      return eachCard(c, list, saySwap(add!, drop!, (k) => (k.startsWith("brand:") ? (cat.brands.get(k.slice(6))?.name ?? "") : k.slice(4))) || "改標籤", (g) => {
        const blocks = new Set(g.albums.map((x) => x.album!.key));
        const touch = [...(g.card ? [g.card] : []), ...g.albums];
        return touch.length ? { touch, make: (doc) => ({ ...doc, course: g.card ? put(doc.course) : doc.course, blocks: Object.fromEntries(Object.entries(doc.blocks).map(([id, x]) => [id, blocks.has(id) ? put(x) : x])) }) } : null;
      });
    }
    case "short":
      if (b.short !== null && typeof b.short !== "boolean") return fail(400, "bad_input", "請選是不是短影音");
      return eachCard(c, list, b.short === null ? "短影音改回自動判斷" : b.short ? "標成短影音" : "標成不是短影音", (g) => {
        const touch = g.lessons.filter((x) => x.lesson!.media);
        const on = new Set(touch.map((x) => x.lesson!.id));
        return touch.length ? { touch, make: (doc) => ({ ...doc, lessons: Object.fromEntries(Object.entries(doc.lessons).map(([id, l]) => [id, on.has(id) ? { ...l, short: b.short } : l])) }) } : null;
      });
    case "drop":
      return eachCard(c, list, "從課程裡拿掉", (g) => (g.lessons.length ? { touch: g.lessons, make: (doc) => without(doc, new Set(g.lessons.map((x) => x.lesson!.id))) } : null));
    case "to":
      return moveTo(c, list, b);
    case "words": {
      superOnly(c);
      const [add, drop] = [names(b.add, 10, cleanWord), names(b.drop, 30, (s) => s.trim())];
      const mine = list.filter((x) => x.lesson?.play);
      if ((!add.length && !drop.length) || !mine.length) return none();
      const [now, ...later] = chunk(mine, 200);
      const undo = await editManyWords(c, [...new Set(now!.map((x) => x.lesson!.play))], add, drop);
      return { ...none(), done: now!.length, rest: later.flat().map((x) => x.id), undo: [undo] };
    }
    case "kinds":
      return showTo(c, list, b.kinds);
    default:
      return fail(400, "bad_input", "不認得這個動作");
  }
}

/** 放在完整版那一塊的，只屬於原本那張卡；在區塊裡標示「完整版」的可以跟著搬。 */
const shut = (l: Lesson): boolean => l.isFull && !l.fullMark;
/** 影片、檔案搬到（或複製到）別張卡。 */
async function moveTo(c: Ctx, list: readonly Item[], b: Extract<LibDo, { do: "to" }>): Promise<LibDone> {
  const to = (await c.catalog()).courses.get(String(b.course)) ?? notFound("要放的那張卡");
  const out = none();
  const from = byCourse(list).flatMap((g) => {
    const mine = g.lessons.filter((x) => !shut(x.lesson!));
    for (const x of g.lessons) if (shut(x.lesson!)) out.skip.push({ title: x.title, why: "完整版影片只屬於原本那張卡，不能搬" });
    if (g.course !== to) return mine.length ? [{ course: g.course.id, title: g.course.title, ids: mine.map((x) => x.lesson!.id) }] : [];
    for (const x of mine) out.skip.push({ title: x.title, why: "已經在這張卡裡" });
    return [];
  });
  if (!from.length) return out;
  const [now, ...later] = chunk(from, PUBLISH_MAX - 1);
  const { moved, undo } = await gather(c, now!, { course: to.id, block: String(b.block ?? "") }, !!b.copy);
  return { ...out, done: moved, rest: later.flat().flatMap((x) => x.ids.map((id) => `l:${id}`)), undo: undo ? [undo] : [] };
}

/** 四種身分：把勾起來的放進（或移出）「另外開放」「另外不給看」這兩份名單。 */
async function showTo(c: Ctx, list: readonly Item[], kinds: Extract<LibDo, { do: "kinds" }>["kinds"]): Promise<LibDone> {
  superOnly(c);
  const follow = list.filter((x) => x.course.follows && !x.lesson && !x.album);
  const skip = follow.map((x) => ({ title: x.title, why: FOLLOWS_WHY }));
  const keys = list.filter((x) => !follow.includes(x)).map((x) => (x.lesson ? `lesson:${x.lesson.id}` : x.album ? `block:${x.album.key}` : `course:${x.course.id}`));
  const had = await loadSetting(c, "audience");
  const pick = Object.fromEntries(WATCH_KINDS.flatMap((k) => (kinds?.[k] === "show" || kinds?.[k] === "hide" || kinds?.[k] === "plain" ? [[k, kinds[k]]] : []))) as KindPick;
  const next = pointKinds(had.value, keys, pick);
  if (WATCH_KINDS.some((k) => next[k].extra.length > KIND_LIST_MAX || next[k].deny.length > KIND_LIST_MAX)) return fail(400, "too_many", "另外指定的最多 2,000 個；要改整個專區、整個系列，請到「四種身分看得到什麼」");
  const say = WATCH_KINDS.flatMap((k) => (pick[k] ? [`${WATCH_LABEL[k]}${KIND_TO_SAY[pick[k]]}`] : []));
  if (!say.length || !keys.length) return { ...none(), skip };
  const { undo } = await saveSetting(c, "audience", next, had.ver, "已改誰能看", `${keys.length} 個內容：${say.join("、")}`);
  return { ...none(), done: keys.length, skip, undo: [undo] };
}
