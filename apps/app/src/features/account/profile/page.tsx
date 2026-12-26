/**
 * 自己的基本資料（/me/settings/profile）：一眼看到填了什麼、哪些還沒填、哪些公開；按哪一列就改哪一列。
 * 通知裡的連結、通行證那一頁會帶 ?open=<哪一塊> 直接打開那個面板。
 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Card, ErrorView, Icon, ListRow, MemberOnly, personHref, Press, Screen, SkeletonRows, Text } from "@kit/ui";
import type { FormView, ProfileView } from "@shared/id-api.ts";
import { useForm, useProfile } from "../data.ts";
import { Block } from "./blocks.tsx";
import { LinksSheet } from "./links-sheet.tsx";
import { PicksSheet } from "./picks-sheet.tsx";
import { lackOf, waitingSay } from "./rows.ts";
import { Sheet } from "./sheets.tsx";
import { ShownSheet } from "./shown-sheet.tsx";

export default function ProfilePage() {
  return (
    <MemberOnly title="登入後可以看自己的資料">
      <Load />
    </MemberOnly>
  );
}
function Load() {
  const { profile, fail, reload } = useProfile();
  const form = useForm();
  const again = () => Promise.all([reload(), form.reload()]);
  const bad = fail ?? form.fail;
  return (
    <Screen title="基本資料" up="/me/settings" onRefresh={again}>
      {profile && form.data ? <Profile profile={profile} form={form.data} /> : bad ? <ErrorView fail={bad} onRetry={again} /> : <SkeletonRows count={8} />}
    </Screen>
  );
}

/** 只有自己的頁才有的面板；其他的見 sheets.tsx。 */
const PARTS = { shown: ShownSheet, links: LinksSheet, picks: PicksSheet } as const;
function Profile({ profile, form }: { profile: ProfileView; form: FormView }) {
  const asked = useLocalSearchParams<{ open?: string }>().open;
  const [open, setOpen] = useState<string | null>(asked ?? null);
  const close = () => setOpen(null);
  const lack = lackOf(form, profile);
  const Part = PARTS[open as keyof typeof PARTS];
  return (
    <>
      <Me profile={profile} form={form} onAvatar={() => setOpen("avatar")} />
      {lack.length ? (
        <Card gap={2}>
          <Text variant="headline" role="heading">
            還差 {lack.length} 項
          </Text>
          {lack.map((x, i) => (
            <ListRow key={x.key} title={x.label} subtitle={x.why} icon="alert-circle-outline" onPress={() => setOpen(x.key)} dense line={i < lack.length - 1} />
          ))}
        </Card>
      ) : null}
      <Card gap={2}>
        <ListRow icon="eye-outline" title="公開哪些資料" subtitle="選你的個人頁上要給人看什麼" onPress={() => setOpen("shown")} line />
        <ListRow icon="share-social-outline" title="社群連結" subtitle="LINE、臉書、IG…放在你的個人頁" onPress={() => setOpen("links")} line />
        <ListRow icon="star-outline" title="推薦給大家" subtitle="挑幾份清單、幾門課放在你的個人頁" onPress={() => setOpen("picks")} />
      </Card>
      {form.blocks.map((b) => (
        <Block key={b.key} group={b.key} title={b.label} profile={profile} form={form} onOpen={setOpen} />
      ))}
      {Part ? <Part profile={profile} form={form} onClose={close} /> : <Sheet open={open} profile={profile} form={form} onOpen={setOpen} onClose={close} />}
    </>
  );
}
/** 最上面：大頭照、名字、身分，中心和獎銜現在是什麼。 */
function Me({ profile, form, onAvatar }: { profile: ProfileView; form: FormView; onAvatar: () => void }) {
  const { c, sz, sp } = useTheme();
  const waiting = waitingSay(form, profile);
  const say = [profile.fields.rank, profile.fields.education_center].flatMap((f) => (f?.text ? [f.text] : []));
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        <Press label="換大頭照" onPress={onAvatar}>
          <Avatar name={profile.name} src={profile.avatar} size={84} />
          <View style={{ position: "absolute", right: -2, bottom: -2, width: sz(32), height: sz(32), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.accent, borderWidth: 2, borderColor: c.surface }}>
            <Icon name="camera-outline" size={18} color={c.textOnAccent} />
          </View>
        </Press>
        <View style={{ flex: 1, minWidth: 0, gap: sp(4) }}>
          <Text variant="title">{profile.name}</Text>
          {say.length ? <Text tone="muted">{say.join("・")}</Text> : null}
          <Press href={personHref(profile)} style={{ flexDirection: "row", alignItems: "center", minHeight: sz(36) }}>
            <Text variant="callout" bold tone="accent">
              看我的個人頁
            </Text>
            <Icon name="chevron-forward" size={16} color={c.accentText} />
          </Press>
        </View>
      </View>
      {waiting ? (
        <View role="status" style={{ flexDirection: "row", alignItems: "center", gap: sp(8), padding: sp(10), borderRadius: 12, backgroundColor: c.warningSoft }}>
          <Icon name="time-outline" size={22} color={c.warning} />
          <Text variant="callout" style={{ flex: 1, color: c.warning }}>
            {waiting}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}
