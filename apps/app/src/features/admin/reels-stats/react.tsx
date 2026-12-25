/** 每一種內容、每一個標籤的反應；看到第幾秒就滑走；設定的比例和真的出現的。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Card, Chips, EmptyState, Section, SegmentTabs, Text } from "@kit/ui";
import type { ReelStatsPage, StatBar } from "@shared/reel-stats.ts";
import { numText } from "@shared/stats.ts";
import { Meters } from "../parts/meters.tsx";
import { ENOUGH } from "./part.ts";

type By = "full" | "skip";
const BY = [{ key: "full" as const, label: "看完一整段" }, { key: "skip" as const, label: "3 秒內滑走" }];
/** 顏色和「三種身分看得到什麼」設的一樣。 */
const dot = (color: string, size: number) => <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: color }} />;
const sorted = (list: readonly StatBar[], by: By) => [...list].sort((a, b) => b[by] - a[by] || b.n.shows - a.n.shows);
export function Topics({ p }: { p: ReelStatsPage }) {
  const { sz } = useTheme();
  const [by, setBy] = useState<By>("full");
  if (!p.bars.length) return null;
  return (
    <Section title="每一種內容的反應" look="plain">
      <SegmentTabs options={BY} value={by} onChange={setBy} />
      <Card gap={0}>
        <Meters max={100} list={sorted(p.bars, by).map((b) => ({ key: b.key, label: b.name, v: b[by], say: `${b[by]}%`, sub: `滑到 ${numText(b.n.shows)} 次${b.n.shows < ENOUGH ? "，次數還少" : ""}`, lead: dot(b.color, sz(16)), color: b.color }))} />
      </Card>
    </Section>
  );
}
export function Leave({ p }: { p: ReelStatsPage }) {
  const { c } = useTheme();
  const all = Math.max(1, p.total.shows);
  if (!p.total.shows) return null;
  return (
    <Section title="看到第幾秒就滑走" look="plain">
      <Card gap={0}>
        <Text variant="caption" tone="muted">
          每滑 100 支，大約有幾支在這時候離開
        </Text>
        <Meters max={100} list={p.leave.map((x, i) => ({ key: x.label, label: x.label, v: (x.n / all) * 100, say: `${Math.round((x.n / all) * 100)} 支`, color: i === 0 ? c.danger : undefined }))} />
      </Card>
    </Section>
  );
}
const FIRST = 8;
export function Tags({ p }: { p: ReelStatsPage }) {
  const { c, sp } = useTheme();
  const [by, setBy] = useState<By>("skip");
  const [more, setMore] = useState(false);
  const list = sorted(p.tags, by);
  return (
    <Section title="標籤排行" look="plain">
      <Chips options={[{ key: "skip" as const, label: "最常滑走" }, { key: "full" as const, label: "最多人看完" }]} value={by} onChange={(k) => (setBy(k), setMore(false))} />
      <Card gap={0}>
        <Text variant="caption" tone="muted">
          品牌、分類、系列、關鍵字一起比；滑到 {ENOUGH} 次以上才列
        </Text>
        {list.length ? <Meters max={100} list={list.slice(0, more ? 40 : FIRST).map((b) => ({ key: b.key, label: b.name, v: b[by], say: `${b[by]}%`, sub: `滑到 ${numText(b.n.shows)} 次`, color: by === "skip" ? c.danger : undefined }))} /> : <EmptyState compact icon="ph-tag-fill" title="次數還不夠多" />}
        {list.length > FIRST ? (
          <View style={{ paddingTop: sp(8) }}>
            <Button variant="ghost" label={more ? "收起來" : `看前 ${Math.min(40, list.length)} 個`} onPress={() => setMore(!more)} />
          </View>
        ) : null}
      </Card>
    </Section>
  );
}
/** 選了一種身分才有：每 100 支，設定的幾支、真的出現幾支。 */
export function Mix({ p }: { p: ReelStatsPage }) {
  const { c, sz, sp } = useTheme();
  return (
    <Section title="設定的，和真的出現的" look="plain">
      <Card gap={0}>
        {p.mix ? (
          <>
            <View style={{ flexDirection: "row", gap: sp(8), paddingBottom: sp(6) }}>
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                每滑 100 支
              </Text>
              {["設定", "真的出現"].map((t) => (
                <Text key={t} variant="caption" tone="muted" style={{ width: sz(72), textAlign: "right" }}>
                  {t}
                </Text>
              ))}
            </View>
            {p.mix.map((m, i) => (
              <View key={m.id} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), paddingVertical: sp(10), borderTopWidth: i ? 1 : 0, borderColor: c.border }}>
                {dot(m.color, sz(16))}
                <Text variant="callout" bold style={{ flex: 1 }}>
                  {m.name}
                </Text>
                <Text variant="callout" style={{ width: sz(72), textAlign: "right" }}>
                  {m.want} 支
                </Text>
                <Text variant="callout" bold tone={Math.abs(m.want - m.got) >= 10 ? "warning" : undefined} style={{ width: sz(72), textAlign: "right" }}>
                  {m.got} 支
                </Text>
              </View>
            ))}
          </>
        ) : (
          <Text variant="callout" tone="muted">
            在最上面選一種身分，就能比較；那種身分滑到 {ENOUGH} 次以上才算。
          </Text>
        )}
      </Card>
    </Section>
  );
}
