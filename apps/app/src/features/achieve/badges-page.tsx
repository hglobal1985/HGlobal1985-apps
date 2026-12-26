/** 成就：拿到幾枚（不寫總數）、最近的 4 枚、快拿到的、還可以拿的（照種類收合）。按一枚看怎麼得到。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, CardGrid, EmptyState, ErrorView, Fold, MemberOnly, Press, ProgressBar, Screen, Section, SkeletonRows, Text } from "@kit/ui";
import { BADGE_GROUPS, type BadgeGroup, badgeKind, type MyBadge, type MyBadges } from "@shared/walk/badge.ts";
import { BadgeMark } from "./badge-mark.tsx";
import { byLevel, closest, daySay } from "./badges.ts";

export default function BadgesPage() {
  return (
    <Screen title="成就" up="/me" crown>
      <MemberOnly title="登入後就有學習成就" body="看影片、報名、分享，做到了就會拿到徽章。" icon="ribbon">
        <Body />
      </MemberOnly>
    </Screen>
  );
}
function Body() {
  const { data, fail, loading, reload } = useApi<MyBadges>("/badges");
  const [open, setOpen] = useState<MyBadge | null>(null);
  if (loading) return <SkeletonRows count={6} />;
  if (!data) return <ErrorView fail={fail} onRetry={reload} />;
  if (!data.items.length) return <EmptyState icon="ribbon" title="還沒有徽章" body="徽章設定好以後會出現在這裡。" />;
  return (
    <>
      <Got data={data} onOpen={setOpen} />
      <Todo items={data.items} onOpen={setOpen} />
      {open ? <One b={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
function Got({ data, onOpen }: { data: MyBadges; onOpen: (b: MyBadge) => void }) {
  const { sp } = useTheme();
  const [all, setAll] = useStay("badges.all", false);
  const mine = useMemo(() => data.items.filter((b) => b.at).sort((a, b) => b.at!.localeCompare(a.at!)), [data.items]);
  if (!data.got)
    return (
      <Card>
        <Text variant="headline">第一枚徽章在等你</Text>
        <Text tone="muted">看完一支影片、用一次搜尋、分享給朋友，都會拿到。</Text>
      </Card>
    );
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text variant="title" style={{ flex: 1 }}>{`已經拿到 ${data.got} 枚`}</Text>
        {mine.length > data.latest.length ? <Button size="small" variant="ghost" label={all ? "收起來" : "全部展開"} onPress={() => setAll(!all)} /> : null}
      </View>
      <CardGrid min={74} max={8} gap={10} cols={all ? undefined : 4}>
        {(all ? mine : data.latest).map((b) => (
          <Press key={b.id} label={`${b.title}，${daySay(b.at!)}拿到`} onPress={() => onOpen(b)} style={{ alignItems: "center", gap: sp(5) }}>
            <BadgeMark icon={b.icon} level={b.level} size={58} />
            <Text variant="caption" bold center lines={2}>
              {b.title}
            </Text>
          </Press>
        ))}
      </CardGrid>
    </Card>
  );
}
function Todo({ items, onOpen }: { items: MyBadge[]; onOpen: (b: MyBadge) => void }) {
  const [open, setOpen] = useStay<BadgeGroup | "">("badges.open", "");
  const near = useMemo(() => closest(items), [items]);
  const groups = useMemo(() => BADGE_GROUPS.map((g) => ({ ...g, list: byLevel(items.filter((b) => !b.at && b.group === g.key)) })).filter((g) => g.list.length), [items]);
  if (!groups.length) return <EmptyState compact icon="ribbon" title="全部都拿到了" body="有新的徽章會通知你。" />;
  return (
    <>
      {near.length ? (
        <Section title="快拿到了" look="plain" gap={4}>
          <Card gap={0}>
            {near.map((b, i) => (
              <Row key={b.id} b={b} line={i < near.length - 1} onOpen={onOpen} />
            ))}
          </Card>
        </Section>
      ) : null}
      <Section title="還可以拿的" look="plain" gap={4}>
        <Card gap={0}>
          {groups.map((g) => (
            <Fold key={g.key} title={g.label} sub={g.about} open={open === g.key} onOpen={(on) => setOpen(on ? g.key : "")}>
              <View>
                {g.list.map((b, i) => (
                  <Row key={b.id} b={b} line={i < g.list.length - 1} onOpen={onOpen} />
                ))}
              </View>
            </Fold>
          ))}
        </Card>
      </Section>
    </>
  );
}
function Row({ b, line, onOpen }: { b: MyBadge; line: boolean; onOpen: (b: MyBadge) => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <Press squeeze="row" label={`${b.title}，${b.about}`} onPress={() => onOpen(b)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(68), paddingVertical: sp(8), borderBottomWidth: line ? 1 : 0, borderBottomColor: c.border }}>
      <BadgeMark icon={b.icon} level={b.level} got={false} size={46} />
      <View style={{ flex: 1, minWidth: 0, gap: sp(3) }}>
        <Text bold lines={2}>
          {b.title}
        </Text>
        <Text variant="caption" tone="muted" lines={2}>
          {b.about}
        </Text>
        {b.goal > 1 ? <Bar b={b} /> : null}
      </View>
    </Press>
  );
}
function Bar({ b }: { b: MyBadge }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
      <View style={{ flex: 1 }}>
        <ProgressBar value={b.now / b.goal} height={6} label={`${b.title}的進度`} />
      </View>
      <Text variant="tiny" tone="muted">
        {`${b.now} / ${b.goal} ${b.unit}`}
      </Text>
    </View>
  );
}
function One({ b, onClose }: { b: MyBadge; onClose: () => void }) {
  const { sp } = useTheme();
  const what = badgeKind(b.kind)?.target;
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ alignItems: "center", gap: sp(10), paddingVertical: sp(6) }}>
        <BadgeMark icon={b.icon} level={b.level} got={!!b.at} size={112} />
        <Text variant="title" center>
          {b.title}
        </Text>
        <Text tone="muted" center>
          {b.about}
        </Text>
        <Text variant="callout" bold tone={b.at ? "accent" : "muted"}>
          {b.at ? `${daySay(b.at)} 拿到` : `目前 ${b.now} / ${b.goal} ${b.unit}`}
        </Text>
      </View>
      {b.path && !b.at ? <Button fullWidth label={what === "lesson" ? "去看這一支" : what === "course" ? "去上這門課" : "去看這個系列"} href={b.path} /> : null}
    </BottomSheet>
  );
}
