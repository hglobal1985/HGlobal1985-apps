/** 改一個中心或系統；以及把清單上沒有的寫法對到清單上的一個。 */
import { useState } from "react";
import { View } from "react-native";
import { api } from "@kit/data";
import { useViewer } from "@kit/session";
import { BottomSheet, Button, confirmDanger, EditSheet, Field, flashText, Fold, ListRow, Select, SwitchRow, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { LooseUnit, Saved, UnitView } from "@shared/id-api.ts";
import { isSuper } from "@shared/member.ts";
import { norm } from "@shared/text.ts";
import { act, freshId } from "../data.ts";

export function UnitSheet({ u, kind, all, onClose }: { u: UnitView | null; kind: "center" | "system"; all: readonly UnitView[]; onClose: () => void }) {
  const boss = isSuper(useViewer());
  const what = (u?.kind ?? kind) === "system" ? "系統" : u?.kind === "hq" ? "總部" : u?.kind === "group" ? "小組" : "中心";
  const systems = all.filter((x) => x.kind === "system" && x.active);
  const [was] = useState({ name: u?.name ?? "", names: (u?.names ?? []).join("\n"), active: u?.active ?? true, hglobal: u?.hglobal ?? false, parent: u?.parent ?? systems.find((s) => s.hglobal)?.id ?? "hq" });
  const [v, setV] = useState(was);
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const save = async () => {
    const names = v.names.split("\n").map((x) => x.trim()).filter(Boolean);
    const r = await api<Saved>("POST", "/id/units/save", { ...(u ? { id: u.id } : { kind }), name: v.name.trim(), ...(v.names !== was.names ? { names } : {}), active: v.active, ...(kind === "system" ? { hglobal: v.hglobal } : { parent: v.parent }) });
    if (r.undo) undoBar(r.undo, freshId);
    else flashText(u ? "改好了，全部 App 都會跟著換" : "加好了");
    freshId();
  };
  return (
    <EditSheet title={u ? u.name : `加一個${what}`} subtitle={u ? `${u.members} 位會員` : undefined} dirty={JSON.stringify(v) !== JSON.stringify(was)} why={v.name.trim() ? undefined : "還沒取名字"} onSave={save} onClose={onClose}>
      <Field label="名字" value={v.name} onChange={(name) => set({ name })} max={50} autoFocus={!u} hint={u && v.name.trim() !== u.name ? "舊名字會留著當其他寫法，打舊名字一樣找得到。" : undefined} />
      <Field label="其他寫法（選填）" value={v.names} onChange={(names) => set({ names })} multiline rows={3} hint="一行一個。會員這樣打，也認得是它。" />
      {kind === "center" && u?.kind !== "hq" ? <Select label="屬於哪個系統" value={v.parent} options={[{ key: "hq", label: "直接在總部下面" }, ...systems.map((s) => ({ key: s.id, label: s.name }))]} onChange={(parent) => set({ parent })} /> : null}
      {kind === "system" ? <SwitchRow label="這個系統算寰宇的" sub="關著的話，這裡的會員算「非寰宇」" value={v.hglobal} onChange={(hglobal) => set({ hglobal })} /> : null}
      {u && u.kind !== "hq" ? <SwitchRow label="會員可以選它" sub="停用以後，已經填的都還在，只是不能再選" value={v.active} onChange={(active) => set({ active })} /> : null}
      {u && boss && u.kind !== "hq" ? (
        <Fold title={`和另一個${what}其實是同一個`}>
          <MergeInto u={u} all={all} onDone={onClose} />
        </Fold>
      ) : null}
    </EditSheet>
  );
}
function MergeInto({ u, all, onDone }: { u: UnitView; all: readonly UnitView[]; onDone: () => void }) {
  const [to, setTo] = useState<string | null>(null);
  const others = all.filter((x) => x.kind === u.kind && x.id !== u.id);
  const run = async () => {
    const t = others.find((x) => x.id === to)!;
    if (!(await confirmDanger(`把「${u.name}」併進「${t.name}」？`, `${u.members} 位會員、${u.staff} 位的職務、課程和內容都會跟著過去。`, "合併"))) return;
    if (await act("units/merge", { from: u.id, to, ok: "ok" }, "併好了")) onDone();
  };
  return (
    <View style={{ gap: 10 }}>
      <Select label="併進哪一個" value={to} options={others.map((x) => ({ key: x.id, label: x.name }))} onChange={setTo} />
      <Button variant="secondary" label={`把「${u.name}」併過去`} disabled={!to} onPress={() => void run()} />
    </View>
  );
}
export function LooseSheet({ loose, all, onClose }: { loose: LooseUnit; all: readonly UnitView[]; onClose: () => void }) {
  return (
    <BottomSheet title={`「${loose.text}」是哪一個`} subtitle={`${loose.members} 位會員這樣填`} tall onClose={onClose}>
      <LoosePick loose={loose} all={all} />
    </BottomSheet>
  );
}
function LoosePick({ loose, all }: { loose: LooseUnit; all: readonly UnitView[] }) {
  const close = useSheetDismiss();
  const [q, setQ] = useState("");
  const list = all.filter((u) => u.kind === loose.kind && (!q || [u.name, ...u.names].some((n) => norm(n).includes(norm(q)))));
  const adopt = async (to: string) => {
    if (await act("units/adopt", { kind: loose.kind, text: loose.text, to }, "對好了")) close();
  };
  const add = async () => {
    const r = await act<{ id: string }>("units/save", { kind: loose.kind, name: loose.text });
    if (r) await adopt(r.id);
  };
  return (
    <>
      <Field kind="search" value={q} onChange={setQ} placeholder="打名字找" clearable />
      <View>
        {list.slice(0, 40).map((u) => (
          <ListRow key={u.id} dense title={u.name} subtitle={`${u.members} 位會員`} onPress={() => void adopt(u.id)} line />
        ))}
      </View>
      {list.length ? null : <Text tone="muted">沒有「{q}」。</Text>}
      <Button variant="secondary" icon="add" label={`都不是，把「${loose.text}」加進清單`} onPress={() => void add()} />
    </>
  );
}
