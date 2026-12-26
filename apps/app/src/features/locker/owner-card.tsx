/** 主人的小名片：頭像、名字、中心、幾位訂閱者、訂閱鈕。整櫃最上面和檔案頁共用；點頭像看他的個人頁，點人數看是誰。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, Avatar, BottomSheet, EmptyState, flashText, personHref, PersonRow, Press, Text } from "@kit/ui";
import type { ChannelFollow, LockerWho } from "@shared/locker.ts";
import { count } from "@shared/text.ts";

const pathOf = (id: string): string => `/channel/of/${id}`;
export function OwnerCard({ who, right }: { who: LockerWho; right?: ReactNode }) {
  const { c, sp } = useTheme();
  const { viewer } = useSession();
  const { data } = useApi<ChannelFollow>(pathOf(who.id), { fresh: 120 });
  const [fans, setFans] = useState(false);
  const me = viewer?.id === who.id;
  const on = !!data?.on;
  const follow = () => {
    if (me) return flashText("不能訂閱自己");
    if (!viewer) return void askLogin("登入後就能訂閱", "有新檔案時會通知你。");
    if (!data) return;
    void mutate<ChannelFollow>(pathOf(who.id), (d) => ({ ...d, on: !on, n: Math.max(0, d.n + (on ? -1 : 1)) }), () => api("POST", "/follow", { kind: "channel", id: who.id, on: !on }))
      .then(() => {
        refresh("/me", "/people");
        flashText(on ? "已取消訂閱" : "已訂閱，有新檔案會通知你");
      })
      .catch((e) => flashText(errorText(e), "bad"));
  };
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(9), minHeight: 52 }}>
      <Avatar name={who.name} src={who.avatar} size={40} href={personHref(who)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold lines={1}>
          {[who.name, who.center?.name.replace(/中心$/, "")].filter(Boolean).join("・")}
        </Text>
        <Press squeeze="none" label={`${data?.n ?? 0} 位訂閱者，看是誰`} disabled={!data?.n} onPress={() => setFans(true)} hitSlop={8}>
          <Text fixed tone="muted" style={{ fontSize: 12, lineHeight: 17 }}>
            {data ? `${count(data.n)} 位訂閱者` : " "}
          </Text>
        </Press>
      </View>
      <Press label={on ? "取消訂閱" : "訂閱"} aria-pressed={on} aria-disabled={me} onPress={follow} style={{ minHeight: 40, minWidth: 64, paddingHorizontal: sp(13), borderRadius: 99, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: me ? c.border : c.accent, backgroundColor: on || me ? c.surface : c.accent, opacity: me ? 0.55 : 1 }}>
        <Text bold style={{ color: me ? c.textMuted : on ? c.accentText : c.textOnAccent }}>
          {on ? "已訂閱" : "訂閱"}
        </Text>
      </Press>
      {right}
      {fans ? (
        <BottomSheet title="訂閱的人" subtitle={`${count(data?.n ?? 0)} 位`} onClose={() => setFans(false)}>
          {data?.faces.length ? data.faces.map((p) => <PersonRow key={p.id} person={p} />) : <EmptyState compact icon="people-outline" title="還沒有人訂閱" />}
          {data && data.n > data.faces.length ? <Text center tone="muted">{`這裡列最近的 ${data.faces.length} 位`}</Text> : null}
        </BottomSheet>
      ) : null}
    </View>
  );
}
