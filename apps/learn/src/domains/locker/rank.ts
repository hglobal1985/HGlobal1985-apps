/** Line雲端頻道怎麼排：每個人各算各的喜好（誰傳的、哪一種、什麼標籤），加上新不新、熱不熱門。全部是純計算。 */
import type { ChannelTune, FileKind } from "../../shared.ts";

const DAY = 86_400_000;
const half = (age: number, days: number): number => Math.pow(0.5, Math.max(0, age) / DAY / Math.max(0.1, days));

export type Cand = { id: string; owner: string; kind: string; tags: string[]; at: number; /** 讚＋點閱。 */ pop: number };
/** 種類分成四種就好：影片（YouTube、乾淨世界也算）、照片、文件、其他連結。 */
export const groupOf = (k: FileKind | string): string =>
  ["video", "youtube", "ganjing", "vimeo"].includes(k) ? "video" : k === "image" ? "image" : ["pdf", "word", "ppt", "excel", "zip", "text", "file"].includes(k) ? "file" : k === "audio" ? "audio" : "link";
/** 他和一個檔案發生過的事。at＝最近一次；sec＝停在上面最久幾秒。 */
export type Taste = { id: string; at: number; sec?: number; opened?: boolean; liked?: boolean; saved?: boolean };
const feats = (x: Cand): string[] => [`o:${x.owner}`, `k:${x.kind}`, ...x.tags.map((t) => `b:${t}`)];

/** 喜好：每一次按讚、加進清單、停下來看加分，滑過去扣分；過越久算越少。 */
export function interestIn(s: ChannelTune, tastes: readonly Taste[], at: ReadonlyMap<string, Cand>, now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of tastes) {
    const x = at.get(t.id);
    if (!x) continue;
    let w = (t.liked ? s.wLike : 0) + (t.saved ? s.wSave : 0) + (t.opened ? s.wDwell : 0);
    if (t.sec !== undefined) w += t.sec >= s.dwellSec ? s.wDwell * Math.min(t.sec / Math.max(1, s.fullSec), 1) : t.sec < s.skipSec && !t.opened ? -s.wSkip : 0;
    if (w) for (const f of feats(x)) out.set(f, (out.get(f) ?? 0) + w * half(now - t.at, s.halfLifeDays));
  }
  return out;
}
export const scoreOf = (s: ChannelTune, x: Cand, interest: ReadonlyMap<string, number>, now: number): number =>
  feats(x).reduce((n, f) => n + (interest.get(f) ?? 0), 0) * s.wPersonal + half(now - x.at, s.freshHalfDays) * s.wFresh + Math.log(1 + Math.max(0, x.pop)) * s.wPop;

/**
 * 排出順序：分數高的在前；每 100 個隨機挑幾個別的；同一個人、同一種不要連續太多個；數量少的種類加分；最近看過的整批排到後面。
 */
export function lineUp(s: ChannelTune, items: readonly Cand[], o: { interest: ReadonlyMap<string, number>; seen: ReadonlySet<string>; now: number; rand: () => number }): Cand[] {
  const n = new Map<string, number>();
  for (const x of items) n.set(x.kind, (n.get(x.kind) ?? 0) + 1);
  const rare = (k: string): number => Math.log(items.length / n.get(k)!) * s.wKindMix;
  const all = items.map((x) => ({ x, n: scoreOf(s, x, o.interest, o.now) + rare(x.kind) })).sort((a, b) => b.n - a.n || b.x.at - a.x.at || (a.x.id < b.x.id ? -1 : 1)).map((r) => r.x);
  const line = (rest: Cand[]): Cand[] => {
    const out: Cand[] = [];
    let [who, kind] = [0, 0];
    while (rest.length) {
      const last = out.at(-1);
      const okWho = (x: Cand) => x.owner !== last?.owner || who < s.maxSameOwner;
      const okKind = (x: Cand) => x.kind !== last?.kind || kind < s.maxSameKind;
      let i = rest.length > 1 && o.rand() * 100 < s.explorePct ? Math.floor(o.rand() * rest.length) : 0;
      if (!okWho(rest[i]!) || !okKind(rest[i]!)) {
        let j = rest.findIndex((x) => okWho(x) && okKind(x));
        if (j < 0) j = rest.findIndex(okWho);
        if (j >= 0) i = j;
      }
      const x = rest.splice(i, 1)[0]!;
      who = x.owner === last?.owner ? who + 1 : 1;
      kind = x.kind === last?.kind ? kind + 1 : 1;
      out.push(x);
    }
    return out;
  };
  return [...line(all.filter((x) => !o.seen.has(x.id))), ...line(all.filter((x) => o.seen.has(x.id)))];
}
