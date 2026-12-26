/** 一位窗口負責哪些人：整個中心、某位上手的整組、某個會後會小組，或指定幾位會員。 */
import { useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, Field, flashText, FormBlock, ListRow, Select, SkeletonRows, Text, undoBar } from "@kit/ui";
import type { HelpGroup, HelpScope, MyScope, Saved } from "@shared/id-api.ts";
import { norm } from "@shared/text.ts";
import { useForm } from "../../../account/data.ts";
import { freshId, idGet } from "../data.ts";
import { FindMember } from "../find.tsx";

type Scope = MyScope["scopes"][number];
export const SCOPE_SAY: Record<HelpScope, string> = { center: "整個中心", diamond: "上手鑽石的整組", platinum: "上手白金的整組", meeting: "會後會小組", member: "個別會員" };
const same = (a: Scope, b: Scope): boolean => a.scope === b.scope && a.target === b.target;
export function HelperSheet({ who, onClose }: { who: { id: string; name: string; scopes: Scope[] }; onClose: () => void }) {
  const [was] = useState(who.scopes);
  const [list, setList] = useState(was);
  const [kind, setKind] = useState<HelpScope>("center");
  const add = (s: Scope) => setList((l) => (l.some((x) => same(x, s)) ? l : [...l, s]));
  const dirty = list.length !== was.length || list.some((s) => !was.some((x) => same(x, s)));
  const save = async () => {
    const r = await api<Saved>("POST", "/id/helpers/set", { member: who.id, scopes: list.filter((s) => !s.auto).map(({ scope, target, label }) => ({ scope, target, label })) });
    if (r.undo) undoBar(r.undo, freshId);
    else flashText("存好了");
    freshId();
  };
  return (
    <EditSheet title={who.name} subtitle="負責哪些會員" tall dirty={dirty} onSave={save} onClose={onClose}>
      <FormBlock title="現在負責">
        {list.length ? (
          <View>
            {list.map((s) => (
              <ListRow
                key={`${s.scope}${s.target}`} dense title={s.label} subtitle={s.auto ? "他是這個中心的審核員，自動負責" : SCOPE_SAY[s.scope]} line
                right={s.auto ? undefined : <Button size="small" variant="ghost" label="拿掉" onPress={() => setList((l) => l.filter((x) => !same(x, s)))} />}
              />
            ))}
          </View>
        ) : (
          <Text tone="muted">還沒有。在下面加。</Text>
        )}
      </FormBlock>
      <FormBlock title="再加">
        <Chips<HelpScope> options={(Object.keys(SCOPE_SAY) as HelpScope[]).map((k) => ({ key: k, label: SCOPE_SAY[k] }))} value={kind} onChange={setKind} />
        {kind === "center" ? <Centers onPick={(target, label) => add({ scope: kind, target, label })} /> : kind === "member" ? <FindMember skip={[who.id]} onPick={(p) => add({ scope: kind, target: p.id, label: p.name })} /> : <GroupPick key={kind} kind={kind} onPick={(g) => add({ scope: kind, target: g.key, label: g.label })} />}
      </FormBlock>
    </EditSheet>
  );
}
function Centers({ onPick }: { onPick: (id: string, name: string) => void }) {
  const list = useForm().data?.centers ?? [];
  return <Select label="哪一個中心" value={null} placeholder="選中心" options={list.map((x) => ({ key: x.id, label: x.name }))} onChange={(id) => onPick(id, list.find((x) => x.id === id)!.name)} />;
}
/** 打字找一組；沒打字先列人最多的幾組。 */
export function GroupPick({ kind, skip, onPick }: { kind: "platinum" | "diamond" | "meeting"; skip?: string; onPick: (g: HelpGroup) => void }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const { data } = useApi<{ groups: HelpGroup[] }>(idGet("assist/groups", { kind }), { fresh: 60 });
  if (!data) return <SkeletonRows count={3} />;
  const hit = data.groups.filter((g) => g.key !== skip && (!q || [g.label, ...g.writings.map((w) => w.text)].some((t) => norm(t).includes(norm(q)))));
  return (
    <View style={{ gap: sp(6) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="打名字找" clearable />
      <View>
        {hit.slice(0, 12).map((g) => (
          <ListRow key={g.key} dense title={g.label} subtitle={`${g.members} 位`} icon="add" onPress={() => onPick(g)} line />
        ))}
      </View>
      {hit.length > 12 ? (
        <Text variant="callout" tone="muted">
          還有 {hit.length - 12} 組，打名字找比較快。
        </Text>
      ) : hit.length ? null : (
        <Text tone="muted">沒有這一組。</Text>
      )}
    </View>
  );
}
