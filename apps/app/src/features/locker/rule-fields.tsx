/** 自訂誰看得到：符合任何一項的會員就看得到。改了還沒存的交給 onDraft，面板關掉以前會先問。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Check, Field, IconButton, PersonRow, Select, SheetRow, SkeletonRows, Text } from "@kit/ui";
import { type LockerOptions, type LockerRule, type LockerWho, RULE_PEOPLE, RULE_UNITS, type RuleView } from "@shared/locker.ts";
import { useLate } from "../chat/late.ts";

type Named = { id: string; name: string };
type Draft = { members: boolean; sameCenter: boolean; sameGroup: boolean; rank: string; units: Named[]; people: LockerWho[] };
const draftOf = (v: RuleView | null): Draft => ({ members: !!v?.rule.members, sameCenter: !!v?.rule.sameCenter, sameGroup: !!v?.rule.sameGroup, rank: v?.rule.rank ?? "", units: v?.units ?? [], people: v?.people ?? [] });
const ruleOf = (d: Draft): LockerRule => ({
  ...(d.members ? { members: true } : {}),
  ...(d.sameCenter ? { sameCenter: true } : {}),
  ...(d.sameGroup ? { sameGroup: true } : {}),
  ...(d.rank ? { rank: d.rank } : {}),
  ...(d.units.length ? { units: d.units.map((u) => u.id) } : {}),
  ...(d.people.length ? { people: d.people.map((p) => p.id) } : {}),
});

type Save = { onSave: (rule: LockerRule) => void; onDraft: (rule: LockerRule | null) => void };
export function RuleFields({ first, waiting, ...rest }: { first: RuleView | null; waiting: boolean } & Save) {
  return waiting ? <SkeletonRows count={3} /> : <Fields key={first ? "had" : "new"} first={first} {...rest} />;
}
function Fields({ first, onSave, onDraft }: { first: RuleView | null } & Save) {
  const { sp } = useTheme();
  const [d, setD] = useState(() => draftOf(first));
  const { data: o } = useApi<LockerOptions>("/locker/options", { fresh: 600 });
  const set = (to: Partial<Draft>) => setD((x) => ({ ...x, ...to }));
  useEffect(() => {
    const rule = ruleOf(d);
    onDraft(JSON.stringify(rule) === JSON.stringify(ruleOf(draftOf(first))) ? null : rule);
  }, [d, first, onDraft]);
  return (
    <View style={{ gap: sp(12) }}>
      <Text tone="muted">符合下面任何一項的人就看得到（都要先登入）。全部都沒選，就只有自己看得到。</Text>
      <View>
        <Check label="所有會員" value={d.members} onChange={(members) => set({ members })} />
        <Check label="相同中心" value={d.sameCenter} onChange={(sameCenter) => set({ sameCenter })} />
        <Check label="相同會後會小組" value={d.sameGroup} onChange={(sameGroup) => set({ sameGroup })} />
      </View>
      <Select label="獎銜" placeholder="不限獎銜" value={d.rank || null} options={(o?.ranks ?? []).map((r) => ({ key: r.code, label: `${r.name}以上` }))} onChange={(rank) => set({ rank })} onClear={() => set({ rank: "" })} />
      <View style={{ gap: sp(4) }}>
        <Select
          label="中心"
          placeholder={d.units.length ? "再加一個中心" : "選中心"}
          value={null}
          disabled={d.units.length >= RULE_UNITS}
          options={(o?.units ?? []).filter((u) => !d.units.some((x) => x.id === u.id)).map((u) => ({ key: u.id, label: u.name }))}
          onChange={(id) => set({ units: [...d.units, (o?.units ?? []).find((u) => u.id === id)!] })}
        />
        {d.units.map((u) => (
          <SheetRow key={u.id} icon="business-outline" title={u.name} right={<IconButton icon="close" label={`拿掉${u.name}`} onPress={() => set({ units: d.units.filter((x) => x.id !== u.id) })} />} />
        ))}
      </View>
      <People list={d.people} onChange={(people) => set({ people })} />
      <Button fullWidth label="儲存自訂" onPress={() => onSave(ruleOf(d))} />
    </View>
  );
}
function People({ list, onChange }: { list: LockerWho[]; onChange: (l: LockerWho[]) => void }) {
  const { sp } = useTheme();
  const [text, setText] = useState("");
  const q = useLate(text.trim());
  const { data } = useApi<{ items: LockerWho[] }>(q ? withQuery("/locker/people", { q }) : null, { keep: true });
  const found = q ? (data?.items ?? []).filter((p) => !list.some((x) => x.id === p.id)).slice(0, 8) : [];
  return (
    <View style={{ gap: sp(4) }}>
      <Field label="特定會員" kind="search" icon="search" placeholder="輸入姓名找會員" value={text} onChange={setText} clearable disabled={list.length >= RULE_PEOPLE} />
      {found.map((p) => (
        <PersonRow key={p.id} person={p} onPress={() => (onChange([...list, p]), setText(""))} right={<Text tone="accent">加入</Text>} />
      ))}
      {q && data && !found.length ? <Text tone="muted">找不到這位會員</Text> : null}
      {list.map((p) => (
        <PersonRow key={p.id} person={p} right={<IconButton icon="close" label={`拿掉${p.name}`} onPress={() => onChange(list.filter((x) => x.id !== p.id))} />} />
      ))}
    </View>
  );
}
