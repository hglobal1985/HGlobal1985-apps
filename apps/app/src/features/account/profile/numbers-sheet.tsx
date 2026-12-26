/**
 * 會員編號：個人頁網址、通行證的條碼都跟著它（舊的照樣打得開）。在別的國家也有編號的可以加好幾組。
 * 編號已經有人在用，多半是夫妻共用：問一句，按「是」馬上就綁在一起。
 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Check, confirmSheet, EditSheet, Field, Select, Text } from "@kit/ui";
import type { FormView, NumberEntry, ProfileView } from "@shared/id-api.ts";
import { problemOf } from "../data.ts";
import { useWhose } from "../whose.tsx";

const HOME = "TW";
const pack = (list: NumberEntry[]): string => list.map((x) => `${x.country}${x.number.trim()}`).join();
export function NumbersSheet({ profile, form, onClose }: { profile: ProfileView; form: FormView; onClose: () => void }) {
  const { sp } = useTheme();
  const whose = useWhose();
  const [was] = useState(profile.numbers);
  const [list, setList] = useState<NumberEntry[]>(was.length ? was : [{ country: HOME, number: "" }]);
  const [unknown, setUnknown] = useState(profile.numberUnknown);
  const filled = unknown ? [] : list.filter((x) => x.number.trim());
  const abroad = list.length > 1 || list.some((x) => x.country !== HOME);
  const set = (i: number, v: Partial<NumberEntry>) => setList((l) => l.map((x, n) => (n === i ? { ...x, ...v } : x)));
  const save = async () => {
    const body = { numbers: filled, numberUnknown: unknown };
    try {
      await whose.save(body);
    } catch (e) {
      const p = problemOf(e);
      if (p.code !== "maybe_couple") throw e;
      const yes = await confirmSheet({ title: `${whose.name ?? "你"}和${p.name}是夫妻嗎？`, message: `這個編號是${p.name}在用的。夫妻共用同一個編號，按「是」馬上就綁在一起、獎銜也一起用；綁錯了隨時可以解除。`, confirmLabel: "是，我們是夫妻", cancelLabel: "不是" });
      // 按「不是」也告訴會員中心：同一個編號有兩個人在用，後台要看得到
      await whose.save({ ...body, couple: yes }, "綁定好了");
    }
  };
  return (
    <EditSheet title="會員編號" subtitle="個人頁的網址和通行證都用它" dirty={pack(filled) !== pack(was) || unknown !== profile.numberUnknown} onSave={save} onClose={onClose}>
      {unknown
        ? null
        : list.map((x, i) => (
            <View key={i} style={{ gap: sp(6) }}>
              {abroad ? <Select label={list.length > 1 ? `第 ${i + 1} 組的國家` : "國家"} value={x.country} options={form.numberCountries.map((k) => ({ key: k.value, label: k.label }))} onChange={(country) => set(i, { country })} /> : null}
              <Field label={list.length > 1 ? `第 ${i + 1} 組的編號` : "安麗會員編號"} kind="number" value={x.number} onChange={(number) => set(i, { number })} max={20} placeholder="只要數字" hint={i ? undefined : "夫妻共用同一個編號的，填一樣的就好"} />
              {i ? <Button variant="ghost" icon="close" label="拿掉這一組" onPress={() => setList((l) => l.filter((_, n) => n !== i))} /> : null}
            </View>
          ))}
      {unknown || !list[0]?.number.trim() ? null : <Button variant="ghost" icon="add" label={whose.name ? "他在別的國家也有編號" : "我在別的國家也有編號"} onPress={() => setList((l) => [...l, { country: form.numberCountries.find((k) => !l.some((x) => x.country === k.value))?.value ?? HOME, number: "" }])} />}
      {profile.identity === "consumer" ? <Check label={whose.name ? "不知道他的會員編號" : "我不知道我的會員編號"} sub="先用系統給的，之後知道了再來填" value={unknown} onChange={setUnknown} /> : null}
      <Text variant="caption" tone="muted">
        {whose.name ? "" : "一天最多改 3 次。"}以前分享出去的網址、印出來的條碼都照樣有用。
      </Text>
    </EditSheet>
  );
}
