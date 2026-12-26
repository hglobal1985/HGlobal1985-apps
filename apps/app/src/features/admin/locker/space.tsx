/** 空間多大：哪一級獎銜以上可以用、每一級多大（旁邊寫用滿要多少錢）、加入越久多送多少。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, FormBlock, Icon, Press, Select, Stepper, Text, useSheetDismiss } from "@kit/ui";
import { type LockerAdmin, type LockerBonus, bonusRows, gbText } from "@shared/locker.ts";
import type { LockerSettings } from "@shared/settings/talk.ts";
import { Cols } from "../setting/cols.tsx";
import { fullCost, tierRows, withBonus, withTier } from "./say.ts";
import { SizePick } from "./size-pick.tsx";

type Part = { v: LockerSettings; set: (x: Partial<LockerSettings>) => void };
const FRESH: LockerBonus = { from: 1, to: 10, gb: 1, sum: 10 };
export default function Space({ v, set, ranks }: Part & { ranks: LockerAdmin["ranks"] }) {
  const [tier, setTier] = useState<{ rank: string; gb: number } | "new" | null>(null);
  const [years, setYears] = useState<LockerBonus | "new" | null>(null);
  const steps = [...ranks].sort((a, b) => a.level - b.level);
  const rows = tierRows(v.tiers, ranks);
  const plus = bonusRows(v.bonus);
  const free = steps.filter((r) => !v.tiers.some((t) => t.rank === r.code));
  return (
    <>
      <Cols
        left={
          <FormBlock title="每一級獎銜多大" hint="沒有列出來的獎銜，照比它低的那一級。升級了馬上變大；掉下來，放好的檔案都還在，只是不能再放新的。">
            <Select label="哪一級以上可以用" value={v.minRank} options={steps.map((r) => ({ key: r.code, label: r.name }))} onChange={(minRank) => set({ minRank })} hint="超級管理員、個別指定的人，不管獎銜都可以用。" />
            <View>
              {rows.map((t, i) => (
                <Line key={t.rank} title={t.name} sub={fullCost(t.gb)} right={gbText(t.gb)} line={i < rows.length - 1} onPress={() => setTier(t)} />
              ))}
            </View>
            <Button fullWidth variant="secondary" icon="add" label="加一級" disabled={!free.length} onPress={() => setTier("new")} />
          </FormBlock>
        }
        right={
          <FormBlock title="加入越久，多送一點" hint="照加入安麗滿幾年算，每滿一年就加上去；上限是「不限」的不用再加。">
            <View>
              {plus.map((b, i) => (
                <Line key={b.from} title={b.from === b.to ? `第 ${b.from} 年` : `第 ${b.from} 年到第 ${b.to} 年`} sub={`滿 ${b.to} 年一共多 ${gbText(b.sum)}`} right={b.gb ? `每年 +${gbText(b.gb)}` : "不送"} line={i < plus.length - 1} onPress={() => setYears(b)} />
              ))}
              {plus.length ? null : (
                <Text variant="callout" tone="muted">
                  現在沒有多送。
                </Text>
              )}
            </View>
            <Button fullWidth variant="secondary" icon="add" label="設定某幾年" onPress={() => setYears("new")} />
          </FormBlock>
        }
      />
      {tier ? <TierSheet was={tier === "new" ? null : tier} ranks={tier === "new" ? free : steps} onSave={(rank, gb) => set({ tiers: withTier(v.tiers, rank, gb) })} onClose={() => setTier(null)} /> : null}
      {years ? <YearSheet was={years === "new" ? null : years} onSave={(b) => set({ bonus: withBonus(v.bonus, b.from, b.to, b.gb) })} onClose={() => setYears(null)} /> : null}
    </>
  );
}
function Line({ title, sub, right, line, onPress }: { title: string; sub: string; right: string; line: boolean; onPress: () => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <Press squeeze="row" label={`修改${title}，${right}`} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(58), paddingVertical: sp(8), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold>{title}</Text>
        {sub ? (
          <Text variant="caption" tone="muted">
            {sub}
          </Text>
        ) : null}
      </View>
      <Text bold tone="accent">
        {right}
      </Text>
      <Icon name="chevron-forward" size={18} color={c.textMuted} />
    </Press>
  );
}
function TierSheet({ was, ranks, onSave, onClose }: { was: { rank: string; gb: number } | null; ranks: LockerAdmin["ranks"]; onSave: (rank: string, gb: number | null) => void; onClose: () => void }) {
  const [rank, setRank] = useState<string | null>(was?.rank ?? null);
  const [gb, setGb] = useState<number | null>(was?.gb ?? 10);
  const name = ranks.find((r) => r.code === rank)?.name ?? "";
  return (
    <EditSheet title={was ? `${name}多大` : "加一級"} saveLabel="好" always={!was} dirty={was ? gb !== was.gb : !!rank} why={!rank ? "先選獎銜" : gb === null ? "還沒填多大" : undefined} onSave={() => onSave(rank!, gb)} onClose={onClose}>
      {was ? null : <Select label="哪一級獎銜" value={rank} options={ranks.map((r) => ({ key: r.code, label: r.name }))} onChange={setRank} />}
      <SizePick gb={gb} onChange={setGb} />
      {was ? <Drop label="拿掉這一級，照比它低的那一級" onPress={() => onSave(was.rank, null)} /> : null}
    </EditSheet>
  );
}
function Drop({ label, onPress }: { label: string; onPress: () => void }) {
  const close = useSheetDismiss();
  return <Button fullWidth variant="danger" label={label} onPress={() => close(onPress)} />;
}
function YearSheet({ was, onSave, onClose }: { was: LockerBonus | null; onSave: (b: LockerBonus) => void; onClose: () => void }) {
  const [b, setB] = useState(was ?? FRESH);
  return (
    <EditSheet title="加入越久，多送一點" saveLabel="好" always={!was} dirty={!was || b.from !== was.from || b.to !== was.to || b.gb !== was.gb} onSave={() => onSave(b)} onClose={onClose}>
      <Stepper label="從第幾年" value={b.from} min={1} max={60} unit="年" onChange={(from) => setB({ ...b, from, to: Math.max(from, b.to) })} />
      <Stepper label="到第幾年" value={b.to} min={1} max={60} unit="年" onChange={(to) => setB({ ...b, to, from: Math.min(to, b.from) })} />
      <Stepper label="每年多送" value={b.gb} min={0} max={100} say={(gb) => (gb ? gbText(gb) : "不送")} onChange={(gb) => setB({ ...b, gb })} />
    </EditSheet>
  );
}
