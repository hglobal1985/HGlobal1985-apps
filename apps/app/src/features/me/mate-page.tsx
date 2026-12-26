/** 陪一位夥伴（/me/team/:id）：這七天學多久、最近在看什麼；送花、傳影片、傳訊息。他同意了才看得到。 */
import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { TileLine } from "@kit/content";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useSkin } from "@kit/skin";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, ErrorView, IconButton, lazyPart, PersonRow, Screen, Section, SkeletonRows, Text } from "@kit/ui";
import { dayText } from "@shared/time.ts";
import { hoursText } from "@shared/walk/rank.ts";
import type { MateView } from "@shared/walk/team.ts";
import { lastText, sendFlower, sendTile, TEAM } from "./team.ts";

const SendSheet = lazyPart(() => import("./send-sheet"));

export default function MatePage() {
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const { viewer } = useSession();
  const { sp, big } = useTheme();
  const { cheer } = useSkin();
  const path = `${TEAM}/${id}`;
  const { data, fail, reload } = useApi<MateView>(viewer && id ? path : null);
  const [send, setSend] = useState(false);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<readonly string[]>([]);
  const flower = async () => {
    setBusy(true);
    cheer("like");
    await sendFlower(data!.who);
    setBusy(false);
  };
  const stats = data ? [`看完 ${data.learn.lessons} 堂`, data.learn.seconds ? `一共學了 ${hoursText(data.learn.seconds)}` : "", data.learn.streak ? `連續 ${data.learn.streak} 天` : ""].filter(Boolean).join("・") : "";
  return (
    <Screen title="陪伴夥伴" pageTitle={data ? `陪${data.who.name}一起學` : undefined} up={TEAM} onRefresh={reload}>
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={5} />
      ) : (
        <>
          <PersonRow person={data.who} size={60} sub={lastText(data.learn.last)} />
          <View style={{ flexDirection: big ? "column" : "row", gap: sp(8) }}>
            <Action>
              <Button fullWidth size={big ? "normal" : "small"} icon={data.flower ? "flower" : "flower-outline"} label={data.flower ? "送過了" : "送花"} disabled={data.flower} loading={busy} onPress={() => void flower()} />
            </Action>
            <Action>
              <Button fullWidth size={big ? "normal" : "small"} variant="secondary" icon="paper-plane-outline" label="傳影片" onPress={() => setSend(true)} />
            </Action>
            <Action>
              <Button fullWidth size={big ? "normal" : "small"} variant="secondary" icon="chatbubble-ellipses-outline" label="聊天" href={`/chat/${data.who.id}`} />
            </Action>
          </View>
          <Section title="這七天" icon="time-outline" right={<Text bold>{hoursText(data.learn.week)}</Text>}>
            <Week days={data.days} />
            <Text variant="callout" tone="muted">
              {stats}
            </Text>
          </Section>
          <Section title="最近在看" icon="play-circle-outline" look="plain" gap={2}>
            {data.items.length ? (
              data.items.map(({ tile, pct }) => (
                <TileLine
                  key={tile.id}
                  tile={tile}
                  kind={false}
                  note={pct < 100 ? `看到 ${pct}%` : "看完了"}
                  progress={pct / 100}
                  action={
                    pct < 100 ? (
                      <IconButton
                        icon={told.includes(tile.id) ? "checkmark-circle" : "paper-plane-outline"}
                        label={told.includes(tile.id) ? "提醒過了" : `提醒他把「${tile.title}」看完`}
                        disabled={told.includes(tile.id)}
                        onPress={() => void sendTile(data.who, tile, "這一堂你看到一半了，有空把它看完喔！").then((ok) => ok && setTold((x) => [...x, tile.id]))}
                      />
                    ) : undefined
                  }
                />
              ))
            ) : (
              <EmptyState compact icon="play-circle-outline" title="他還沒有看影片" body="傳一支你喜歡的給他，陪他開始。" action={<Button variant="secondary" label="傳影片" onPress={() => setSend(true)} />} />
            )}
          </Section>
        </>
      )}
      {send && data ? <SendSheet to={data.who} onClose={() => setSend(false)} /> : null}
    </Screen>
  );
}
/** 三顆按鈕平均分一列；字放得很大時一列一顆。 */
function Action({ children }: { children: ReactNode }) {
  const { big } = useTheme();
  return <View style={big ? undefined : { flex: 1 }}>{children}</View>;
}
/** 一天一根，越高學越久；沒學的那天只有一條底線。 */
function Week({ days }: { days: MateView["days"] }) {
  const { c, sz } = useTheme();
  const top = Math.max(...days.map((d) => d.seconds), 600);
  return (
    <View style={{ flexDirection: "row" }}>
      {days.map((d, i) => (
        <View key={d.day} role="img" aria-label={`${dayText(d.day)}：${d.seconds ? `學了 ${hoursText(d.seconds)}` : "沒有學"}`} style={{ flex: 1, alignItems: "center", gap: 4 }}>
          <View style={{ height: sz(64), justifyContent: "flex-end" }}>
            <View style={{ width: sz(20), height: d.seconds ? Math.max(sz(8), (d.seconds / top) * sz(64)) : 3, borderRadius: 4, backgroundColor: d.seconds ? c.accent : c.border }} />
          </View>
          <Text variant="caption" tone={i === days.length - 1 ? "accent" : "muted"} bold={i === days.length - 1}>
            {i === days.length - 1 ? "今天" : "日一二三四五六"[new Date(`${d.day}T00:00:00Z`).getUTCDay()]}
          </Text>
        </View>
      ))}
    </View>
  );
}
