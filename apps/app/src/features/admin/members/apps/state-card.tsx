/** 開著、暫停登入、整款停用；沒有會員用過的可以刪除登記。 */
import { useState } from "react";
import { go } from "@kit/layers";
import { Button, confirmDanger, EditSheet, Field, FormBlock, ListRow, Select, Text } from "@kit/ui";
import type { AppView } from "@shared/id-api.ts";
import { SureNote } from "./key-card.tsx";
import { APPS, onePath, STATE } from "./say.ts";
import { confirmMe, sureAct, useMyKeys } from "./sure.ts";

export function StateCard({ a }: { a: AppView }) {
  const mine = useMyKeys();
  const back = onePath(a.id);
  const [open, setOpen] = useState(false);
  const first = async (run: () => unknown) => void (mine.data?.confirmed === false ? await confirmMe(back) : await run());
  const drop = async () => {
    if (!(await confirmDanger(`刪除「${a.name}」的登記？`, "鑰匙、轉回的網址都會一起不見，救不回來。", "刪除登記"))) return;
    if (await sureAct(back, "apps/drop", { id: a.id, ok: "ok" }, "刪除了")) go(APPS, "back");
  };
  const why = a.id === "learn" ? "後台就在這裡面，不能刪" : a.members ? `有 ${a.members} 位會員用過，不能刪；不用了就改成停用` : "";
  return (
    <FormBlock title="開著還是停用">
      <ListRow dense title={STATE[a.state].label} subtitle={STATE[a.state].say} onPress={() => void first(() => setOpen(true))} />
      <SureNote confirmed={!!mine.data?.confirmed} />
      <Button fullWidth size="small" variant="ghost" icon="trash-outline" label="刪除這款 App 的登記" disabled={!!why} onPress={() => void first(drop)} />
      {why ? (
        <Text variant="caption" tone="muted">
          {why}。
        </Text>
      ) : null}
      {open ? <StateSheet a={a} onClose={() => setOpen(false)} /> : null}
    </FormBlock>
  );
}
function StateSheet({ a, onClose }: { a: AppView; onClose: () => void }) {
  const [state, setState] = useState(a.state);
  const [why, setWhy] = useState(a.why ?? "");
  const list = (["on", "paused", "off"] as const).map((x) => ({ key: x, label: STATE[x].label, sub: STATE[x].say, ...(x === "off" && a.id === "learn" ? { why: "後台就在行動大學裡面，不能整款停用" } : {}) }));
  return (
    <EditSheet
      title={a.name} saveLabel="確定" dirty={state !== a.state || why !== (a.why ?? "")} onClose={onClose}
      onSave={async () => !!(await sureAct(onePath(a.id), "apps/state", { id: a.id, state, why: state === "on" ? "" : why.trim() }, "改好了，馬上生效"))}
    >
      <Select label="這款 App" value={state} options={list} onChange={setState} hint={STATE[state].say} />
      {state === "on" ? null : <Field label="原因（選填）" value={why} onChange={setWhy} max={100} placeholder="例：今晚搬家，十點恢復" hint={state === "paused" ? "想登入的會員會看到這一句。" : "只有後台看得到。"} />}
    </EditSheet>
  );
}
