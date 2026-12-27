/** 換到哪一個系列：搜尋框加一份清單，常用的在前面（packages/shared/src/series-order.ts）。「移到」和待辦的「選系列」共用。 */
import { Fragment, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Field, LoadingRow, SheetRow, SheetScroll, Text, useSheetDismiss } from "@kit/ui";
import { HEAD_LABEL } from "@shared/gate.ts";
import { seriesInOrder } from "@shared/series-order.ts";
import { norm } from "@shared/text.ts";
import { twDay } from "@shared/time.ts";
import { useOptions } from "./look.ts";

export function SeriesList({ onPick }: { onPick: (id: string, title: string) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const opt = useOptions();
  const [q, setQ] = useState("");
  const list = seriesInOrder(opt?.series ?? [], null, twDay()).filter(({ s }) => !q || norm(`${s.title}${s.name}`).includes(norm(q)));
  return (
    <View style={{ flex: 1, minHeight: 0, gap: sp(8) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="找系列" />
      <SheetScroll>
        {opt ? null : <LoadingRow />}
        {list.map(({ s, group }, i) => (
          <Fragment key={s.id}>
            {!q && group !== list[i - 1]?.group ? (
              <Text variant="caption" bold tone="muted" style={{ paddingTop: i ? sp(14) : sp(2), paddingBottom: sp(2) }}>
                {group}
              </Text>
            ) : null}
            <SheetRow title={s.title || s.name} subtitle={HEAD_LABEL[s.head]} count={s.count || null} onPress={() => close(() => onPick(s.id, s.title || s.name))} />
          </Fragment>
        ))}
        {opt && !list.length ? (
          <Text tone="muted" center style={{ padding: 24 }}>
            沒有「{q}」
          </Text>
        ) : null}
      </SheetScroll>
    </View>
  );
}
