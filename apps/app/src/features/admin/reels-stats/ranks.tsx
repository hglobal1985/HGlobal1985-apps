/** 影片排行：六種看法，「最常滑走」永遠第一個；每一支可以直接按「少出現」「不要出現」。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, Chips, EmptyState, flashText, Img, Press, Section, Text, undoBar, type UndoInfo } from "@kit/ui";
import { type RankKey, RANKS, rateOf, type ReelStatsPage, type StatLine } from "@shared/reel-stats.ts";
import { numText } from "@shared/stats.ts";
import { REELS_STATS } from "./part.ts";

const STEP = 5;
/** path＝這一頁的資料網址（改完先改畫面用）。 */
export function Ranks({ p, path }: { p: ReelStatsPage; path: string }) {
  const { sp } = useTheme();
  const [key, setKey] = useState<RankKey>("skip");
  const [show, setShow] = useState(STEP);
  const rank = RANKS.find((r) => r.key === key)!;
  const list = p.ranks[key];
  const weigh = async (id: string, w: number) => {
    const set = (v: number | undefined) => (old: ReelStatsPage) => ({ ...old, tune: { ...old.tune, [id]: v ?? 1 } });
    try {
      const { undo } = await mutate<ReelStatsPage, { undo: UndoInfo }>(path, set(w), () => api("POST", `${REELS_STATS}/weight`, { id, w }));
      undoBar(undo, () => void mutate<ReelStatsPage>(path, set(p.tune[id]), async () => undefined));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <Section title="影片排行" look="plain">
      <Chips options={RANKS.map((r) => ({ key: r.key, label: r.label }))} value={key} onChange={(k) => (setKey(k), setShow(STEP))} />
      <Card gap={0}>
        <Text variant="caption" tone="muted">
          {rank.hint}
          {rank.pct ? "；滑到 5 次以上才列" : ""}
        </Text>
        {list.length ? (
          list.slice(0, show).map((x, i) => <Row key={x.video.id} x={x} nth={i + 1} rank={rank} w={p.tune[x.video.id] ?? 1} weigh={weigh} line={i < Math.min(show, list.length) - 1} />)
        ) : (
          <EmptyState compact icon="ph-film-slate-fill" title="這段時間還沒有" />
        )}
        {show < list.length ? (
          <View style={{ paddingTop: sp(8) }}>
            <Button variant="ghost" label={`再看 ${Math.min(10, list.length - show)} 支`} onPress={() => setShow(show + 10)} />
          </View>
        ) : null}
      </Card>
    </Section>
  );
}
function Row({ x, nth, rank, w, weigh, line }: { x: StatLine; nth: number; rank: (typeof RANKS)[number]; w: number; weigh: (id: string, w: number) => Promise<void>; line: boolean }) {
  const { c, sz, sp, big } = useTheme();
  const { video: v, n } = x;
  const times = n[rank.num];
  const under = rank.pct ? `${numText(times)}／${numText(n.shows)} 次` : rank.key === "like" ? `滑到 ${numText(n.shows)} 次` : `平均看 ${Math.round(n.secs / Math.max(1, n.shows))} 秒`;
  // 字放很大時，片名自己一行、按鈕可以換行：手機上才不會超出畫面。
  const names = (
    <View style={{ ...(big ? { width: "100%" } : { flex: 1, minWidth: 0 }), gap: 2 }}>
      <Text variant="callout" bold lines={2}>
        {v.title}
      </Text>
      <Text variant="caption" tone="muted" lines={1}>
        {[v.clip ? "開場短影音" : "", v.course].filter(Boolean).join("・")}
      </Text>
    </View>
  );
  const buttons = { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(10), paddingLeft: big ? 0 : sz(20) + sp(10) } as const;
  return (
    <View style={{ gap: sp(8), paddingVertical: sp(12), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <Press squeeze="row" role="link" label={`${v.title}，打開來看`} onPress={() => go(v.path)} style={{ flexDirection: "row", flexWrap: big ? "wrap" : "nowrap", alignItems: "center", gap: sp(10) }}>
        <Text variant="callout" bold tone="muted" center style={{ minWidth: sz(20) }}>
          {nth}
        </Text>
        <View style={{ width: sz(96) }}>
          <Img src={v.pic} w={sz(96)} ratio={16 / 9} radius={10} />
        </View>
        {big ? null : names}
        <View style={{ alignItems: "flex-end", marginLeft: "auto" }}>
          <Text variant="title" tone={rank.key === "skip" ? "danger" : undefined}>
            {rank.pct ? `${rateOf(n, rank.num)}%` : numText(times)}
          </Text>
          <Text variant="caption" tone="muted">
            {under}
          </Text>
        </View>
        {big ? names : null}
      </Press>
      {v.clip ? null : w === 1 ? (
        <View style={buttons}>
          <Button size="small" variant="secondary" label="少出現" onPress={() => void weigh(v.id, 0.5)} />
          <Button size="small" variant="danger" label="不要出現" onPress={() => void weigh(v.id, 0)} />
        </View>
      ) : (
        <View style={buttons}>
          <Text variant="callout" bold tone="accent">
            {w === 0 ? "已經不會出現" : w < 1 ? "已經少出現" : "已經多出現"}
          </Text>
          <Button size="small" variant="ghost" label="改回平常" onPress={() => void weigh(v.id, 1)} />
        </View>
      )}
    </View>
  );
}
