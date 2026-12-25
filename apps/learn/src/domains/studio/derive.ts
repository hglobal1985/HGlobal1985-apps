/** 存檔時伺服器自己算的：長度、播放編號、固定縮圖要不要重抓、排在第幾個。純計算，不讀資料庫。 */
import { FULL, type LessonDoc, type LessonSys, type MediaInfo, type StudioDoc, groupsOf, minutesOf, same } from "../../shared.ts";
import { newId } from "../../kernel/http.ts";
import type { Catalog } from "../catalog/types.ts";
import { type StillFrom, sameStill, stillSrc } from "../media/stills.ts";

type MediaOf = (id: string | null) => MediaInfo | null;
export const stillFrom = (l: LessonDoc, sys: Pick<LessonSys, "aiSec">, media: MediaOf): StillFrom | null => {
  const m = media(l.media);
  return m && { type: m.type, ref: m.ref, start: l.start, end: l.end, thumbSec: l.thumbSec, aiSec: sys.aiSec };
};
/** 同一支影片、同一段起訖＝同一個播放編號：讚、留言、看到哪裡都共用。 */
const segment = (media: string, start: number | null, end: number | null): string => `${media}|${start ?? 0}|${end ?? ""}`;

export type Sys = LessonSys & { /** 要重新抓固定縮圖。 */ take: boolean };
export type Derived = { doc: StudioDoc; sys: Map<string, Sys>; /** 播放編號併到別的上面：讚和留言一起搬過去。 */ moves: { from: string; to: string }[] };
/** 要用到目錄（全站同一支影片的其他教材），所以存檔前目錄要是最新的。 */
export function derive(cat: Catalog, cur: StudioDoc | null, next: StudioDoc, media: MediaOf, now: string): Derived {
  const lessons: Record<string, LessonDoc> = {};
  const sys = new Map<string, Sys>();
  const moves: Derived["moves"] = [];

  // 別的卡、這張卡其他教材現在用的：哪一段影片 → 播放編號；每個播放編號有誰在用。
  const bySegment = new Map<string, string>();
  const users = new Map<string, Set<string>>();
  const using = (play: string, id: string) => void users.set(play, (users.get(play) ?? new Set()).add(id));
  const changed = (l: LessonDoc) => {
    const old = cur?.lessons[l.id];
    return !old || old.media !== l.media || !same([old.start, old.end], [l.start, l.end]);
  };
  for (const l of cat.lessons.values()) {
    if (cur?.lessons[l.id] || next.lessons[l.id]) continue;
    using(l.play, l.id);
    if (l.media) bySegment.set(segment(l.media.id, l.start, l.end), l.play);
  }
  const all = Object.values(next.lessons);
  for (const l of all) {
    if (changed(l) || !l.sys) continue;
    using(l.sys.play, l.id);
    if (l.media) bySegment.set(segment(l.media, l.start, l.end), l.sys.play);
  }

  for (const l of all) {
    const old = cur?.lessons[l.id];
    const had = l.sys ?? old?.sys ?? null;
    const moved = changed(l);
    const m = media(l.media);
    // 換了影片：AI 挑的那一秒就不算數了；只改起訖而那一秒已經不在範圍內也一樣。
    const keepSec = had?.aiSec != null && (!old || old.media === l.media) && had.aiSec >= (l.start ?? 0) && (l.end === null || had.aiSec <= l.end);
    const s: Sys = { play: had?.play ?? l.id, still: had?.still ?? null, stillSrc: had?.stillSrc ?? null, aiSec: keepSec ? had!.aiSec : null, made: had?.made || now, short: had?.short ?? false, take: false };
    if (moved) {
      const own = had && !(users.get(s.play)?.size ?? 0) ? s.play : null; // 只有自己在用的，留言跟著這筆教材
      const shared = l.media ? bySegment.get(segment(l.media, l.start, l.end)) : undefined;
      if (shared && shared !== s.play) {
        if (own) moves.push({ from: own, to: shared });
        s.play = shared;
      } else if (!shared && !own) s.play = users.get(l.id)?.size ? newId("p") : l.id;
      if (l.media) bySegment.set(segment(l.media, l.start, l.end), s.play);
      using(s.play, l.id);
    }
    const want = stillFrom(l, s, media);
    const src = want && stillSrc(want);
    if (!src) [s.still, s.stillSrc] = [null, null];
    else if (!sameStill(src, s.stillSrc)) s.take = true;
    sys.set(l.id, s);
    lessons[l.id] = { ...l, minutes: moved || old?.minutes !== l.minutes ? minutesOf(l, m?.seconds ?? 0) : l.minutes, sys: { play: s.play, still: s.still, stillSrc: s.stillSrc, aiSec: s.aiSec, made: s.made, short: s.short } };
  }
  return { doc: { ...next, lessons }, sys, moves };
}

/**
 * 重新排位置，只動非動不可的：多數人「現在的號碼 − 新的順序」差多少就照那個差距編，
 * 插在最上面時其他的都不用改（號碼可以是負的）。
 */
export function renumber(ids: readonly string[], had: ReadonlyMap<string, number>): Map<string, number> {
  const votes = new Map<number, number>();
  ids.forEach((id, i) => {
    const p = had.get(id);
    if (p !== undefined) votes.set(p - i, (votes.get(p - i) ?? 0) + 1);
  });
  const shift = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 1;
  return new Map(ids.map((id, i) => [id, i + shift]));
}
export type Places = { blocks: Map<string, number>; lessons: Map<string, { pos: number; block: string | null; full: boolean }> };
/** 每個區塊、教材放在哪裡。had 的鑰匙：教材編號、#區塊編號。 */
export function placesOf(doc: StudioDoc, had: ReadonlyMap<string, number>): Places {
  const groups = groupsOf(doc.order);
  const blocks = renumber(groups.filter((g) => g.block && g.block !== FULL).map((g) => `#${g.block}`), had);
  const pos = renumber(groups.flatMap((g) => g.lessons), had);
  return {
    blocks: new Map([...blocks].map(([k, v]) => [k.slice(1), v])),
    lessons: new Map(groups.flatMap((g) => g.lessons.map((id) => [id, { pos: pos.get(id)!, block: g.block && g.block !== FULL ? g.block : null, full: g.block === FULL }] as const))),
  };
}
