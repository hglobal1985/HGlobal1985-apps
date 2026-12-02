import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { api } from "@/api/client";
import { useData } from "@/state/session";
import { View } from "react-native";
import { PageHead } from "@/farm/ui";
import { FarmPanel, GameText } from "@/farm/ui";
import { Sprite } from "@/farm/sprite";
import { Btn, flash, flashError, Loading, Note, Screen, T } from "@/kit";

type Info = { activityId: string; title: string; groupName: string | null; approval: boolean; joined: string | null };

/** 加入連結（作業或分組）。 */
export default function Join() {
  // 網址是 /join/<課程編號>（或 /join/<課程編號>/<組別編號>）；邀請另有 /lead、/teach、/admin（見 features/invite-page.tsx）
  const { slug } = useLocalSearchParams<{ slug: string[] | string }>();
  const code = (Array.isArray(slug) ? slug : [slug]).join("/");
  const { data, error } = useData<Info>(`/join/${code}`);
  const [busy, setBusy] = useState(false);
  if (!data) return <Screen title="加入作業">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  return (
    <Screen title="加入作業">
      <PageHead title="居民登記" sub="蓋章，成為農場的一員" />
      <FarmPanel tone="cream">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Sprite name="sign" px={3} />
          <View style={{ flex: 1, gap: 2 }}>
            <GameText size={20}>{data.title}</GameText>
            {data.groupName ? <T small muted>加入「{data.groupName}」</T> : null}
          </View>
        </View>
        {data.approval ? <T small muted>送出後要等管理員核准（小屋興建中），核准後會通知你。</T> : null}
      </FarmPanel>
      {data.joined === "active" && !data.groupName ? (
        <Btn flex={false} label="你已經加入了，前往作業" onPress={() => router.replace(`/activity/${data.activityId}`)} />
      ) : (
        <Btn
          flex={false}
          label={data.joined === "pending" ? "已申請，等待核准" : "蓋章加入"}
          disabled={data.joined === "pending"}
          busy={busy}
          onPress={async () => {
            setBusy(true);
            try {
              const r = await api<{ activityId: string; status: string }>("POST", `/join/${code}`);
              if (r.status === "active") {
                flash("已加入", data.title);
                router.replace(`/activity/${r.activityId}`);
              } else {
                flash("已送出申請", "管理員核准後會通知你");
                router.replace("/");
              }
            } catch (e) {
              flashError(e);
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </Screen>
  );
}
