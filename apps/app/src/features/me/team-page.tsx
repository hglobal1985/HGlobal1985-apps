/**
 * 陪伴夥伴（/me/team）：想陪我的人在最上面，再來是我帶的人、帶我的人。
 * 要對方同意才看得到他學到哪裡；我讓誰看，隨時可以關掉。
 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, put, refresh, useApi } from "@kit/data";
import { go, useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useSkin } from "@kit/skin";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, Field, flashText, IconButton, lazyPart, List, LoginPrompt, Menu, PersonRow, Pill, Screen, Section, SkeletonRows, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import { norm } from "@shared/text.ts";
import { hoursText } from "@shared/walk/rank.ts";
import type { Lead, Mate, MateState, MeTeam } from "@shared/walk/team.ts";
import { lastText, sendFlower, TEAM } from "./team.ts";

const SendSheet = lazyPart(() => import("./send-sheet"));

/** 讓不讓這一位看到我學到哪裡：先換畫面，再告訴伺服器。 */
const letSee = (id: string, on: boolean): void =>
  void mutate<MeTeam, { state: MateState }>(
    TEAM,
    (d) => ({ ...d, leads: d.leads.map((x) => (x.who.id === id ? { ...x, state: on ? "ok" : "no" } : x)) }),
    () => api("POST", `${TEAM}/${id}/let`, { on }),
  )
    .then(() => refresh("/me"))
    .catch((e) => flashText(errorText(e), "bad"));

export default function TeamPage() {
  const { viewer, state } = useSession();
  const { sp } = useTheme();
  const { data, fail, reload } = useApi<MeTeam>(viewer ? TEAM : null);
  const [send, setSend] = useState<Mate | null>(null);
  const [q, setQ] = useStay("q", "");
  const asks = data?.leads.filter((x) => x.state === "ask") ?? [];
  const leads = data?.leads.filter((x) => x.state !== "ask") ?? [];
  const mates = data?.mates.filter((x) => !q || norm(x.who.name).includes(norm(q))) ?? [];
  return (
    <Screen title="陪伴夥伴" up="/me" onRefresh={reload}>
      {state === "guest" ? (
        <LoginPrompt title="登入後才看得到你的夥伴" body="帶你的人、你帶的人，都會在這裡。" />
      ) : !data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={5} />
      ) : (
        <>
          {asks.map((x) => (
            <Ask key={x.who.id} lead={x} />
          ))}
          {data.mates.length ? (
            <Section title="我帶的人" icon="people-outline" count={data.mates.length} look="plain" gap={sp(4)}>
              {data.mates.length > 12 ? <Field kind="search" value={q} onChange={setQ} placeholder="找名字" clearable /> : null}
              <List items={mates} keyOf={(x) => x.who.id} rowHeight={84} render={(x) => <MateRow mate={x} onSend={() => setSend(x)} />} empty={<EmptyState compact title="沒有這個名字的夥伴" />} />
            </Section>
          ) : null}
          {leads.length ? (
            <Section title="帶我的人" icon="heart-outline" look="plain" gap={sp(10)}>
              <Text variant="callout" tone="muted">
                打開的人看得到你看了哪些課、學了多久，才能陪你一起學。隨時可以關掉。
              </Text>
              {leads.map((x) => (
                <LeadCard key={x.who.id} lead={x} />
              ))}
            </Section>
          ) : null}
          {!data.mates.length && !data.leads.length ? (
            <EmptyState icon="people-outline" title="還沒有夥伴" body="在「我的資料」填上手，或有夥伴填你當上手，這裡就會出現。" action={<Button variant="secondary" label="去填上手" href="/me/settings/profile" />} />
          ) : null}
        </>
      )}
      {send ? <SendSheet to={send.who} onClose={() => setSend(null)} /> : null}
    </Screen>
  );
}
/** 有人想陪我：同意以後他才看得到。 */
function Ask({ lead }: { lead: Lead }) {
  const { sp } = useTheme();
  return (
    <Card>
      <PersonRow person={lead.who} />
      <Text>想陪你一起學。同意以後，他看得到你看了哪些課、學了多久；隨時可以收回。</Text>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="不要" onPress={() => letSee(lead.who.id, false)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth label="同意" onPress={() => letSee(lead.who.id, true)} />
        </View>
      </View>
    </Card>
  );
}
function Flower({ who, sent }: { who: Lead["who"]; sent: boolean }) {
  const { c } = useTheme();
  const { cheer } = useSkin();
  const [busy, setBusy] = useState(false);
  const give = async () => {
    setBusy(true);
    cheer("like");
    await sendFlower(who);
    setBusy(false);
  };
  return <IconButton icon={sent || busy ? "flower" : "flower-outline"} color={sent || busy ? c.danger : c.accentText} size={28} label={sent ? `今天送過花給${who.name}了` : `送花給${who.name}`} disabled={busy} onPress={sent ? () => flashText("今天送過了，明天再送") : () => void give()} />;
}
function MateRow({ mate: { who, state, learn, flower }, onSend }: { mate: Mate; onSend: () => void }) {
  const { big } = useTheme();
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    setBusy(true);
    try {
      await api("POST", `${TEAM}/${who.id}/ask`);
      flashText(`已經問${who.name}了，他同意以後就看得到`);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    await refresh(TEAM);
    setBusy(false);
  };
  const notMine = async () => {
    try {
      const r = await api<{ undo?: UndoInfo }>("POST", "/id/me/not-mine", { member: who.id });
      // 名冊記得五分鐘，這時候重抓他還在；先從畫面拿掉。
      const now = await api<MeTeam>("GET", TEAM);
      put<MeTeam>(TEAM, { ...now, mates: now.mates.filter((x) => x.who.id !== who.id) });
      if (r.undo) undoBar(r.undo, () => refresh(TEAM));
      else flashText("已經拿掉了");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  const sub = learn ? [lastText(learn.last), learn.week ? `這 7 天 ${hoursText(learn.week)}` : ""].filter(Boolean).join("・") : undefined;
  return (
    <PersonRow
      person={who}
      sub={sub}
      onPress={state === "ok" ? () => go(`${TEAM}/${who.id}`) : undefined}
      right={
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {state === "ok" ? <Flower who={who} sent={flower} /> : state === "ask" ? <Pill label="等他同意" /> : <Button size="small" variant="secondary" label={big ? "一起學" : "陪他一起學"} loading={busy} onPress={() => void ask()} />}
          <Menu
            label={`${who.name}：更多`}
            items={[
              { label: "傳一支影片給他", icon: "paper-plane-outline", onPress: onSend },
              { label: "傳訊息", icon: "chatbubble-ellipses-outline", onPress: () => go(`/chat/${who.id}`) },
              { label: "看他的個人頁", icon: "person-circle-outline", onPress: () => go(`/people/${who.code ?? who.id}`) },
              { label: "不是我的團隊", sub: "他填錯了：把他填的上手拿掉", icon: "person-remove-outline", danger: true, onPress: () => void notMine() },
            ]}
          />
        </View>
      }
    />
  );
}
function LeadCard({ lead: { who, state, flower, flowers } }: { lead: Lead }) {
  return (
    <Card gap={4}>
      <PersonRow person={who} sub={flowers ? `送過你 ${flowers} 朵花` : undefined} right={<Flower who={who} sent={flower} />} />
      <SwitchRow label="讓他看到我學到哪裡" value={state === "ok"} onChange={(on) => letSee(who.id, on)} />
    </Card>
  );
}
