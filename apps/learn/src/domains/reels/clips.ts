/**
 * 開場短影音：每一張大卡（系列、品牌）事先剪好的幾支 50 秒短片，放在自己的主機。
 * 剛打開的前幾支一定用它：YouTube 第一次要等好幾秒才動，自己的短片一秒多就開始播。
 * 資料表 clips 由「4 編」的後台寫；改過要 bump("reels")。
 */
import type { MixItem } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";
import type { Choice } from "./pool.ts";

export type Clip = { id: string; kind: "series" | "brand"; target: string; title: string; file: string; cover: string | null; seconds: number; w: number; h: number };
/** `clip:編號`：行為紀錄、看過沒有都用這個名字，和教材編號分得開。 */
export const clipReel = (id: string): string => `clip:${id}`;
export const clipsOf = (b: Base): Promise<Clip[]> =>
  b.snapshot("clips", ["reels"], async () =>
    (await rows<Omit<Clip, "target" | "file" | "cover" | "w" | "h"> & { target_id: string; file_key: string; cover_key: string | null; width: number; height: number }>(b.db, "SELECT id, kind, target_id, title, file_key, cover_key, seconds, width, height FROM clips WHERE hidden = 0 ORDER BY kind, target_id, pos")).map((r) => ({
      id: r.id, kind: r.kind, target: r.target_id, title: r.title, file: r.file_key, cover: r.cover_key, seconds: r.seconds, w: r.width, h: r.height,
    })),
  );

const targetsOf = (x: Choice): string[] => [...(x.series ? [`series:${x.series}`] : []), ...x.brands.map((id) => `brand:${id}`), ...(x.l.block?.brands ?? []).map((b) => `brand:${b.id}`)];
/**
 * 挑開場的幾支：順著這個人的推薦順序往下找，他會看到的大卡、每張最多一支，所以比例和後面的推薦一樣。
 * 同一張大卡裡隨機挑；最近看過的、上次開場用過的（last）先不要。
 * 他看得到的大卡不夠挑（訪客、剛開始剪的時候）：同一張再挑沒看過的，前幾支才不會輪到還要等的 YouTube。
 */
export function pickClips(all: readonly Clip[], order: readonly Choice[], n: number, o: { rand: () => number; seen: ReadonlySet<string>; last: ReadonlySet<string> }): Clip[] {
  const by = new Map<string, Clip[]>();
  for (const c of all) by.set(`${c.kind}:${c.target}`, [...(by.get(`${c.kind}:${c.target}`) ?? []), c]);
  const out: Clip[] = [];
  const later: Clip[] = [];
  const used = new Set<string>();
  for (const x of order) {
    if (out.length >= n || !by.size) break;
    for (const t of targetsOf(x)) {
      const list = by.get(t);
      if (!list || used.has(t)) continue;
      used.add(t);
      const fresh = list.filter((c) => !o.last.has(c.id) && !o.seen.has(clipReel(c.id)));
      const one = (fresh.length ? fresh : list)[Math.floor(o.rand() * (fresh.length || list.length))]!;
      // 這張大卡的每一支他最近都看過了：先看看別張有沒有新的。
      (fresh.length ? out : later).push(one);
      break;
    }
  }
  const more = [...used].flatMap((t) => by.get(t)!.filter((c) => !out.includes(c) && !o.last.has(c.id) && !o.seen.has(clipReel(c.id))));
  return [...out, ...more, ...later].slice(0, n);
}
/** 還沒準備開場短片時：先用放在串流主機的影片頂第一支，也比 YouTube 快。 */
export const quickFirst = (order: readonly Choice[]): Choice | undefined => order.find((x) => x.l.media?.type === "mux");

/** 開場已經出現過的系列、品牌：接下來十幾支裡先放別的，不要馬上又是同一個。 */
export function apart<T extends MixItem>(order: readonly T[], clips: readonly Clip[], within = 16): T[] {
  const own = new Set(clips.map((c) => `${c.kind}:${c.target}`));
  const same = (x: T) => own.has(`series:${x.series}`) || x.brands.some((b) => own.has(`brand:${b}`));
  const head = order.slice(0, within);
  return [...head.filter((x) => !same(x)), ...head.filter(same), ...order.slice(within)];
}
