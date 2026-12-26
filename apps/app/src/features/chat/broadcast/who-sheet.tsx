/** 給誰：一類一張面板，可以搜尋、勾好幾個；獎銜多一個「以上」。同一類＝符合其中一個，不同類＝每一類都要符合。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, Field, Icon, Press, Text } from "@kit/ui";
import { BC_ANY, BC_FILTER_LABEL, BC_MAX, type BcFilterKey, type BcOptions } from "@shared/chat.ts";
import { norm } from "@shared/text.ts";

type Props = { which: BcFilterKey; options: BcOptions; value: readonly string[]; onChange: (ids: string[]) => void; onClose: () => void };
export function WhoSheet({ which, options, value, onChange, onClose }: Props) {
  const { c, sp } = useTheme();
  const [text, setText] = useState("");
  // 中心照人數排：人多的最常選。獎銜照高低、年份照新舊，伺服器已經排好。
  const all = which === "units" ? [...options.units].sort((a, z) => z.n - a.n) : options[which];
  const list = all.filter((o) => norm(o.label).includes(norm(text)));
  const flip = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value.filter((x) => id === BC_ANY || x !== BC_ANY), id].slice(-BC_MAX.picks));
  const row = (id: string, label: string, n: number | null, i = -1) => {
    const on = value.includes(id);
    return (
      <View key={id} style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: c.border }}>
        <Press squeeze="row" role="checkbox" aria-checked={on} label={n === null ? label : `${label}，${n} 位`} onPress={() => flip(id)} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 52 }}>
          <Icon name={on ? "checkbox" : "square-outline"} size={25} color={on ? c.accent : c.textMuted} />
          <Text bold={on} style={{ flex: 1 }}>
            {label}
          </Text>
          {n === null ? null : <Text tone="muted">{`${n} 位`}</Text>}
        </Press>
        {which === "ranks" ? <Button size="small" variant="ghost" label="以上" onPress={() => onChange(all.slice(0, i + 1).map((o) => o.id).slice(-BC_MAX.picks))} /> : null}
      </View>
    );
  };
  return (
    <BottomSheet tall title={BC_FILTER_LABEL[which]} subtitle="可以選好幾個，符合其中一個就會收到" onClose={onClose} closeLabel={value.length ? `選好了（${value.length}）` : "關閉"} right={value.length ? <Button size="small" variant="ghost" label="清掉" onPress={() => onChange([])} /> : undefined}>
      {all.length > 12 ? <Field kind="search" icon="search" value={text} onChange={setText} placeholder={`找${BC_FILTER_LABEL[which]}`} clearable /> : null}
      <View>
        {which === "roles" && !text ? row(BC_ANY, "所有有職務的人", null) : null}
        {list.map((o) => row(o.id, o.label, o.n, all.indexOf(o)))}
      </View>
      {list.length ? null : <EmptyState compact icon="search" title="沒有符合的" />}
    </BottomSheet>
  );
}
