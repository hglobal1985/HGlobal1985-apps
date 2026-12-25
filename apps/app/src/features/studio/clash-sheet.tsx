/** 兩個人改到同一個地方：一項一項選要用誰的。沒撞到的已經自動合在一起，不會列出來。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, SegmentTabs, Text } from "@kit/ui";
import { type Clash, sayValue } from "@shared/studio.ts";
import { agoText } from "@shared/time.ts";
import { useDesk } from "./desk.ts";
import { settleClash } from "./publish.ts";

export function ClashSheet() {
  const desk = useDesk();
  const list = desk.clashes.use();
  return list?.length ? <Settle key={list.map((x) => x.path).join()} list={list} onClose={() => desk.clashes.set(null)} /> : null;
}
function Settle({ list, onClose }: { list: readonly Clash[]; onClose: () => void }) {
  const desk = useDesk();
  const { c, sp } = useTheme();
  const [mine, setMine] = useState<ReadonlySet<string>>(new Set(list.map((x) => x.path)));
  const [busy, setBusy] = useState(false);
  const pick = (path: string, on: boolean) => {
    const next = new Set(mine);
    if (on) next.add(path);
    else next.delete(path);
    setMine(next);
  };
  const who = [...new Set(list.map((x) => x.by).filter(Boolean))].join("、") || "別人";
  const send = async () => {
    setBusy(true);
    await settleClash(desk, mine);
    setBusy(false);
  };
  return (
    <BottomSheet title={`${who}剛剛也改了這裡`} subtitle="其他的修改已經合在一起，只有這幾項要選一個" closeLabel="先不發布，回去改" onClose={onClose} footer={<Button fullWidth label="就這樣發布" loading={busy} onPress={() => void send()} />}>
      {list.map((x) => {
        const on = mine.has(x.path);
        return (
          <View key={x.path} style={{ gap: sp(8), padding: sp(14), borderRadius: 18, backgroundColor: c.background }}>
            <Text bold>
              {x.name && !x.path.startsWith("c.") ? `「${x.name}」的` : ""}
              {x.label}
            </Text>
            <Line label="原本" text={sayValue(x.path, x.was)} />
            <Line label={x.by || "別人"} sub={agoText(x.at)} text={x.gone ? "把它刪掉了" : sayValue(x.path, x.theirs)} strong={!on} />
            <Line label="你" text={sayValue(x.path, x.mine)} strong={on} />
            <SegmentTabs options={[{ key: "mine", label: "用我的" }, { key: "theirs", label: x.gone ? "照他的刪掉" : "用他的" }]} value={on ? "mine" : "theirs"} onChange={(k) => pick(x.path, k === "mine")} />
          </View>
        );
      })}
    </BottomSheet>
  );
}
function Line({ label, sub, text, strong }: { label: string; sub?: string; text: string; strong?: boolean }) {
  const { sp, sz } = useTheme();
  return text ? (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      <View style={{ width: sz(76) }}>
        <Text variant="callout" tone="muted" lines={1}>
          {label}
        </Text>
        {sub ? (
          <Text variant="caption" tone="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      <Text bold={strong} style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  ) : null;
}
