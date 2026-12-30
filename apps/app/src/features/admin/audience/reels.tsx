/** 短影音多推什麼：滑 100 支大約看到各幾支。每一種可以調多調少，也可以直接說一句話。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useFlag } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, FormBlock, Icon, lazyPart, Pill, Press, Text } from "@kit/ui";
import { reelPlan, whyNone } from "@shared/audience.ts";
import { WATCH_LABEL } from "@shared/member.ts";
import { TOPIC_STEPS, type TopicRow, type TopicWant } from "@shared/topics.ts";
import type { Part } from "./part.ts";
import { Say } from "./say.tsx";

const StepSheet = lazyPart(() => import("./step-sheet"));
const TrySheet = lazyPart(() => import("./try-sheet"));

/** 現在設成什麼：平常、多一半、固定 10 支…。 */
export function wantText(w: TopicWant | undefined): string {
  if (!w) return "平常";
  if ("n" in w) return w.n ? `固定 ${w.n} 支` : "不出現";
  return TOPIC_STEPS.find((s) => s.x === w.x)?.label ?? `${w.x} 倍`;
}
export function Reels({ dirty, ...p }: Part & { dirty: boolean }) {
  const { sp } = useTheme();
  const say = useFlag("say");
  const [open, setOpen] = useState<string | null>(null);
  const [slide, setSlide] = useState(false);
  const plan = useMemo(() => reelPlan(p.book, p.doc, p.kind), [p.book, p.doc, p.kind]);
  const rows = plan.rows.filter((r) => r.videos || r.set || r.group.id !== "oth");
  return (
    <>
      <FormBlock title={`${WATCH_LABEL[p.kind]}滑 100 支，大約看到`} hint="一格就是一支。只會從他看得到的課裡面挑。">
        <Grid rows={rows} onPick={setOpen} />
        <View>
          {rows.map((r) => (
            <Row key={r.group.id} r={r} want={p.doc.topics.set[p.kind][r.group.id]} why={r.n ? "" : whyNone(p.book, p.doc, p.kind, r.group.id)} onPress={() => setOpen(r.group.id)} />
          ))}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          <Button size="small" variant="secondary" icon="phone-portrait-outline" label="試滑看看" onPress={() => setSlide(true)} />
          <Button size="small" variant="secondary" icon="refresh" label="全部回到平常" disabled={!Object.keys(p.doc.topics.set[p.kind]).length} onPress={() => p.edit((d) => ({ ...d, topics: { ...d.topics, set: { ...d.topics.set, [p.kind]: {} } } }))} />
        </View>
      </FormBlock>
      {say ? <Say {...p} dirty={dirty} /> : null}
      {open ? <StepSheet {...p} id={open} onClose={() => setOpen(null)} /> : null}
      {slide ? <TrySheet {...p} onClose={() => setSlide(false)} /> : null}
    </>
  );
}
/** 100 個小格子，按哪一色就調哪一色。 */
function Grid({ rows, onPick }: { rows: TopicRow[]; onPick: (id: string) => void }) {
  const cells = rows.flatMap((r) => Array.from({ length: r.n }, () => r.group));
  const { c } = useTheme();
  return (
    <View role="img" aria-label={rows.map((r) => `${r.group.name} ${r.n} 支`).join("、")} style={{ flexDirection: "row", flexWrap: "wrap", margin: -1.5 }}>
      {Array.from({ length: 100 }, (_, i) => {
        const g = cells[i];
        return (
          <View key={i} style={{ width: "5%", padding: 1.5 }}>
            <Press squeeze="none" sound={false} tabIndex={-1} aria-hidden onPress={() => g && onPick(g.id)} style={{ aspectRatio: 1, borderRadius: 4, backgroundColor: g?.color ?? c.surfaceMuted }} />
          </View>
        );
      })}
    </View>
  );
}
function Row({ r, want, why, onPress }: { r: TopicRow; want: TopicWant | undefined; why: string; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  const gap = r.n - r.base;
  return (
    <Press squeeze="row" onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(60), paddingVertical: sp(6), opacity: r.n ? 1 : 0.62 }}>
      <View style={{ width: sz(18), height: sz(18), borderRadius: 6, backgroundColor: r.group.color }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold lines={1}>
          {r.group.name}
        </Text>
        <Text variant="caption" tone="muted" lines={2}>
          {why || (gap ? `平常 ${r.base} 支，${gap > 0 ? "多" : "少"} ${Math.abs(gap)} 支` : `可以挑的有 ${r.videos} 支影片`)}
        </Text>
      </View>
      <View>
        <Pill tone={r.off ? "danger" : want ? "accent" : "muted"} label={wantText(want)} />
      </View>
      <Text variant="title" style={{ width: sz(52), textAlign: "right" }}>
        {r.n}
        <Text variant="caption" tone="muted">
          {" "}
          支
        </Text>
      </Text>
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Press>
  );
}
