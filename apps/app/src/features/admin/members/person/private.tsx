/** 電話、生日、信箱：按了才拿，看一次留一筆紀錄。只能看，要改請他自己改。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { Button, flashText, FormBlock, ListRow } from "@kit/ui";
import { dayText } from "@shared/time.ts";

type Private = { phone: string | null; birthday: string | null; email: string | null; logins: { provider: string; name: string; email: string | null }[] };
export function Contact({ id }: { id: string }) {
  const [d, setD] = useState<Private | null>(null);
  const [busy, setBusy] = useState(false);
  const look = async () => {
    setBusy(true);
    try {
      setD(await api<Private>("POST", "/id/people/private", { id }));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  if (!d)
    return (
      <FormBlock title="聯絡資料" hint="看一次會留一筆紀錄。要改請他自己到「基本資料」改。">
        <Button fullWidth variant="secondary" icon="eye-outline" label="看電話、生日、信箱" loading={busy} onPress={() => void look()} />
      </FormBlock>
    );
  const mails = [...new Set([d.email, ...d.logins.map((l) => l.email)].filter((x): x is string => !!x))];
  return (
    <FormBlock title="聯絡資料">
      <View>
        <ListRow icon="call-outline" title={d.phone ?? "沒有填電話"} href={d.phone ? `tel:${d.phone.replace(/[^\d+]/g, "")}` : undefined} line />
        <ListRow icon="gift-outline" title={d.birthday ? dayText(d.birthday) : "沒有填生日"} line />
        {mails.length ? mails.map((m) => <ListRow key={m} icon="mail-outline" title={m} href={`mailto:${m}`} />) : <ListRow icon="mail-outline" title="沒有信箱" />}
      </View>
    </FormBlock>
  );
}
