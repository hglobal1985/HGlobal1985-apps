/** 改一列（一欄，或幾欄一起）：存了馬上生效；中心和獎銜要有人按過才會換成新的。 */
import { useState } from "react";
import { api } from "@kit/data";
import { Button, EditSheet, SwitchRow, Text } from "@kit/ui";
import type { EditValue, FormView, NamePerson, ProfileView } from "@shared/id-api.ts";
import { problemOf } from "../data.ts";
import { FieldInput } from "../inputs/field.tsx";
import { asText } from "../inputs/values.ts";
import { useWhose } from "../whose.tsx";
import { changedOf, valuesOf } from "./rows.ts";

const REVIEWED = new Set(["education_center", "rank"]);
type Props = { keys: string[]; title: string; profile: ProfileView; form: FormView; onClose: () => void };
export function FieldSheet({ keys, title, profile, form, onClose }: Props) {
  const whose = useWhose();
  const fields = keys.flatMap((k) => form.fields.find((f) => f.key === k) ?? []);
  const hideable = fields.filter((f) => f.canHide).map((f) => f.key);
  const [was] = useState(() => valuesOf(profile, keys));
  const [wasShown] = useState(() => hideable.some((k) => profile.fields[k]?.shown));
  const [values, setValues] = useState(was);
  const [shown, setShown] = useState(wasShown);
  const [bad, setBad] = useState<{ field: string; same?: NamePerson[] } | null>(null);
  const changed = changedOf(was, values);
  const dirty = Object.keys(changed).length > 0 || shown !== wasShown;
  const set = (key: string, v: EditValue) => {
    if (bad?.field === key) setBad(null);
    setValues((x) => ({ ...x, [key]: v }));
  };
  const save = async () => {
    try {
      await whose.save({
        ...(Object.keys(changed).length ? { fields: changed } : {}), ...(shown === wasShown ? {} : { shown: Object.fromEntries(hideable.map((k) => [k, shown])) }),
      });
    } catch (e) {
      const { field, choices } = problemOf(e);
      if (field) setBad({ field, same: choices });
      throw e;
    }
  };
  return (
    <EditSheet title={title} dirty={dirty} onSave={save} onClose={onClose}>
      {fields.map((f) => (
        <FieldInput key={f.key} f={f} form={form} values={values} onChange={set} same={bad?.field === f.key ? bad.same : undefined} />
      ))}
      {keys.includes("motto") && !whose.name ? <Motto now={asText(values.motto)} onPick={(m) => set("motto", m)} /> : null}
      {whose.name ? (
        <Text variant="callout" tone="muted">
          改了馬上生效，不用審核；他會收到一則通知。
        </Text>
      ) : profile.identity === "business" && keys.some((k) => REVIEWED.has(k)) ? (
        <Text variant="callout" tone="muted">
          換新的中心、獎銜要有人按過才會生效；還沒按之前，照原本的。
        </Text>
      ) : null}
      {hideable.length ? <SwitchRow icon={shown ? "eye-outline" : "eye-off-outline"} label={whose.name ? "公開在他的個人頁" : "公開在我的個人頁"} sub={shown ? "大家都看得到" : whose.name ? "只有他和管理的人看得到" : "只有自己和管理的人看得到"} value={shown} onChange={setShown} /> : null}
    </EditSheet>
  );
}
/** 想不到寫什麼：幫他換一句。 */
function Motto({ now, onPick }: { now: string; onPick: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const ask = () => {
    setBusy(true);
    void api<{ motto: string }>("POST", "/id/me/motto", { now })
      .then((r) => onPick(r.motto))
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };
  return <Button variant="secondary" icon="sparkles-outline" label={now ? "換一句" : "幫我想一句"} loading={busy} onPress={ask} />;
}
