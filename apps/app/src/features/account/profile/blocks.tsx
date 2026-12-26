/** 基本資料的一塊一塊（安麗、學歷、聯絡…）：看得到填了什麼、哪些還沒填、哪些公開，按哪一列就改哪一列。自己的頁和後台共用。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { FormBlock, Icon, type IconName, Pill, Press, Text } from "@kit/ui";
import type { FormView, ProfileView } from "@shared/id-api.ts";
import { LifeChartView } from "../life-chart.tsx";
import { useWhose } from "../whose.tsx";
import { type Row, rowsOf } from "./rows.ts";

const EXTRA: Record<string, (p: ProfileView, form: FormView, other: boolean) => { key: string; label: string; text: string | null; need?: boolean }[]> = {
  amway: (p, form, other) => [
    { key: "who", label: other ? "他是" : "我是", text: form.identities.find((x) => x.value === p.identity)?.label ?? null, need: !p.identity },
    ...(p.identity === "non_amway"
      ? []
      : [
          { key: "member_number", label: "會員編號", text: p.numbers.map((n) => (n.country === "TW" ? n.number : `${n.country}${n.number}`)).join("、") || (p.numberUnknown ? "還不知道，先用系統給的" : null) },
          { key: "couple", label: "夫妻", text: p.couple ? `${p.couple.name}（${p.couple.mode === "shared" ? "獎銜一起用" : "獎銜各自用"}）` : null },
        ]),
  ],
};
type Props = { group: string; title: string; profile: ProfileView; form: FormView; onOpen: (key: string) => void; /** 這幾欄能不能改；不能改的只能看。沒給＝都能改。 */ can?: (keys: readonly string[]) => boolean; /** 這幾列不放。 */ skip?: readonly string[] };
export function Block({ group, title, profile, form, onOpen, can, skip = [] }: Props) {
  const whose = useWhose();
  const extra = (EXTRA[group]?.(profile, form, !!whose.name) ?? []).filter((x) => !skip.includes(x.key));
  const list = rowsOf(form, profile, group);
  const life = group === "birthday" ? profile.life : null;
  if (!extra.length && !list.length) return null;
  const all = [...extra.map((x) => ({ waiting: null, shown: null, need: false, keys: [x.key], ...x })), ...list];
  return (
    <FormBlock title={title}>
      <View>
        {all.map((r, i) => (
          <OneRow key={r.key} row={r} line={i < all.length - 1} onPress={!can || can(r.keys) ? () => onOpen(r.key) : undefined} />
        ))}
      </View>
      {life?.chart ? <LifeChartView chart={life.chart} legend /> : null}
    </FormBlock>
  );
}
const EYE: Record<"some" | "none", { icon: IconName; say: string }> = { some: { icon: "eye-outline", say: "一部分公開" }, none: { icon: "eye-off-outline", say: "只有自己看得到" } };
/** 一列：上面小字是欄位名，下面是填的內容。沒公開的右邊有一個閉眼。 */
function OneRow({ row, line, onPress }: { row: Pick<Row, "label" | "text" | "waiting" | "need" | "shown">; line: boolean; onPress?: () => void }) {
  const { c, sz, sp } = useTheme();
  const eye = row.text && row.shown && row.shown !== "all" ? EYE[row.shown] : null;
  return (
    <Press squeeze="row" onPress={onPress} disabled={!onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(60), paddingVertical: sp(8), borderBottomWidth: line ? 1 : 0, borderBottomColor: c.border }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="callout" tone="muted">
          {row.label}
        </Text>
        <Text bold={!!row.text} tone={row.text ? "accent" : row.need ? "danger" : "muted"} lines={3}>
          {row.text ?? (row.need && onPress ? "還沒填，要填" : "還沒填")}
        </Text>
        {row.waiting ? <Pill tone="warning" icon="time-outline" label={`想改成「${row.waiting}」，等人確認`} /> : null}
      </View>
      {eye ? <Icon name={eye.icon} label={eye.say} size={20} color={c.textMuted} /> : null}
      {onPress ? <Icon name="chevron-forward" size={20} color={c.textMuted} /> : null}
    </Press>
  );
}
