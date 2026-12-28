/** 主人的小名片：頭像、名字、中心、幾位訂閱者、訂閱鈕。整櫃最上面和檔案頁共用；點頭像看他的個人頁，點人數看是誰。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, EmptyState, personHref, PersonRow, Press, Text } from "@kit/ui";
import type { ChannelFollow, LockerWho } from "@shared/locker.ts";
import { count } from "@shared/text.ts";
import { FollowButton } from "../find/follow.tsx";

const pathOf = (id: string): string => `/channel/of/${id}`;
export function OwnerCard({ who, right }: { who: LockerWho; right?: ReactNode }) {
  const { sp } = useTheme();
  const { viewer } = useSession();
  const { data } = useApi<ChannelFollow>(pathOf(who.id), { fresh: 120 });
  const [fans, setFans] = useState(false);
  const me = viewer?.id === who.id;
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
      {right}
      <FollowButton
        kind="channel"
        id={who.id}
        follow={{ on: !!data?.on, n: data?.n ?? 0 }}
        path={pathOf(who.id)}
        paint={(d: ChannelFollow, next) => ({ ...d, ...next })}
        off={me ? "不能訂閱自己" : undefined}
      />
      {fans ? (
        <BottomSheet title="訂閱的人" subtitle={`${count(data?.n ?? 0)} 位`} onClose={() => setFans(false)}>
          {data?.faces.length ? data.faces.map((p) => <PersonRow key={p.id} person={p} />) : <EmptyState compact icon="people-outline" title="還沒有人訂閱" />}
          {data && data.n > data.faces.length ? <Text center tone="muted">{`這裡列最近的 ${data.faces.length} 位`}</Text> : null}
        </BottomSheet>
      ) : null}
    </View>
  );
}
