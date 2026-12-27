/** 批次修改的欄位：一欄一個開關，打開才會改，沒打開的寫「不改」。選中心、獎銜、上手用填資料那一套選擇器。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Chips, Fold, SwitchRow, Text } from "@kit/ui";
import type { EditValue, FormField, FormView, Identity, IdProblem } from "@shared/id-api.ts";
import { FieldInput } from "../../../account/inputs/field.tsx";
import { WhoCards } from "../../../account/join/who.tsx";
import { bulkFields, canClear, type Draft, nameOf, offWhy, type Row, valuesOf, WHO, whoOf } from "./plan.ts";

export type Trouble = ({ text: string } & IdProblem) | null;
type Props = { form: FormView; d: Draft; onChange: (next: Draft) => void; can: (keys: readonly string[]) => boolean; /** 總部才能把人改成「訪客（無安麗會員）」。 */ hq: boolean; bad: Trouble };

export function Fields({ form, d, onChange, can, hq, bad }: Props) {
  const { main, more } = bulkFields(form, can);
  const [open, setOpen] = useState(() => more.some((f) => d[f.key]));
  const put = (key: string, r: Row | null) => {
    const { [key]: _old, ...rest } = d;
    onChange(r ? { ...rest, [key]: r } : rest);
  };
  const line = (f: FormField) => <One key={f.key} f={f} form={form} d={d} put={(r) => put(f.key, r)} bad={bad?.field === f.key ? bad : null} />;
  const n = more.filter((f) => d[f.key]).length;
  return (
    <View>
      {can(["who"]) ? <Who form={form} hq={hq} d={d} put={(r) => put(WHO, r)} bad={bad?.field === WHO ? bad.text : null} /> : null}
      {main.map(line)}
      {more.length ? (
        <Fold title="其他欄位" sub={more.slice(0, 4).map(nameOf).join("、") + (more.length > 4 ? "…" : "")} count={n || null} open={open} onOpen={setOpen}>
          <View>{more.map(line)}</View>
        </Fold>
      ) : null}
    </View>
  );
}
function Who({ form, hq, d, put, bad }: { form: FormView; hq: boolean; d: Draft; put: (r: Row | null) => void; bad: string | null }) {
  const { sp } = useTheme();
  const on = !!d[WHO];
  const options = form.identities.filter((x) => hq || x.value !== "non_amway");
  return (
    <View style={{ gap: sp(8), paddingBottom: on ? sp(12) : 0 }}>
      <SwitchRow label="身分" sub={on ? undefined : "不改"} value={on} onChange={(v) => put(v ? { mode: "set", value: null } : null)} />
      {on ? <WhoCards title="改成哪一種" options={options} value={whoOf(d)} onChange={(v: Identity) => put({ mode: "set", value: v })} error={bad} /> : null}
    </View>
  );
}
/** 只打字也收，但是要提醒：打到一半就發布，會把那幾個字記在每一位身上。 */
const PICK_HIM = "點一下名單上的人，才會接到他；只打字的話，會照字記在每一位身上";
const HOW = [{ key: "set" as const, label: "改成" }, { key: "clear" as const, label: "清空" }];
function One({ f, form, d, put, bad }: { f: FormField; form: FormView; d: Draft; put: (r: Row | null) => void; bad: Trouble }) {
  const { sp } = useTheme();
  const off = offWhy(f, d, form);
  const r = off ? undefined : d[f.key];
  const name = nameOf(f);
  return (
    <View style={{ gap: sp(8), paddingBottom: r ? sp(12) : 0 }}>
      <SwitchRow label={name} sub={r ? undefined : "不改"} why={off ?? undefined} value={!!r} onChange={(v) => put(v ? { mode: "set", value: null } : null)} />
      {r && canClear(f) ? <Chips options={HOW} label={undefined} value={r.mode} onChange={(mode) => put({ mode, value: r.value })} /> : null}
      {r?.mode === "clear" ? (
        <Text variant="callout" tone="muted">
          這幾位的「{name}」會變成空的
        </Text>
      ) : r ? (
        <FieldInput f={{ ...f, label: `${name}改成`, help: f.type === "person" ? PICK_HIM : f.type === "tags" ? f.help : null }} form={form} values={valuesOf(d)} onChange={(_, v: EditValue) => put({ mode: "set", value: v })} error={bad?.text} same={bad?.choices} />
      ) : null}
    </View>
  );
}
