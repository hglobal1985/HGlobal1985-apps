/** 會員清單的篩選：選了馬上生效，關掉就看得到結果。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Chips, Select } from "@kit/ui";
import type { FormView } from "@shared/id-api.ts";
import type { RoleCode } from "@shared/member.ts";
import { type Filters, LACK_CHIPS, NONE, ONLY_CHIPS, type Only, ROLE_OPTIONS } from "./filters.ts";

const again = <T extends string>(now: T | "", v: T): T | "" => (now === v ? "" : v);
export function FilterSheet({ f, form, onChange, onClose }: { f: Filters; form: FormView | undefined; onChange: (f: Filters) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const set = (v: Partial<Filters>) => onChange({ ...f, ...v });
  return (
    <BottomSheet title="篩選會員" onClose={onClose} tall right={<Button size="small" variant="ghost" label="全部清掉" onPress={() => onChange({ ...NONE, text: f.text, kind: f.kind })} />}>
      <View style={{ gap: sp(18) }}>
        <Select label="中心" value={f.unit || null} options={[...(form?.centers ?? []).map((x) => ({ key: x.id, label: x.name, group: "寰宇" })), ...(form?.branches ?? []).map((x) => ({ key: x.id, label: x.name, group: form!.systems.find((s) => s.id === x.system)?.name }))]} onChange={(unit) => set({ unit })} onClear={() => set({ unit: "" })} placeholder="全部中心" />
        <Select label="系統" value={f.system || null} options={(form?.systems ?? []).map((x) => ({ key: x.id, label: x.name }))} onChange={(system) => set({ system })} onClear={() => set({ system: "" })} placeholder="全部系統" />
        <Select label="獎銜在這個以上" value={f.min || null} options={(form?.ranks ?? []).filter((r) => r.level > 0).map((r) => ({ key: r.code, label: r.name }))} onChange={(min) => set({ min })} onClear={() => set({ min: "" })} placeholder="全部獎銜" />
        <Chips<RoleCode> label="職務" options={ROLE_OPTIONS} value={(f.role || null) as RoleCode} onChange={(r) => set({ role: again(f.role, r) as RoleCode | "" })} />
        <Chips label="還缺什麼" options={LACK_CHIPS} value={f.lack} onChange={(v) => set({ lack: again(f.lack, v) })} />
        <Chips<Only> label="其他" options={ONLY_CHIPS} value={f.only} onChange={(v) => set({ only: again(f.only, v) })} />
      </View>
    </BottomSheet>
  );
}
