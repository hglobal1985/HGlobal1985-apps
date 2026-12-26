/**
 * 第一次填資料（/me/join）：名字、身分；事業經營者再填系統、中心、獎銜、上手。其他欄位用到再問。
 * 從邀請連結來的，先照邀請他的人帶好；填到一半的留在這支手機，下次打開接著填。
 */
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { type ScrollViewInstance, View } from "react-native";
import { api } from "@kit/data";
import { go, leavePage, useUnsaved } from "@kit/layers";
import { safeBack } from "@kit/session/core.ts";
import { kv } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, ErrorView, flashText, MemberOnly, Press, Screen, SkeletonRows, Text } from "@kit/ui";
import type { EditValue, FormView, NamePerson, ProfileView, Saved } from "@shared/id-api.ts";
import { INVITE_CODE } from "@shared/invite.ts";
import { PRIVACY_VER } from "@shared/privacy.ts";
import { problemOf, took, useForm, useProfile } from "../data.ts";
import { FieldInput } from "../inputs/field.tsx";
import { dropRef, inviteRef } from "../invite/ref.ts";
import { askedFields, type Draft, draftKey, type Fill, firstValues, lacking, packDraft, payload, readDraft } from "./draft.ts";
import { WhoCards } from "./who.tsx";

type Came = { by: { id: string; name: string; avatar: string | null } | null; fill: Fill };
const NOBODY: Came = { by: null, fill: { fields: {} } };

export default function JoinPage() {
  return (
    <MemberOnly title="登入後填寫基本資料" body="填好就能看課、報名、留言。">
      <Load />
    </MemberOnly>
  );
}
function Load() {
  const { profile, fail, reload } = useProfile();
  const form = useForm();
  const came = useCame(!!profile?.needsSetup);
  const back = useBack();
  // 已經填過的人走到這裡：去改資料的那一頁。
  const done = !!profile && !profile.needsSetup;
  useEffect(() => {
    if (done) go(back === "/" ? "/me/settings/profile" : back, "replace");
  }, [done, back]);
  if (profile && form.data && came && !done) return <Fillin profile={profile} form={form.data} came={came} back={back} />;
  const bad = fail ?? form.fail;
  return (
    <Screen title="填寫基本資料" up="/home" crown>
      {bad && !done ? <ErrorView fail={bad} onRetry={() => Promise.all([reload(), form.reload()])} /> : <SkeletonRows count={5} />}
    </Screen>
  );
}
const useBack = (): string => safeBack(useLocalSearchParams<{ back?: string }>().back);

/** 從誰的邀請來的：問一次，拿到可以先幫他帶好的。問不到就當成沒有，不擋著他填。 */
function useCame(want: boolean): Came | null {
  const [came, setCame] = useState<Came | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!want || asked.current) return;
    asked.current = true;
    const ref = inviteRef();
    void api<Came>("POST", "/id/me/invited", ref ? { [INVITE_CODE.test(ref) ? "code" : "card"]: ref } : {}).then(setCame, () => setCame(NOBODY));
  }, [want]);
  return came;
}

