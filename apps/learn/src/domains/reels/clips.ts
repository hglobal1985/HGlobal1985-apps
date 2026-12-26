/**
 * 開場短影音：每一張大卡（系列、品牌）事先放好的幾支 50 秒短片，放在自己的主機。
 * 剛打開的前幾支（預設 10 支）一定用它：YouTube 第一次要等好幾秒才動，自己的短片一秒多就開始播。
 * 資料表 clips 由「4 編」的後台寫；改過要 bump("reels")。
 */
import { type MixItem, openerVideo } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";
import type { Choice } from "./pool.ts";

export type Clip = { id: string; kind: "series" | "brand"; target: string; title: string; file: string; cover: string | null; seconds: number; w: number; h: number; /** 從哪支影片截的（檔名）；一支影片會截兩段。空白＝不知道。 */ from: string };
/** `clip:編號`：行為紀錄、看過沒有都用這個名字，和教材編號分得開。 */
export const clipReel = (id: string): string => `clip:${id}`;
export const clipsOf = (b: Base): Promise<Clip[]> =>
  b.snapshot("clips", ["reels"], async () =>
    (await rows<Omit<Clip, "target" | "file" | "cover" | "w" | "h" | "from"> & { target_id: string; file_key: string; cover_key: string | null; width: number; height: number; source: string }>(b.db, "SELECT id, kind, target_id, title, file_key, cover_key, seconds, width, height, source FROM clips WHERE hidden = 0 ORDER BY kind, target_id, pos")).map((r) => ({
      id: r.id, kind: r.kind, target: r.target_id, title: r.title, file: r.file_key, cover: r.cover_key, seconds: r.seconds, w: r.width, h: r.height, from: openerVideo(r.source),
    })),
  );

/** 是不是從同一支影片截的：同一張大卡、檔名一樣。 */
export const sameVideo = (a: Clip, b: Clip): boolean => !!a.from && a.from === b.from && a.target === b.target && a.kind === b.kind;
/** 同一支影片的兩段不連著播：後面有別支就先放別支；怎麼排都會連著（只有這一支影片）就先只放一段，另一段下次再出。 */
export function apartVideos(list: readonly Clip[]): Clip[] {
  const out: Clip[] = [];
  const rest = [...list];
  while (rest.length) {
    const at = rest.findIndex((x) => !out.length || !sameVideo(out.at(-1)!, x));
    if (at >= 0) {
      out.push(...rest.splice(at, 1));
      continue;
    }
    // 剩下的都是同一支影片的：往前面找一個不會連著的空位。
    const one = rest.shift()!;
    const gap = out.findIndex((x, i) => !sameVideo(x, one) && !(i && sameVideo(out[i - 1]!, one)));
    if (gap >= 0) out.splice(gap, 0, one);
  }
  return out;
}

const targetsOf = (x: Choice): string[] => [...(x.series ? [`series:${x.series}`] : []), ...x.brands.map((id) => `brand:${id}`), ...(x.l.block?.brands ?? []).map((b) => `brand:${b.id}`)];
/**
 * 挑開場的幾支：順著這個人的推薦順序往下找他看得到的大卡，所以比例和後面的推薦一樣。
 * 先每張大卡一支，不夠再輪第二支、第三支；同一張裡隨機挑。同一支影片的兩段，別的影片都放過了才放第二段。
 * 他沒看過的一定先出；短片還不多、都看過了，才從最久以前看的開始再播一次（自己主機的短片還是比 YouTube 快）。
 * seen＝伺服器記的（一天內看過的）；last＝手機自己記的，最近看的在前面。
 */
export function pickClips(all: readonly Clip[], order: Iterable<Choice>, n: number, o: { rand: () => number; seen: ReadonlySet<string>; last: readonly string[] }): Clip[] {
  const by = new Map<string, Clip[]>();
  for (const c of all) {
    const list = by.get(`${c.kind}:${c.target}`);
    if (list) list.push(c);
    else by.set(`${c.kind}:${c.target}`, [c]);
  }
  /** 數字越小越先出：沒看過 0、一天內看過 1、手機記得的照看過的先後。 */
  const had = (c: Clip): number => {
    const at = o.last.indexOf(c.id);
    return at >= 0 ? 1 + o.last.length - at : o.seen.has(clipReel(c.id)) ? 1 : 0;
  };
  type Pick = { c: Clip; had: number; dice: number; /** 同一支影片的第幾段。 */ part: number; /** 這張大卡同樣順位的第幾支。 */ nth: number; card: number };
  const picks: Pick[] = [];
  let card = 0;
  // 沒有短片了，或湊滿不同的大卡：後面的不用再看。
  let fresh = 0;
  for (const x of order) {
    if (!by.size || fresh >= n) break;
    const t = targetsOf(x).find((k) => by.has(k));
    if (!t) continue;
    const mine = by.get(t)!.map((c): Pick => ({ c, had: had(c), dice: o.rand(), part: 0, nth: 0, card })).sort((a, z) => a.had - z.had || a.dice - z.dice);
    mine.forEach((p, i) => {
      const before = mine.slice(0, i).filter((x) => x.had === p.had);
      p.part = before.filter((x) => sameVideo(x.c, p.c)).length;
      p.nth = before.filter((x) => x.part === p.part).length;
    });
    picks.push(...mine);
    by.delete(t);
    card += 1;
    if (!mine[0]!.had) fresh += 1;
  }
  picks.sort((a, z) => a.had - z.had || a.part - z.part || a.nth - z.nth || a.card - z.card);
  return apartVideos(picks.map((p) => p.c)).slice(0, n);
}
/** 還沒準備開場短片時，第一支先放馬上播得出來的：放在串流主機的，沒有就用可以從開頭播的 YouTube。沒看過的排在前面，照順序找到的就是。 */
export const quickFirst = (order: readonly Choice[], early: (x: Choice) => boolean): Choice | undefined => order.find((x) => x.l.media?.type === "mux") ?? order.find(early);

/** 開場已經出現過的系列、品牌：接下來十幾支裡先放別的，不要馬上又是同一個。 */
export function apart<T extends MixItem>(order: readonly T[], clips: readonly Clip[], within = 16): T[] {
  const own = new Set(clips.map((c) => `${c.kind}:${c.target}`));
  const same = (x: T) => own.has(`series:${x.series}`) || x.brands.some((b) => own.has(`brand:${b}`));
  const head = order.slice(0, within);
  return [...head.filter((x) => !same(x)), ...head.filter(same), ...order.slice(within)];
}
