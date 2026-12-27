/** 掃別人的通行證（/me/pass/scan）：大大的照片和名字，對一下是不是本人。看不到電話、生日。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { feel } from "@kit/feel";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, EmptyState, Field, LoadingRow, MemberOnly, personHref, PersonRow, Pill, RankBadge, Screen, Text } from "@kit/ui";
import { type Card as Person, KIND_LABEL, ROLE_LABEL } from "@shared/member.ts";
import Scan from "../chat/scan";

export default function ScanPage() {
  return (
    <Screen title="掃描通行證" up="/me/pass">
      <MemberOnly title="登入後就能掃" icon="scan-outline">
        <Look />
      </MemberOnly>
    </Screen>
  );
}
function Look() {
  const { sp } = useTheme();
  const [text, setText] = useState("");
  const [got, setGot] = useState<{ list: Person[] } | { bad: string } | "wait" | null>(null);
  const [who, setWho] = useState<Person | null>(null);
  const look = async (code: string) => {
    if (got === "wait" || !code.trim()) return;
    setGot("wait");
    try {
      const r = await api<{ list: Person[] }>("GET", `/members/scan?code=${encodeURIComponent(code)}`);
      feel(r.list.some((x) => x.state === "ok") ? "done" : "error");
      setGot(r);
      setWho(r.list.length === 1 ? r.list[0]! : null);
    } catch (e) {
      feel("error");
      setGot({ bad: errorText(e) });
    }
  };
  const again = () => {
    setGot(null);
    setWho(null);
    setText("");
  };
  if (who) return <Found who={who} onNext={again} />;
  if (got && got !== "wait")
    return (
      <View style={{ gap: sp(14) }}>
        {"bad" in got ? (
          <EmptyState icon="alert-circle-outline" title={got.bad} body="請他打開自己的通行證，再掃一次" />
        ) : (
          <Card gap={4}>
            <Text variant="headline">這個編號是夫妻共用的，請選是哪一位</Text>
            {got.list.map((x) => (
              <PersonRow key={x.id} person={x} size={64} onPress={() => setWho(x)} />
            ))}
          </Card>
        )}
        <Button fullWidth icon="scan-outline" label="再掃一次" onPress={again} />
      </View>
    );
  return (
    <View style={{ gap: sp(18) }}>
      <Scan onCode={(code) => void look(code)} />
      {got === "wait" ? <LoadingRow /> : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="沒有條碼？打他的會員編號" value={text} onChange={setText} max={24} placeholder="例如 1234567" onEnter={() => void look(text)} />
        </View>
        <Button label="找" disabled={!text.trim()} onPress={() => void look(text)} />
      </View>
    </View>
  );
}
/** 是誰：照片要夠大，隔著桌子也對得出來。 */
function Found({ who, onNext }: { who: Person; onNext: () => void }) {
  const { c, sp, sz } = useTheme();
  const ok = who.state === "ok";
  const jobs = [...new Set(who.roles.map((r) => ROLE_LABEL[r.role]))];
  return (
    <View style={{ gap: sp(14) }}>
      <Card gap={14} style={{ borderWidth: 3, borderColor: ok ? c.success : c.danger }}>
        <View style={{ alignItems: "center", gap: sp(10), paddingVertical: sp(8) }}>
          <Avatar name={who.name} src={who.avatar} size={sz(168)} />
          <Text variant="display" center>
            {who.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
            <RankBadge badge={who.badge} width={sz(44)} />
            <Text variant="headline" tone="accent">
              {who.rankName ?? ""}
            </Text>
          </View>
          <Text center>{[who.system, who.center?.name].filter(Boolean).join("・")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: sp(8) }}>
            <Pill label={ok ? KIND_LABEL[who.kind] : "這個帳號停用中"} tone={ok ? "success" : "danger"} />
            {jobs.map((j) => (
              <Pill key={j} label={j} />
            ))}
          </View>
        </View>
        <Text tone="muted" center>
          {ok ? "看一下照片和名字，是不是本人" : "請他找中心的窗口"}
        </Text>
      </Card>
      <Button fullWidth icon="scan-outline" label="掃下一位" onPress={onNext} />
      <Button fullWidth variant="secondary" icon="person-outline" label="看他的個人頁" href={personHref(who)} />
    </View>
  );
}
