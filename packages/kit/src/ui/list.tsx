/**
 * 長清單：超過 30 筆就用它，只畫看得到的，幾千筆也不會卡。放在 Screen 裡直接用，跟著整頁一起捲。
 *   const { items, more } = useMore<Course>("/courses");
 *   <List items={items} keyOf={(x) => x.id} rowHeight={84} more={more} render={(x) => <CompactRow … />} />
 */
import { Fragment, useEffect, useState } from "react";
import { View } from "react-native";
import type { ListProps } from "./list-types.ts";
import { useScrollBoxValue } from "./scroll-box.ts";

const STEP = 20;
/** 手機 App 版：先畫前面幾十筆，捲到快底再接著畫。 */
export function List<T>({ items, render, keyOf, gap = 0, header, footer, empty, more, columns = 1 }: ListProps<T>) {
  const scroll = useScrollBoxValue();
  const [shown, setShown] = useState(STEP * 2);
  useEffect(
    () =>
      scroll?.listen((_, left) => {
        if (left > 1200) return;
        setShown((n) => (n < items.length ? n + STEP : n));
        if (shown >= items.length) more?.();
      }),
    [scroll, items.length, more, shown],
  );
  return (
    <View style={{ gap }}>
      {header}
      {items.length ? null : empty}
      <View style={columns > 1 ? { flexDirection: "row", flexWrap: "wrap", margin: -gap / 2 } : { gap }}>
        {items.slice(0, shown).map((item, i) => (columns > 1 ? <View key={keyOf(item, i)} style={{ width: `${100 / columns}%`, padding: gap / 2 }}>{render(item, i)}</View> : <Fragment key={keyOf(item, i)}>{render(item, i)}</Fragment>))}
      </View>
      {footer}
    </View>
  );
}
export type { ListProps } from "./list-types.ts";
