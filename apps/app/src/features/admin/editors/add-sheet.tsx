/** 新增小編：先選中心，再從那個中心的人裡面找；選了人、開好權限按「加入」。 */
import { useState } from "react";
import { api, errorText, refresh, useApi, withQuery } from "@kit/data";
import { Avatar, EditSheet, Field, flashText, FormBlock, ListRow, Select, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { EditorRow, EditorsPage } from "@shared/studio-api.ts";
import { EDITORS, RIGHTS } from "./part.ts";

type Found = { id: string; name: string; avatar: string | null; rank: string };
export default function AddSheet({ units, unit: first, has, onClose }: { units: EditorsPage["units"]; unit: string; has: readonly EditorRow[]; onClose: () => void }) {
  const [unit, setUnit] = useState(first || (units.length === 1 ? units[0]!.id : ""));
  const [q, setQ] = useState("");
  const [who, setWho] = useState<Found | null>(null);
  const [can, setCan] = useState({ create: true, editOthers: false, deleteOthers: false });
  const word = q.trim();
  const { data } = useApi<{ items: Found[] }>(unit && word.length > 1 && !who ? withQuery(`${EDITORS}/find`, { unit, q: word }) : null, { keep: true });
  const save = async () => {
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", `${EDITORS}/${encodeURIComponent(who!.id)}`, { unit, ...can });
      const fresh = () => refresh(EDITORS);
      void fresh();
      undoBar(undo, fresh);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  const already = (id: string) => has.some((x) => x.member === id && x.unit === unit);
  return (
    <EditSheet tall title="新增小編" dirty={!!who} why={unit ? (who ? undefined : "先找一個人") : "先選中心"} saveLabel="加入" onSave={save} onClose={onClose}>
      {units.length > 1 ? (
        <Select
          label="哪一個中心"
          value={unit || null}
          options={units.map((u) => ({ key: u.id, label: u.name }))}
          onChange={(u) => {
            setUnit(u);
            setWho(null);
          }}
        />
      ) : null}
      {who ? (
        <>
          <ListRow
            title={who.name}
            subtitle={who.rank}
            leading={<Avatar name={who.name} src={who.avatar} />}
            right={
              <Text variant="callout" bold tone="accent">
                換一位
              </Text>
            }
            onPress={() => setWho(null)}
          />
          <FormBlock title="可以做什麼">
            {RIGHTS.map((r) => (
              <SwitchRow key={r.key} label={r.label} sub={r.sub} value={can[r.key]} onChange={(on) => setCan({ ...can, [r.key]: on })} />
            ))}
          </FormBlock>
        </>
      ) : (
        <>
          <Field kind="search" label="找人" value={q} onChange={setQ} disabled={!unit} placeholder={unit ? "打名字，兩個字以上" : "先選中心"} />
          {(data?.items ?? []).map((p) => (
            <ListRow key={p.id} title={p.name} subtitle={already(p.id) ? "已經是小編了" : p.rank} leading={<Avatar name={p.name} src={p.avatar} />} onPress={already(p.id) ? undefined : () => setWho(p)} />
          ))}
          {data && word.length > 1 && !data.items.length ? <Text tone="muted">這個中心找不到「{word}」。要先註冊、而且屬於這個中心才能當小編。</Text> : null}
        </>
      )}
    </EditSheet>
  );
}
