/** 短影音成效：資料與動作（杜杜龍 2026-12-22，規則見 docs/rules/reels-recommend.md「短影音成效」）。樣式只負責長相。 */
import { useMemo, useState } from "react";
import { api, MIN_VIDEO, rate, statView, tagKind, tagName, type ReelStats, type StatLine, type StatNums, type StatPeriod, type StatWho } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { flashText } from "@/ui/flash-notice";

/** 排行榜：每一種怎麼排、右邊寫什麼。pct＝照比例排（至少滑到 5 次才列）；不然照次數。 */
export type Rank = { key: string; label: string; pct?: (n: StatNums) => number; count?: (n: StatNums) => number; say: (n: StatNums) => string; hint: string };
export const RANKS: Rank[] = [
  { key: "skip", label: "最常滑走", pct: (n) => rate(n.skips, n.shows), say: (n) => `${n.skips}／${n.shows} 次`, hint: "出現了，但不到 3 秒就被滑掉（滑走幾次／滑到幾次）" },
  { key: "full", label: "最多人看完", pct: (n) => rate(n.fulls, n.shows), say: (n) => `${n.fulls}／${n.shows} 次`, hint: "看完一整段的比例最高（看完幾次／滑到幾次）" },
  { key: "again", label: "最常重看", pct: (n) => rate(n.agains, n.shows), say: (n) => `${n.agains}／${n.shows} 次`, hint: "看完又再看一輪（重看幾次／滑到幾次）" },
  { key: "open", label: "最常點看完整版", pct: (n) => rate(n.opens, n.shows), say: (n) => `${n.opens}／${n.shows} 次`, hint: "看了短的，還想看完整的（點幾次／滑到幾次）" },
  { key: "like", label: "最多讚", count: (n) => n.likes, say: (n) => `滑到 ${n.shows} 次`, hint: "這段時間按讚的次數" },
  { key: "show", label: "滑到最多次", count: (n) => n.shows, say: (n) => `平均看 ${n.shows ? Math.round(n.secs / n.shows) : 0} 秒`, hint: "最常出現在大家眼前" },
];
export function rankOf(lines: StatLine[], r: Rank): (StatLine & { v: number })[] {
  return lines
    .map((x) => ({ ...x, v: r.pct ? r.pct(x.n) : r.count!(x.n) }))
    .filter((x) => x.v > 0 && (!r.pct || x.n.shows >= MIN_VIDEO))
    .sort((a, b) => b.v - a.v || b.n.shows - a.n.shows);
}

export function useStats() {
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/reels-stats");
  const [days, setDays] = useState<StatPeriod>(7);
  const [who, setWho] = useState<StatWho | "all">("all");
  const [withAdm, setWithAdm] = useState(false);
  const res = useApi<ReelStats>(can ? `/admin/reels-stats?days=${days}` : null);
  // 換期間時先留著上一份，不要整頁閃成空白。
  const [keep, setKeep] = useState<ReelStats | null>(null);
  if (res.data && res.data !== keep) setKeep(res.data);
  const data = res.data ?? keep;
  const view = useMemo(() => (data ? statView(data, who, withAdm, (t) => (tagKind(t) === "brand" ? (data.brands[t] ?? "") : tagName(t))) : null), [data, who, withAdm]);
  /** 這次在頁面上改過的：影片 → 0.3 少出現、0 不要出現。 */
  const [weights, setWeights] = useState<Record<string, number>>({});
  const weigh = async (id: string, w: 0 | 0.3 | 1) => {
    const old = weights[id];
    setWeights((x) => ({ ...x, [id]: w }));
    try {
      await api("POST", "/admin/reels-stats/weight", { id, w });
      flashText(w === 0 ? "以後不會再出現在短影音" : w === 1 ? "恢復平常了" : "以後會少出現");
    } catch (e) {
      setWeights((x) => ({ ...x, [id]: old ?? 1 }));
      flashText((e as Error).message);
    }
  };
  const [busy, setBusy] = useState(false);
  const answer = async (key: string, yes: boolean) => {
    setBusy(true);
    try {
      await api("POST", "/admin/reels-stats/tip", { key, yes, days });
      flashText(yes ? "改好了，下一次打開短影音就照新的" : "好，不再提這一項");
      res.reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { can, loading: !data, error: data ? null : res.error, reload: res.reload, since: data?.since ?? null, starts: data?.starts ?? [], videos: data?.videos ?? [], days, setDays, who, setWho, withAdm, setWithAdm, view, weights, weigh, answer, busy };
}
export type Stats = ReturnType<typeof useStats> & { view: NonNullable<ReturnType<typeof useStats>["view"]> };
