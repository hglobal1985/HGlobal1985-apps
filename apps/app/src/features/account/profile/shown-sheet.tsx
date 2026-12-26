/** 名片上要給人看什麼：一欄一個開關，按了就生效。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put } from "@kit/data";
import { BottomSheet, FormBlock, flashText, SwitchRow, Text } from "@kit/ui";
import type { FormView, ProfileView, Saved } from "@shared/id-api.ts";
import { PROFILE } from "../data.ts";
import { fieldsFor } from "../form.ts";
import { sayOf } from "./rows.ts";

type Props = { profile: ProfileView; form: FormView; onClose: () => void };
export function ShownSheet({ profile, form, onClose }: Props) {
  // 先照按的樣子變，伺服器說不行再變回來
  const [now, setNow] = useState<Record<string, boolean>>({});
  const flip = async (key: string, shown: boolean) => {
    setNow((x) => ({ ...x, [key]: shown }));
    try {
      const r = await api<Saved & { profile: ProfileView }>("POST", "/id/me/shown", { shown: { [key]: shown } });
      put(PROFILE, { profile: r.profile });
    } catch (e) {
      flashText(errorText(e), "bad");
      setNow(({ [key]: _, ...rest }) => rest);
    }
  };
  const fields = fieldsFor(form, profile.identity).filter((f) => f.canHide);
  return (
    <BottomSheet title="公開哪些資料" subtitle="關掉的，只有自己和管理的人看得到" onClose={onClose} tall>
      <Text variant="callout" tone="muted">
        這裡管的是你的個人頁。名字和大頭照一定看得到。
      </Text>
      {form.blocks.map((b) => {
        const mine = fields.filter((f) => f.group === b.key);
        return mine.length ? (
          <FormBlock key={b.key} title={b.label}>
            <View>
              {mine.map((f) => (
                <SwitchRow key={f.key} label={f.label} sub={sayOf(f.key, profile) ?? "還沒填"} value={now[f.key] ?? !!profile.fields[f.key]?.shown} onChange={(v) => void flip(f.key, v)} />
              ))}
            </View>
          </FormBlock>
        ) : null;
      })}
    </BottomSheet>
  );
}
