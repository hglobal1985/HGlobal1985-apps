import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { api } from "@/api/client";
import { useData } from "@/state/session";
import { View } from "react-native";
import { Bob } from "@/farm/anim";
import { Sprite } from "@/farm/sprite";
import { PageHead, FarmPanel, GameText } from "@/farm/ui";
import { Btn, flash, flashError, Loading, Note, Screen, T, LoadFail } from "@/kit";

type Info = { role: string; title: string; groupName: string | null; valid: boolean; usedByMe: boolean };

/** 邀請連結：班主任邀請（24 小時、只能一人使用）、組長邀請（7 天、只能一人使用；杜杜龍 2026-11-27）。 */
export function InvitePage({ verb }: { verb: "lead" | "teach" | "admin" }) {
  // 網址：組長 /lead/<課程編號>/<組別編號>-<3 位數>、班主任 /teach/<課程編號>-<3 位數>、助教 /admin/<課程編號>-<3 位數>
  const { slug } = useLocalSearchParams<{ slug: string[] | string }>();
  const code = `${verb}/${(Array.isArray(slug) ? slug : [slug]).join("/")}`;
  const { data, error } = useData<Info>(`/invite/${encodeURIComponent(code)}`);
  const [busy, setBusy] = useState(false);
  const leader = data?.role === "leader";
  const title = leader ? "組長邀請" : "班主任邀請";
  if (!data) return <Screen title="邀請">{error ? <LoadFail message={error} /> : <Loading />}</Screen>;
  return (
    <Screen title={title}>
      <PageHead title={leader ? "小鎮委任狀" : "班主任聘書"} sub="郵差送來一封信" />
      <FarmPanel tone="cream">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Bob px={4}><Sprite name="letter" px={4} /></Bob>
          <View style={{ flex: 1 }}>
            <GameText size={17}>{leader ? `你被邀請擔任「${data.title}」${data.groupName ?? ""}的組長` : `你被邀請擔任「${data.title}」的作業班主任`}</GameText>
          </View>
        </View>
        <T small muted>
          {leader
            ? "接受後你就是這一組的組長：可以分享本組連結邀請組員、核准組員加入、確認或退回組員的作業（不能評分）。"
            : "接受後可以看到這份作業全部學員的繳交，並評分、退回重交。"}
        </T>
      </FarmPanel>
      {!data.valid ? <Note tone="bad">{data.usedByMe ? "你已經接受過這個邀請了。" : leader ? "這個組長邀請已失效（7 天內、只能一人使用），請向班主任索取新的。" : "這個邀請已失效（24 小時內、只能一人使用）。"}</Note> : null}
      <Btn
        flex={false}
        label={data.usedByMe ? "前往作業" : leader ? "收下委任狀" : "收下聘書"}
        busy={busy}
        disabled={!data.valid && !data.usedByMe}
        onPress={async () => {
          if (data.usedByMe) return router.replace("/");
          setBusy(true);
          try {
            const r = await api<{ activityId: string }>("POST", `/invite/${encodeURIComponent(code)}`);
            if (leader) {
              flash("你是組長了", "下一步：分享本組連結邀請組員");
              router.replace(`/groups/${r.activityId}`);
            } else {
              flash("已加入", "你現在是這份作業的班主任");
              router.replace(`/activity/${r.activityId}`);
            }
          } catch (e) {
            flashError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}
