/** 選好幾個中心：打字找、勾起來。onSave 回 false＝沒有存成，面板留著。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Check, EditSheet, Field, Text } from "@kit/ui";
import { norm } from "@shared/text.ts";

export type UnitName = { id: string; name: string };
export default function UnitPick({ title, subtitle, units, value, saveLabel, onSave, onClose }: { title: string; subtitle?: string; units: readonly UnitName[]; value: readonly string[]; saveLabel?: string; onSave: (ids: string[]) => Promise<unknown> | unknown; onClose: () => void }) {
  const { sp } = useTheme();
  const [on, setOn] = useState(() => new Set(value));
  const [q, setQ] = useState("");
  const list = units.filter((u) => norm(u.name).includes(norm(q)));
  const dirty = on.size !== value.length || value.some((x) => !on.has(x));
  const flip = (id: string) => (yes: boolean) =>
    setOn((old) => {
      const next = new Set(old);
      if (yes) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <EditSheet title={title} subtitle={subtitle} tall dirty={dirty} saveLabel={saveLabel} onSave={async () => (await onSave(units.flatMap((u) => (on.has(u.id) ? [u.id] : [])))) !== false} onClose={onClose}>
      <Field kind="search" label="找中心" value={q} onChange={setQ} placeholder="中心名稱" />
      <View style={{ gap: sp(2) }}>
        {list.map((u) => (
          <Check key={u.id} label={u.name} value={on.has(u.id)} onChange={flip(u.id)} />
        ))}
      </View>
      {list.length ? null : (
        <Text variant="callout" tone="muted">
          {`找不到「${q}」，換一個字試試。`}
        </Text>
      )}
    </EditSheet>
  );
}
