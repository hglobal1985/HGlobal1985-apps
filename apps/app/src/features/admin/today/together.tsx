/** 「一起處理」：同一種待辦有很多件時，一次看完、把不要的取消打勾、按一次就全部處理好。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, CheckBox, Press, Text, useSheetDismiss } from "@kit/ui";
import type { TodoButton } from "@shared/talk.ts";
import { agoText } from "@shared/time.ts";
import type { Task } from "./model.ts";

type Props = { list: readonly Task[]; /** 全部有幾件；一次最多給前面 50 件。 */ total: number; onAct: (list: { t: Task; b: TodoButton }[]) => void; onClose: () => void };
export default function Together({ list, total, onAct, onClose }: Props) {
  const { c, sz, sp } = useTheme();
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const on = list.filter((t) => !off.has(t.key));
  const flip = (key: string) => {
    const next = new Set(off);
    if (!next.delete(key)) next.add(key);
    setOff(next);
  };
  const first = list[0]!;
  return (
    <BottomSheet
      title={first.label}
      subtitle="不要一起處理的，把打勾取消"
      tall={list.length > 7}
      right={<Button variant="ghost" size="small" label={on.length ? "全部不勾" : "全部勾起來"} onPress={() => setOff(on.length ? new Set(list.map((t) => t.key)) : new Set())} />}
      closeLabel={false}
      footer={<Acts on={on} onAct={onAct} />}
      onClose={onClose}
    >
      <View>
        {list.map((t, i) => (
          <Press key={t.key} role="checkbox" aria-checked={!off.has(t.key)} label={t.title} squeeze="row" onPress={() => flip(t.key)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(64), paddingVertical: sp(10), borderTopWidth: i ? 1 : 0, borderColor: c.border }}>
            <CheckBox on={!off.has(t.key)} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text bold lines={2}>
                {t.title}
              </Text>
              <Text variant="caption" tone="muted" lines={3}>
                {[...t.lines, agoText(t.at)].filter(Boolean).join("・")}
              </Text>
            </View>
          </Press>
        ))}
        {total > list.length ? (
          <Text variant="caption" tone="muted" center style={{ paddingVertical: sp(12) }}>
            還有 {total - list.length} 件，這些處理完會接著出現
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}
function Acts({ on, onAct }: { on: readonly Task[]; onAct: Props["onAct"] }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const run = (pick: (t: Task) => TodoButton | null) =>
    close(() =>
      onAct(
        on.flatMap((t) => {
          const b = pick(t);
          return b ? [{ t, b }] : [];
        }),
      ),
    );
  const no = on.length && on.every((t) => t.no) ? on[0]!.no : null;
  return (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      <View style={{ flex: 2 }}>{no ? <Button fullWidth variant="secondary" label={`${no.label} ${on.length} 件`} onPress={() => run((t) => t.no)} /> : <Button fullWidth variant="secondary" label="關閉" onPress={() => close()} />}</View>
      <View style={{ flex: 3 }}>
        <Button fullWidth label={on.length ? `${on[0]!.main!.label} ${on.length} 件` : "還沒勾"} disabled={!on.length} onPress={() => run((t) => t.main)} />
      </View>
    </View>
  );
}
