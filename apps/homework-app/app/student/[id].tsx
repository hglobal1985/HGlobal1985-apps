import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import type { ActivityView, StudentRecords } from "@homework/contract";
import { StatusChip } from "@/features/items";
import { useApplyTheme } from "@/farm/themes";
import { Coin, FarmBanner, FarmPanel } from "@/farm/ui";
import { useData } from "@/state/session";
import { Avatar, Btn, Chip, Loading, Note, Screen, T } from "@/kit";

/** 學員個人頁（老師端）：這位學員每個作業項目的繳交狀況，點一項看內容、評分。 */
export default function StudentPage() {
  const { id, m } = useLocalSearchParams<{ id: string; m: string }>();
  const act = useData<ActivityView>(`/activities/${id}`);
  const { data: v, error } = useData<StudentRecords>(`/activities/${id}/members/${encodeURIComponent(m ?? "")}/records`);
  useApplyTheme(act.data?.activity.theme);
  if (!v) return <Screen title="學員">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  const lessons = [...new Set(v.rows.map((r) => r.lessonTitle))];
  return (
    <Screen title={v.name} footer={<Btn kind="grey" label="回成績總表" onPress={() => router.replace(`/scores/${id}`)} />}>
      <FarmBanner title={`${v.name} 的小屋`} sub={v.groupName ?? "尚未分組"} />
      <FarmPanel>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Avatar name={v.name} />
          <T bold style={{ flex: 1 }}>目前總分</T>
          <Coin size={20} />
          <T bold>{v.total}</T>
        </View>
      </FarmPanel>
      {lessons.map((l) => (
        <FarmPanel key={l}>
          <T bold>{l}</T>
          {v.rows
            .filter((r) => r.lessonTitle === l)
            .map((r) => (
              <View key={r.itemId} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 }}>
                <View style={{ flex: 1 }}>
                  <T>{r.itemName}</T>
                  {r.late ? <Chip tone="bad" label="逾期" /> : null}
                </View>
                <StatusChip status={r.status} points={r.points} late={false} />
                {r.submissionId && r.status !== "draft" ? <Btn small flex={false} kind="grey" label="查看" onPress={() => router.push(`/sub/${r.submissionId}`)} /> : null}
              </View>
            ))}
        </FarmPanel>
      ))}
    </Screen>
  );
}
