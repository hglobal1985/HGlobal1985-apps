/** 做一張邀請卡。沒有填的就讓朋友自己填；中心先放我的，因為多半是邀到自己中心。 */
import { useState } from "react";
import { View } from "react-native";
import { api } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Chips, EditSheet, Field, Select, SkeletonRows, Stepper, Text } from "@kit/ui";
import type { FormView, Identity, InviteCard, ProfileView } from "@shared/id-api.ts";
import { useForm, useProfile } from "../data.ts";

const DAYS = [
  { key: "7", label: "7 天" },
  { key: "30", label: "30 天" },
  { key: "90", label: "90 天" },
  { key: "365", label: "一年" },
] as const;
type Draft = { name: string; identity: Identity; center: string | null; rank: string | null; uses: number; days: (typeof DAYS)[number]["key"]; note: string };
type Props = { onClose: () => void; onMade: (card: InviteCard, cards: InviteCard[]) => void };

export function CardSheet(props: Props) {
  const form = useForm().data;
  const { profile } = useProfile();
  if (form && profile) return <Body {...props} form={form} profile={profile} />;
  return (
    <EditSheet title="做一張邀請卡" dirty={false} onSave={() => undefined} onClose={props.onClose}>
      <SkeletonRows count={4} />
    </EditSheet>
  );
}
const centerOf = (p: ProfileView): string | null => (p.fields.education_center?.value as { id?: string | null } | null | undefined)?.id ?? null;

function Body({ form, profile, onClose, onMade }: Props & { form: FormView; profile: ProfileView }) {
  const { sp } = useTheme();
  const [v, setV] = useState<Draft>({ name: "", identity: "business", center: centerOf(profile), rank: null, uses: 1, days: "30", note: "" });
  const [touched, setTouched] = useState(false);
  const set = (more: Partial<Draft>) => {
    setTouched(true);
    setV({ ...v, ...more });
  };
  const business = v.identity === "business";
  const save = async () => {
    const r = await api<{ card: InviteCard; cards: InviteCard[] }>("POST", "/id/me/cards/make", {
      name: v.name.trim(), identity: v.identity, note: v.note.trim(), uses: v.uses, days: Number(v.days), ...(business ? { center: v.center ? { id: v.center } : null, rank: v.rank } : {}),
    });
    onMade(r.cards.find((x) => x.id === r.card.id) ?? r.card, r.cards);
  };
  return (
    <EditSheet title="做一張邀請卡" subtitle="沒填的讓朋友自己填" tall scroll dirty={touched} always saveLabel="做好，傳給朋友" onSave={save} onClose={onClose}>
      <Field label="朋友的名字" value={v.name} onChange={(name) => set({ name })} max={50} placeholder="例：王範例" clearable />
      <View style={{ gap: sp(6) }}>
        <Text variant="callout" bold>
          他是
        </Text>
        <Chips options={form.identities.map((x) => ({ key: x.value, label: x.label }))} value={v.identity} onChange={(identity) => set({ identity })} />
      </View>
      {business ? (
        <>
          <Select label="中心" value={v.center} options={form.centers.map((x) => ({ key: x.id, label: x.name }))} onChange={(center) => set({ center })} onClear={() => set({ center: null })} />
          <Select label="獎銜" value={v.rank} options={form.ranks.map((x) => ({ key: x.code, label: x.name }))} onChange={(rank) => set({ rank })} onClear={() => set({ rank: null })} />
        </>
      ) : null}
      <Stepper label="給幾個人用" value={v.uses} unit="人" min={1} max={200} onChange={(uses) => set({ uses })} hint={v.uses > 1 ? "這麼多人都可以從同一張註冊" : "用過一次就失效"} />
      <View style={{ gap: sp(6) }}>
        <Text variant="callout" bold>
          多久內有效
        </Text>
        <Chips options={[...DAYS]} value={v.days} onChange={(days) => set({ days })} />
      </View>
      <Field label="備註（只有你看得到）" value={v.note} onChange={(note) => set({ note })} max={200} placeholder="例：週三晚上認識的" clearable />
    </EditSheet>
  );
}
