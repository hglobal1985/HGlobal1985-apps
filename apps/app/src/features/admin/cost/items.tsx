/** 每一種服務用掉幾成；要注意的放上面，其他收起來。 */
import { View } from "react-native";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Card, Fold, Icon, Press, ProgressBar, Section, Text } from "@kit/ui";
import { amountText, costHot, type CostItem, type DbSize, DB_MAX_GB, twdText } from "@shared/cost.ts";

const pct = (n: number): string => (n > 0 && n < 0.01 ? "不到 1%" : `${Math.round(n * 100)}%`);
export function Items({ list }: { list: CostItem[] }) {
  const hot = list.filter(costHot);
  const rest = list.filter((i) => !costHot(i));
  return (
    <Section title="用了多少" look="plain">
      <Card gap={0}>
        {hot.length ? (
          hot.map((i, n) => <Row key={i.id} i={i} line={n < hot.length - 1} />)
        ) : (
          <Text variant="callout" tone="muted">
            每一種都還在免費額度裡{rest[0]?.share ? `，用最多的是${rest[0].name}（${pct(rest[0].share)}）` : ""}。
          </Text>
        )}
      </Card>
      {rest.length ? (
        <Fold title={hot.length ? "其他都在免費額度裡" : "看每一種"} count={rest.length}>
          {rest.map((i, n) => (
            <Row key={i.id} i={i} line={n < rest.length - 1} />
          ))}
        </Fold>
      ) : null}
    </Section>
  );
}
export function Others({ list }: { list: CostItem[] }) {
  return (
    <Section title="不在 Cloudflare 帳單上的" look="plain">
      <Card gap={0}>
        {list.map((i, n) => (
          <Row key={i.id} i={i} line={n < list.length - 1} />
        ))}
      </Card>
    </Section>
  );
}
function Row({ i, line }: { i: CostItem; line: boolean }) {
  const { c, sp } = useTheme();
  const over = i.usd > 0 || i.share >= 1;
  const near = !over && i.share >= 0.8;
  const body = (
    <View style={{ gap: sp(6), paddingVertical: sp(12), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        {over || near ? <Icon name="alert-circle" size={20} color={over && i.usd >= 1 ? c.danger : c.warning} label={over ? "超過免費額度" : "快用完了"} /> : null}
        <Text bold style={{ flex: 1 }}>
          {i.name}
        </Text>
        <Text bold tone={over ? undefined : "muted"}>
          {i.unknown ? "查不到" : i.usd > 0 ? `多花 ${twdText(i.usd)}` : pct(i.share)}
        </Text>
        {i.link ? <Icon name="chevron-forward" size={16} color={c.textMuted} /> : null}
      </View>
      {i.unknown ? null : <ProgressBar value={i.share} label={`${i.name}用掉 ${pct(i.share)}`} color={over || near ? c.warning : c.success} />}
      <Text variant="caption" tone="muted">
        {i.unknown ? "Cloudflare 現在不給看這一項" : `${i.period}用了 ${amountText(i.used)}，免費到 ${amountText(i.included)} ${i.unit}`}
        {i.note ? `。${i.note}` : ""}
      </Text>
    </View>
  );
  return i.link ? (
    <Press squeeze="row" label={`${i.name}，看設定`} onPress={() => go(i.link!)}>
      {body}
    </Press>
  ) : (
    body
  );
}
export function Databases({ list }: { list: DbSize[] }) {
  const { sp } = useTheme();
  const known = list.filter((d) => d.gb !== null);
  if (!known.length) return null;
  return (
    <Section title="資料庫多大" look="plain">
      <Card gap={14}>
        {known.map((d) => (
          <View key={d.name} style={{ gap: sp(6) }}>
            <View style={{ flexDirection: "row", gap: sp(8) }}>
              <Text variant="callout" bold style={{ flex: 1 }}>
                {d.label}
              </Text>
              <Text variant="callout" tone="muted">
                {amountText(d.gb!)} GB
              </Text>
            </View>
            <ProgressBar value={d.gb! / DB_MAX_GB} label={`${d.label}用掉幾成`} />
          </View>
        ))}
        <Text variant="caption" tone="muted">
          一個資料庫最大 {DB_MAX_GB} GB，用到八成時會通知你一次。
        </Text>
      </Card>
    </Section>
  );
}
