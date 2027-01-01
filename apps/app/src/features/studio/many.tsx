/** 可以選好幾個的欄位（分類、品牌、主辦中心）：選好的一顆一顆，按 × 拿掉；最後一顆「＋」打開清單挑，分類可以直接打新的。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Field, FoldRows, Icon, IconButton, Press, SheetRow, SheetScroll, Text, useSheetDismiss } from "@kit/ui";
import { norm } from "@shared/text.ts";
import { Group } from "./parts.tsx";

export type ManyOption = { key: string; label: string; sub?: string; /** 有分組的照組收合。 */ group?: string };
type Props = { title: string; hint?: string; why?: string; picked: readonly ManyOption[]; options: readonly ManyOption[]; onChange: (list: ManyOption[]) => void; /** 清單裡沒有的可以直接打新的。 */ free?: boolean; max?: number };
export function Many({ title, hint, why, picked, options, onChange, free, max = 30 }: Props) {
  const { c, sz, sp } = useTheme();
  const [open, setOpen] = useState(false);
  const pill = { minHeight: sz(44), borderRadius: 14, flexDirection: "row", alignItems: "center" } as const;
  return (
    <Group title={title} hint={why ?? hint}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {picked.map((o) => (
          <View key={o.key} style={{ ...pill, maxWidth: "100%", backgroundColor: c.surfaceMuted, paddingLeft: sp(13), paddingRight: why ? sp(13) : 0 }}>
            <Text lines={1} style={{ flexShrink: 1 }}>
              {o.label}
            </Text>
            {why ? null : <IconButton icon="ph-x-bold" size={15} color={c.textMuted} label={`拿掉「${o.label}」`} onPress={() => onChange(picked.filter((x) => x.key !== o.key))} />}
          </View>
        ))}
        {why ? (
          picked.length ? null : <Text tone="muted">沒有</Text>
        ) : (
          <Press label={`加${title}`} onPress={() => setOpen(true)} style={{ ...pill, gap: sp(6), borderWidth: 1.5, borderStyle: "dashed", borderColor: c.accent, paddingHorizontal: sp(14) }}>
            <Icon name="ph-plus-bold" size={17} color={c.accentText} />
            <Text bold tone="accent">
              {picked.length ? "再加" : `選${title}`}
            </Text>
          </Press>
        )}
      </View>
      {open ? (
        <BottomSheet title={title} tall scroll={false} closeLabel={false} onClose={() => setOpen(false)}>
          <Pick picked={picked} options={options} free={free} max={max} onChange={onChange} />
        </BottomSheet>
      ) : null}
    </Group>
  );
}
function Pick({ picked, options, free, max, onChange }: Pick<Props, "picked" | "options" | "free" | "onChange"> & { max: number }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [q, setQ] = useState("");
  const word = norm(q);
  const all = useMemo(() => [...picked.filter((p) => !options.some((o) => o.key === p.key)), ...options], [picked, options]);
  const list = word ? all.filter((o) => norm(`${o.label}${o.sub ?? ""}`).includes(word)) : all;
  const has = (k: string) => picked.some((p) => p.key === k);
  const flip = (o: ManyOption) => onChange(has(o.key) ? picked.filter((p) => p.key !== o.key) : [...picked, o].slice(0, max));
  const name = q.trim().slice(0, 20);
  return (
    <View style={{ flex: 1, minHeight: 0, gap: sp(8) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder={free ? "打幾個字找，沒有就直接新增" : "打幾個字找"} />
      <SheetScroll>
        {free && name && !all.some((o) => norm(o.label) === word) ? (
          <SheetRow
            icon="ph-plus-bold"
            title={`新增「${name}」`}
            onPress={() => {
              flip({ key: name, label: name });
              setQ("");
            }}
          />
        ) : null}
        <FoldRows items={list} flat={!!word} render={(o) => <SheetRow title={o.label} subtitle={o.sub} selected={has(o.key)} onPress={() => flip(o)} />} />
      </SheetScroll>
      <Button fullWidth label={picked.length ? `選好了，共 ${picked.length} 個` : "選好了"} onPress={() => close()} />
    </View>
  );
}
