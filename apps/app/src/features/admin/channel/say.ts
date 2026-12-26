/** Line雲端頻道怎麼排：四個大方向、幾種現成的配法、細的數字怎麼說（純計算，測試在 tests/admin-talk.test.ts）。 */
import { CHANNEL_TUNE, type ChannelTune } from "@shared/locker.ts";

export type Dial = "wFresh" | "wPop" | "wPersonal" | "wKindMix";
export const DIALS: { key: Dial; label: string; say: (v: ChannelTune) => string }[] = [
  { key: "wFresh", label: "新的", say: (v) => `剛傳上來的在前面；${v.freshHalfDays} 天前的分數剩一半` },
  { key: "wPop", label: "熱門的", say: () => "讚多、看的人多的在前面" },
  { key: "wPersonal", label: "他喜歡的", say: () => "他按過讚、加進清單、停下來看的那些人和種類" },
  { key: "wKindMix", label: "比較少的種類", say: () => "照片很多、影片很少的時候，影片往前排" },
];
/** 現成的配法：只動那四個大方向，其他的數字不變。 */
export const PRESETS: { key: string; label: string; set: Pick<ChannelTune, Dial> }[] = [
  { key: "even", label: "原本的配法", set: { wFresh: CHANNEL_TUNE.wFresh, wPop: CHANNEL_TUNE.wPop, wPersonal: CHANNEL_TUNE.wPersonal, wKindMix: CHANNEL_TUNE.wKindMix } },
  { key: "new", label: "新的優先", set: { wFresh: 8, wPop: 0.5, wPersonal: 0.5, wKindMix: 0.5 } },
  { key: "hot", label: "熱門優先", set: { wFresh: 1, wPop: 3, wPersonal: 0.5, wKindMix: 0.5 } },
  { key: "mine", label: "照喜好", set: { wFresh: 1.5, wPop: 0.5, wPersonal: 4, wKindMix: 0.5 } },
];
export const presetOf = (v: ChannelTune): string | null => PRESETS.find((p) => DIALS.every((d) => p.set[d.key] === v[d.key]))?.key ?? null;
/** 細的數字：一個一列。 */
export type Fine = { key: keyof ChannelTune; label: string; hint?: string; min: number; max: number; step?: number; unit?: string; say?: (n: number) => string };
export const MIX: Fine[] = [
  { key: "maxSameOwner", label: "同一個人最多連續幾個", min: 1, max: 10, unit: "個" },
  { key: "maxSameKind", label: "同一種最多連續幾個", hint: "影片、照片、文件、連結各算一種", min: 1, max: 10, unit: "個" },
  { key: "explorePct", label: "隨機換成別的", hint: "免得一直看到同一種", min: 0, max: 50, step: 5, say: (n) => (n ? `每 100 個換 ${n} 個` : "不換") },
  { key: "seenHours", label: "看過的，多久內排到最後", min: 0, max: 720, step: 12, say: (n) => (n ? (n % 24 ? `${n} 小時` : `${n / 24} 天`) : "不管看過沒") },
  { key: "pageSize", label: "一次載入幾個", min: 6, max: 30, step: 2, unit: "個" },
];
export const FINE: Fine[] = [
  { key: "wLike", label: "按讚", hint: "算喜歡幾分", min: 0, max: 20, step: 0.5, unit: "分" },
  { key: "wSave", label: "加進清單", min: 0, max: 20, step: 0.5, unit: "分" },
  { key: "wDwell", label: "停下來看", hint: "看滿就是滿分", min: 0, max: 20, step: 0.5, unit: "分" },
  { key: "wSkip", label: "很快滑過去，扣", min: 0, max: 20, step: 0.5, unit: "分" },
  { key: "dwellSec", label: "停幾秒才算有在看", min: 1, max: 60, unit: "秒" },
  { key: "fullSec", label: "停幾秒算看滿", min: 2, max: 300, step: 5, unit: "秒" },
  { key: "skipSec", label: "不到幾秒算滑過去", min: 0, max: 10, step: 0.5, unit: "秒" },
  { key: "halfLifeDays", label: "喜好過多久剩一半", min: 1, max: 365, step: 5, unit: "天" },
  { key: "freshHalfDays", label: "新的過多久剩一半", min: 0.5, max: 90, step: 0.5, unit: "天" },
];
/** 改了以後，每一個和現在比往前（正）還是往後（負）幾個；null＝本來不在前面。 */
export function moves(now: readonly string[], next: readonly string[]): (number | null)[] {
  const at = new Map(now.map((id, i) => [id, i]));
  return next.map((id, i) => (at.has(id) ? at.get(id)! - i : null));
}
