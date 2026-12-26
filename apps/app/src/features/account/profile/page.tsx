/**
 * 自己的基本資料（/me/settings/profile）：一眼看到填了什麼、哪些還沒填、哪些公開；按哪一列就改哪一列。
 * 通知裡的連結、通行證那一頁會帶 ?open=<哪一塊> 直接打開那個面板。
 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, Card, ErrorView, FormBlock, Icon, type IconName, ListRow, MemberOnly, personHref, Pill, Press, Screen, SkeletonRows, Text } from "@kit/ui";
import type { FormView, ProfileView } from "@shared/id-api.ts";
import AvatarSheet from "../avatar-sheet.tsx";
import { useForm, useProfile } from "../data.ts";
import { LifeChartView } from "../life-chart.tsx";
import { CoupleSheet } from "./couple-sheet.tsx";
import { FieldSheet } from "./field-sheet.tsx";
import { LinksSheet } from "./links-sheet.tsx";
import { NumbersSheet } from "./numbers-sheet.tsx";
import { lackOf, type Row, rowsOf, waitingSay } from "./rows.ts";
import { PicksSheet } from "./picks-sheet.tsx";
import { ShownSheet } from "./shown-sheet.tsx";
import { WhoSheet } from "./who-sheet.tsx";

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

/** 不是欄位的那幾塊；其他的字就是欄位的鍵。 */
const PARTS = { who: WhoSheet, shown: ShownSheet, links: LinksSheet, picks: PicksSheet } as const;
function Profile({ profile, form }: { profile: ProfileView; form: FormView }) {
  const asked = useLocalSearchParams<{ open?: string }>().open;
  const [open, setOpen] = useState<string | null>(asked ?? null);
  const close = () => setOpen(null);
  const lack = lackOf(form, profile);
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
      <Sheet open={open} profile={profile} form={form} onOpen={setOpen} onClose={close} />
    </>
  );
}
function Sheet({ open, profile, form, onOpen, onClose }: { open: string | null; profile: ProfileView; form: FormView; onOpen: (key: string) => void; onClose: () => void }) {
  if (!open) return null;
  const Part = PARTS[open as keyof typeof PARTS];
  if (Part) return <Part profile={profile} form={form} onClose={onClose} />;
  if (open === "avatar") return <AvatarSheet who={{ name: profile.name, avatar: profile.avatar, ...(profile.avatarFrom === "upload" ? { own: true } : {}) }} onClose={onClose} />;
  if (open === "couple") return <CoupleSheet profile={profile} onClose={onClose} onNumbers={() => onOpen("member_number")} />;
  if (open === "member_number") return profile.identity === "non_amway" ? null : <NumbersSheet profile={profile} form={form} onClose={onClose} />;
  const block = form.blocks.find((b) => rowsOf(form, profile, b.key).some((r) => r.keys.includes(open)));
  const row = block && rowsOf(form, profile, block.key).find((r) => r.keys.includes(open));
  // 網址帶的欄位已經停用，或他這種身分沒有：當成沒帶
  if (!row) return null;
  // 標題和第一欄的名稱一樣時（只改一欄）就寫它是哪一區的，不要同一句寫兩次
  const same = form.fields.find((f) => f.key === row.key)?.label === row.label;
  const title = same ? block.label.replace(/（.*）$/, "") : row.label;
  return <FieldSheet key={open} keys={row.keys} title={title} profile={profile} form={form} onClose={onClose} />;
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

const EXTRA: Record<string, (p: ProfileView, form: FormView) => { key: string; label: string; text: string | null; need?: boolean }[]> = {
  amway: (p, form) => [
    { key: "who", label: "我是", text: form.identities.find((x) => x.value === p.identity)?.label ?? null, need: !p.identity },
    ...(p.identity === "non_amway"
      ? []
      : [
          { key: "member_number", label: "會員編號", text: p.numbers.map((n) => (n.country === "TW" ? n.number : `${n.country}${n.number}`)).join("、") || (p.numberUnknown ? "還不知道，先用系統給的" : null) },
          { key: "couple", label: "夫妻", text: p.couple ? `${p.couple.name}（${p.couple.mode === "shared" ? "獎銜一起用" : "獎銜各自用"}）` : null },
        ]),
  ],
};
function Block({ group, title, profile, form, onOpen }: { group: string; title: string; profile: ProfileView; form: FormView; onOpen: (key: string) => void }) {
  const extra = EXTRA[group]?.(profile, form) ?? [];
  const list = rowsOf(form, profile, group);
  const life = group === "birthday" ? profile.life : null;
  if (!extra.length && !list.length) return null;
  const all = [...extra.map((x) => ({ waiting: null, shown: null, need: false, ...x })), ...list];
  return (
    <FormBlock title={title}>
      <View>
        {all.map((r, i) => (
          <OneRow key={r.key} row={r} line={i < all.length - 1} onPress={() => onOpen(r.key)} />
        ))}
      </View>
      {life?.chart ? <LifeChartView chart={life.chart} legend /> : null}
    </FormBlock>
  );
}
const EYE: Record<"some" | "none", { icon: IconName; say: string }> = { some: { icon: "eye-outline", say: "一部分公開" }, none: { icon: "eye-off-outline", say: "只有自己看得到" } };
/** 一列：上面小字是欄位名，下面是填的內容。沒公開的右邊有一個閉眼。 */
function OneRow({ row, line, onPress }: { row: Pick<Row, "label" | "text" | "waiting" | "need" | "shown">; line: boolean; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  const eye = row.text && row.shown && row.shown !== "all" ? EYE[row.shown] : null;
  return (
    <Press squeeze="row" onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(60), paddingVertical: sp(8), borderBottomWidth: line ? 1 : 0, borderBottomColor: c.border }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="callout" tone="muted">
          {row.label}
        </Text>
        <Text bold={!!row.text} tone={row.text ? "accent" : row.need ? "danger" : "muted"} lines={3}>
          {row.text ?? (row.need ? "還沒填，要填" : "還沒填")}
        </Text>
        {row.waiting ? <Pill tone="warning" icon="time-outline" label={`想改成「${row.waiting}」，等人確認`} /> : null}
      </View>
      {eye ? <Icon name={eye.icon} label={eye.say} size={20} color={c.textMuted} /> : null}
      <Icon name="chevron-forward" size={20} color={c.textMuted} />
    </Press>
  );
}
