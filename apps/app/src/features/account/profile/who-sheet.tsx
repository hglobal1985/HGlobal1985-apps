/** 換身分。換成事業經營者要有系統、中心、獎銜、上手，還沒填的就在這裡一起問；已經填的都留著。 */
import { useState } from "react";
import { EditSheet, Text } from "@kit/ui";
import type { EditValue, FormView, Identity, NamePerson, ProfileView } from "@shared/id-api.ts";
import { problemOf } from "../data.ts";
import { requiredFor } from "../form.ts";
import { FieldInput } from "../inputs/field.tsx";
import { hasValue } from "../inputs/values.ts";
import { WhoCards } from "../join/who.tsx";
import { useWhose } from "../whose.tsx";
import { changedOf, valuesOf } from "./rows.ts";

export function WhoSheet({ profile, form, onClose }: { profile: ProfileView; form: FormView; onClose: () => void }) {
  const whose = useWhose();
  const all = form.fields.map((f) => f.key);
  const [was] = useState(() => valuesOf(profile, all));
  const [values, setValues] = useState(was);
  const [who, setWho] = useState<Identity | null>(profile.identity);
  const [bad, setBad] = useState<{ field: string; text: string; same?: NamePerson[] } | null>(null);
  // 一開始就空著的才問；填了以後也留在畫面上，不會打一個字就不見
  const ask = who === profile.identity ? [] : form.fields.filter((f) => requiredFor(form, who).includes(f.key) && !hasValue(was[f.key]) && !profile.fields[f.key]?.waiting);
  const left = ask.filter((f) => !hasValue(values[f.key]));
  const save = async () => {
    try {
      await whose.save({ identity: who, fields: changedOf(was, Object.fromEntries(ask.map((f) => [f.key, values[f.key] ?? null]))) });
    } catch (e) {
      const p = problemOf(e);
      if (p.field) setBad({ field: p.field, text: p.text, same: p.choices });
      throw e;
    }
  };
  return (
    <EditSheet title={whose.name ? "他是哪一種" : "我是哪一種"} dirty={who !== profile.identity} why={left.length ? `還要填：${left.map((f) => f.label).join("、")}` : undefined} onSave={save} onClose={onClose}>
      <WhoCards title="換了身分，填過的資料都會留著" options={form.identities} value={who} onChange={setWho} />
      {ask.map((f) => (
        <FieldInput
          key={f.key} f={f} form={form} values={values} error={bad?.field === f.key ? bad.text : null} same={bad?.field === f.key ? bad.same : undefined}
          onChange={(k: string, v: EditValue) => (setBad(null), setValues((x) => ({ ...x, [k]: v })))}
        />
      ))}
      {ask.length && who === "business" && !whose.name ? (
        <Text variant="callout" tone="muted">
          中心和獎銜有人按過就會通知你。
        </Text>
      ) : null}
    </EditSheet>
  );
}
