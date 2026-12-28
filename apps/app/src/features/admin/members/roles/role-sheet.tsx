/** 給一位會員職務，或拿掉。按了馬上生效；能給哪些、哪幾個中心，看自己的職務（shared 的 grantable）。 */
import { useState } from "react";
import { View } from "react-native";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, FormBlock, ListRow, Select, Text } from "@kit/ui";
import type { ProfileRole } from "@shared/id-api.ts";
import { grantable, ROLE_LABEL, type RoleCode } from "@shared/member.ts";
import { useForm } from "../../../account/data.ts";
import { act } from "../data.ts";
import { isHqRole, ROLE_LIST, ROLE_SAY, whyNotGive } from "./roles.ts";

type Props = { who: { id: string; name: string }; roles: readonly ProfileRole[]; onClose: () => void };
export function RoleSheet({ who, roles, onClose }: Props) {
  const { sp } = useTheme();
  const mine = grantable(useViewer());
  const centers = (useForm().data?.centers ?? []).filter((x) => !mine.units || mine.units.includes(x.id));
  const [role, setRole] = useState<RoleCode | null>(null);
  // 只能管一個中心的（會長、總編輯）不用選
  const [picked, setUnit] = useState<string | null>(null);
  const unit = mine.units?.length === 1 ? mine.units[0]! : picked;
  const [busy, setBusy] = useState("");
  const hq = !!role && isHqRole(role);
  const why = !role ? "先選一種職務" : !hq && !unit ? "先選中心" : roles.some((r) => r.role === role && (hq || r.unit === unit)) ? "他已經有這個職務了" : undefined;
  const run = async (key: string, body: object, say: string) => {
    setBusy(key);
    const ok = await act("roles/set", { member: who.id, ...body }, say);
    setBusy("");
    if (ok && key === "add") setRole(null);
  };
  return (
    <BottomSheet title="職務" subtitle={who.name} tall onClose={onClose}>
      <FormBlock title="現在的職務">
        {roles.length ? (
          <View>
            {roles.map((r, i) => {
              const key = `${r.role}|${r.unit ?? ""}`;
              const no = !mine.roles.includes(r.role) || (!!mine.units && !mine.units.includes(r.unit ?? ""));
              return (
                <ListRow
                  key={key} title={ROLE_LABEL[r.role]} subtitle={r.unitName ?? (isHqRole(r.role) ? "總部" : "沒有寫是哪一個中心")} line={i < roles.length - 1}
                  right={<Button size="small" variant="ghost" label="拿掉" disabled={no || !!busy} loading={busy === key} onPress={() => void run(key, { role: r.role, unit: r.unit ?? "", on: false }, "拿掉了")} />}
                />
              );
            })}
          </View>
        ) : (
          <Text tone="muted">還沒有職務。</Text>
        )}
      </FormBlock>
      <FormBlock title="加一個職務" hint="給了就生效，不會另外通知他。">
        <Select<RoleCode> label="職務" value={role} placeholder="選一種" options={ROLE_LIST.map((r) => ({ key: r, label: ROLE_LABEL[r], sub: ROLE_SAY[r], ...(mine.roles.includes(r) ? {} : { why: whyNotGive(r) }) }))} onChange={setRole} />
        {role && !hq ? <Select label="哪一個中心" value={unit} placeholder="選中心" options={centers.map((x) => ({ key: x.id, label: x.name }))} onChange={setUnit} /> : null}
        <View style={{ paddingTop: sp(4) }}>
          <Button fullWidth label="給他這個職務" why={why} loading={busy === "add"} onPress={() => void run("add", { role, unit: hq ? "" : unit, on: true }, "給好了")} />
        </View>
      </FormBlock>
    </BottomSheet>
  );
}