function Fillin({ profile, form, came, back }: { profile: ProfileView; form: FormView; came: Came; back: string }) {
  const { sp } = useTheme();
  const key = draftKey(profile.id);
  const [d, setD] = useState<Draft>(() => firstValues(form, profile, readDraft(kv.get(key), Date.now()), came.fill));
  const [touched, setTouched] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<{ field: string; text: string; same?: NamePerson[] } | null>(null);
  const box = useRef<ScrollViewInstance | null>(null);
  const tops = useRef<Record<string, number>>({});
  const left = lacking(form, d, profile.waiting.map((w) => (w === "center" ? "education_center" : w)));

  const change = (next: Draft) => {
    setD(next);
    setTouched(true);
    kv.set(key, packDraft(next, Date.now()));
  };
  const set = (k: string, v: EditValue) => {
    if (bad?.field === k) setBad(null);
    change({ ...d, values: { ...d.values, [k]: v } });
  };
  const see = (k: string) => box.current?.scrollTo({ y: Math.max(0, (tops.current[k] ?? 0) - 24), animated: true });
  const discard = () => kv.del(key);
  // 填到一半離開：內容已經在這支手機裡，問一句要留著還是不要。
  useUnsaved(touched && !busy, { save: () => undefined, saveLabel: "存起來", discard, up: "/home" });

  const send = async () => {
    setTried(true);
    if (left.length) return void (see(left[0]!), flashText(`還有 ${left.length} 格沒填`, "bad"));
    setBusy(true);
    try {
      const r = await api<Saved & { profile: ProfileView }>("POST", "/id/me/setup", { ...payload(form, d), notice: PRIVACY_VER });
      kv.del(key);
      dropRef();
      await took({ ...r, undo: undefined }, r.profile.waiting.length ? "填好了！中心和獎銜有人按過就會通知你" : "填好了，歡迎！");
      // 等「還沒存」的攔截收掉再走
      setTimeout(() => (back === "/" ? leavePage("/home") : go(back, "replace")), 0);
    } catch (e) {
      const p = problemOf(e);
      if (p.field) (setBad({ field: p.field, text: p.text, same: p.choices }), see(p.field));
      flashText(p.text || "沒有存成功，請再按一次", "bad");
      setBusy(false);
    }
  };
  const errorOf = (k: string): string | null => (bad?.field === k ? bad.text : tried && left.includes(k) ? "這一格要填" : null);
  const name = form.fields.find((f) => f.key === "legal_name");
  const place = (k: string) => ({ onLayout: (e: { nativeEvent: { layout: { y: number } } }) => void (tops.current[k] = e.nativeEvent.layout.y) });
  return (
    <Screen
      title="填寫基本資料"
      up="/home"
      crown
      gap={20}
      scrollRef={box}
      footer={<Button fullWidth label="完成" sub={left.length ? `還有 ${left.length} 格` : undefined} loading={busy} onPress={() => void send()} />}
    >
      {came.by ? (
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
            <Avatar name={came.by.name} src={came.by.avatar} size={46} />
            <View style={{ flex: 1 }}>
              <Text bold>{came.by.name}邀請你加入</Text>
              <Text variant="callout" tone="muted">
                下面先照他的帶好了，不對的可以改
              </Text>
            </View>
          </View>
        </Card>
      ) : null}
      {name ? (
        <View {...place("legal_name")}>
          <FieldInput f={name} form={form} values={d.values} onChange={set} error={errorOf("legal_name")} />
        </View>
      ) : null}
      <View {...place("identity")}>
        <WhoCards options={form.identities} value={d.identity} onChange={(identity) => change({ ...d, identity })} error={errorOf("identity")} />
      </View>
      {askedFields(form, d.identity).map((f) => (
        <View key={f.key} {...place(f.key)}>
          <FieldInput f={f} form={form} values={d.values} onChange={set} error={errorOf(f.key)} same={bad?.field === f.key ? bad.same : undefined} />
          {profile.fields[f.key]?.waiting ? (
            <Text variant="caption" tone="muted" style={{ marginTop: sp(6) }}>
              已經送出「{profile.fields[f.key]!.waiting!.text}」，等人審核
            </Text>
          ) : null}
        </View>
      ))}
      <Privacy />
    </Screen>
  );
}
/** 最下面一行：拿這些做什麼、去哪裡看全部。 */
function Privacy() {
  return (
    <Press href="/privacy" squeeze="none" style={{ paddingVertical: 6 }}>
      <Text variant="caption" tone="muted">
        這些只用來確認你的身分、分中心審核、讓同一個團隊的人找得到你，不會賣給別人；不想公開的，之後可以在「基本資料」一格一格隱藏。按「完成」代表你看過了
        <Text variant="caption" tone="accent" bold>
          隱私權政策
        </Text>
        。
      </Text>
    </Press>
  );
}
