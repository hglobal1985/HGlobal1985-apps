/** 發布以前就看得到結果：會改幾位、哪幾位不改和原因、會跟著一起變的。按一列看是哪幾位。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Card, ErrorLine, Icon, type IconName, Press, Text } from "@kit/ui";
import type { BulkPlan, BulkWhy } from "@shared/bulk.ts";
import { namesSay } from "./plan.ts";

export function Summary({ plan, hq, busy, fail, onRetry }: { plan: BulkPlan | null; /** 總部才看得到「會員資料的紀錄」。 */ hq: boolean; busy: boolean; fail: string | null; onRetry: () => void }) {
  const { sp } = useTheme();
  if (fail) return <ErrorLine message={fail} onRetry={onRetry} />;
  return (
    <Card gap={10}>
      <Text variant="headline" role="heading">
        發布以後
      </Text>
      {!plan ? (
        <Text tone="muted">{busy ? "正在看會改到哪幾位…" : "選好要改的欄位，這裡會寫出會改幾位、哪幾位不改和原因。"}</Text>
      ) : (
        <View style={{ gap: sp(4) }} role="status">
          <Text bold>{plan.ids.length ? `會改 ${plan.ids.length} 位` : "沒有人會改到"}</Text>
          {plan.ids.length ? (
            <Text variant="callout" tone="muted">
              {plan.fields.map((f) => `${f.label} ${f.n} 位`).join("・")}
            </Text>
          ) : null}
          {plan.skip.map((x) => <Line key={`s${x.why}`} icon="ph-minus-circle-bold" say={`${x.n} 位不改：${x.why}`} x={x} />)}
          {plan.part.map((x) => <Line key={`p${x.label}${x.why}`} icon="ph-minus-circle-bold" say={`${x.n} 位的${x.label}不改：${x.why}`} x={x} />)}
          {plan.also.map((x) => <Line key={`a${x.why}`} icon="ph-arrows-clockwise-bold" say={`${x.n} 位${x.why}`} x={x} />)}
        </View>
      )}
      <Text variant="caption" tone="muted">
        按發布馬上生效，不用審核，也不會通知他們。五秒內可以復原{hq ? "；之後在「會員資料的紀錄」可以整批退回，或到每一位的頁單獨退回" : ""}。
      </Text>
    </Card>
  );
}
function Line({ icon, say, x }: { icon: IconName; say: string; x: BulkWhy }) {
  const { c, sz, sp } = useTheme();
  const [all, setAll] = useState(false);
  const names = namesSay(x, all ? x.people.length : 3);
  const more = x.people.length > 3;
  return (
    <Press disabled={!more} aria-expanded={more ? all : undefined} squeeze="row" onPress={() => setAll(!all)} style={{ flexDirection: "row", gap: sp(8), paddingVertical: sp(6), minHeight: more ? sz(44) : undefined }}>
      <View style={{ paddingTop: 3 }}>
        <Icon name={icon} size={18} color={c.textMuted} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="callout">{say}</Text>
        {names ? (
          <Text variant="callout" tone="muted">
            {names}
          </Text>
        ) : null}
      </View>
      {more ? <Icon name={all ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} /> : null}
    </Press>
  );
}
