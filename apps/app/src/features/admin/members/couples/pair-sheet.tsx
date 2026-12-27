/** 後台的夫妻：綁在一起、誰寫在前面、獎銜一起用還是各自維持、解除。改了馬上生效，兩位都收到通知。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Chips, EditSheet, Field, flashText, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { ONE_NOTE } from "../../../account/profile/couple-sheet.tsx";
import { act, freshId } from "../data.ts";
import { FindMember } from "../find.tsx";
import { type Pair, together } from "./pair.ts";

const MODES = [{ key: "shared" as const, label: "一起用比較高的" }, { key: "separate" as const, label: "各自用自己的" }];
const tailsOf = (p: Pair): string[] => p.people.flatMap((x) => (x.code && /-[1-9]$/.test(x.code) ? [x.code] : [])).sort();
/** 現在誰是 -1；還沒分開的是 null。 */
const oneOf = (p: Pair): string | null => (tailsOf(p).length === 2 ? p.people.find((x) => x.code === tailsOf(p)[0])!.id : null);
export function PairSheet({ pair, onClose }: { pair: Pair; onClose: () => void }) {
  const { sp } = useTheme();
  // 解除以後資料馬上變了：開著的這一張要留著原本的樣子滑下去
  const [was] = useState(pair);
  const [v, setV] = useState({ mode: was.mode, first: was.first, label: was.label ?? "", one: oneOf(was) ?? "" });
  const tails = tailsOf(was);
  const put = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const dirty = v.mode !== was.mode || v.first !== was.first || v.one !== (oneOf(was) ?? "") || v.label.trim() !== (was.label ?? "");
  const save = async () => {
    const r = await api<Saved>("POST", "/id/couples/set", { id: was.people[0].id, mode: v.mode, first: v.first, label: v.label.trim(), ...(v.one !== (oneOf(was) ?? "") ? { one: v.one } : {}) });
    if (r.undo) undoBar(r.undo, freshId);
    else flashText("改好了");
    freshId();
  };
  return (
    <EditSheet title="夫妻綁定" subtitle={was.since ? `${was.since.slice(0, 10).replaceAll("-", "/")} 開始` : undefined} dirty={dirty} onSave={save} onClose={onClose}>
      <Chips label="獎銜" value={v.mode} options={MODES} onChange={(mode) => put({ mode })} />
      {v.one ? (
        <View style={{ gap: sp(6) }}>
          <Chips label={`對外的會員編號，誰是 -${tails[0]!.at(-1)}`} value={v.one} options={was.people.map((p) => ({ key: p.id, label: p.name }))} onChange={(one) => put({ one })} />
          <Text bold>{was.people.map((p) => `${p.name} ${p.id === v.one ? tails[0] : tails[1]}`).join("\n")}</Text>
          {v.one !== oneOf(was) ? (
            <Text variant="callout" tone="muted">
              {ONE_NOTE}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Chips label="誰寫在前面" value={v.first} options={was.people.map((p) => ({ key: p.id, label: p.name }))} onChange={(first) => put({ first })} />
      <Field label="兩個人合起來的稱呼（選填）" value={v.label} onChange={(label) => put({ label })} max={30} placeholder="例如：示範夫婦" />
      <View style={{ gap: sp(4) }}>
        <Text variant="callout" tone="muted">
          名單上會寫成
        </Text>
        <Text variant="headline">{together({ ...was, first: v.first, label: v.label })}</Text>
      </View>
      <End id={was.people[0].id} />
    </EditSheet>
  );
}
function End({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const close = useSheetDismiss();
  const end = async () => {
    setBusy(true);
    if (await act("couples/end", { id }, "解除了")) close();
    else setBusy(false);
  };
  return <Button variant="danger" icon="unlink-outline" label="解除夫妻綁定" sub="獎銜各自回到原本的" loading={busy} onPress={() => void end()} />;
}

type One = { id: string; name: string };
/** 把兩個人綁在一起。沒有給 a 就先選第一位。 */
export function BindSheet({ a: given, onClose }: { a?: One; onClose: () => void }) {
  const [a, setA] = useState<One | null>(given ?? null);
  return (
    <BottomSheet title="綁定夫妻" subtitle={a ? `${a.name}的另一半是誰` : "先選其中一位"} tall onClose={onClose}>
      {a ? <Other a={a} /> : <FindMember all label="第一位" onPick={setA} autoFocus />}
    </BottomSheet>
  );
}
function Other({ a }: { a: One }) {
  const close = useSheetDismiss();
  const [busy, setBusy] = useState(false);
  const bind = async (b: string | { name: string }, name: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<Saved>("POST", "/id/couples/bind", { a: a.id, b });
      close();
      if (r.undo) undoBar(r.undo, freshId);
      else flashText(`${a.name}和${name}綁在一起了`);
      freshId();
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  return (
    <FindMember
      all autoFocus label="另一半" skip={[a.id]} hint="還沒註冊的也可以。按了馬上綁在一起，獎銜一起用比較高的，之後可以改。"
      onPick={(p) => void bind(p.id, p.name)} onNew={(name) => void bind({ name }, name)} newLabel="還沒有這個人，新增後綁定"
    />
  );
}
