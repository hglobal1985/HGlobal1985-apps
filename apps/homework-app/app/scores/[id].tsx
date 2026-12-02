import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import type { ActivityView, ScoreboardView } from "@homework/contract";
import { useApplyTheme } from "@/farm/themes";
import { Coin, FarmBanner, FarmPanel } from "@/farm/ui";
import { exportCsv } from "@/lib/export-csv";
import { useData } from "@/state/session";
import { Avatar, Btn, Chip, Empty, flash, flashError, Loading, Note, Progress, Screen, T } from "@/kit";

/** 成績總表（老師端）：每位學員的總分、各堂完成度、待批改與退回，點一位學員看他最需要處理的作業。 */
export default function Scores() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const act = useData<ActivityView>(`/activities/${id}`);
  const { data: v, error } = useData<ScoreboardView>(`/activities/${id}/scoreboard`);
  useApplyTheme(act.data?.activity.theme);
  if (!v) return <Screen title="成績總表">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  const goal = v.lessons.reduce((t, l) => t + l.itemCount, 0);
  return (
    <Screen
      title="成績總表"
      footer={
        <>
          <Btn
            kind="grey"
            label="匯出成績表"
            onPress={async () => {
              try {
                await exportCsv(`${act.data?.activity.title ?? "成績"}-成績總表.csv`, [
                  ["姓名", "組別", "總分", ...v.lessons.map((l) => `${l.title}（已交／項目數）`), "待批改", "退回", "逾期"],
                  ...v.rows.map((r) => [r.name, r.groupName ?? "", r.total, ...r.lessons.map((l, k) => `${l.done}／${v.lessons[k]!.itemCount}`), r.waiting, r.returned, r.late]),
                ]);
                flash("已匯出成績表");
              } catch (e) {
                flashError(e);
              }
            }}
          />
          <Btn label="開始批改" onPress={() => router.push(`/review/${id}`)} />
        </>
      }
    >
      <FarmBanner title="成績總表" sub={`${v.rows.length} 位學員・共 ${v.lessons.length} 堂`} />
      {!v.rows.length ? <Empty title="還沒有學員" note="學員加入作業後會出現在這裡。" /> : null}
      {v.rows.map((r, i) => {
        const done = r.lessons.reduce((t, l) => t + l.done, 0);
        return (
          <FarmPanel key={r.memberId} onPress={() => router.push(`/student/${id}?m=${encodeURIComponent(r.memberId)}`)}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <T bold style={{ width: 24, textAlign: "center" }}>{i + 1}</T>
              <Avatar name={r.name} />
              <View style={{ flex: 1 }}>
                <T bold>{r.name}</T>
                <T tiny muted>{r.groupName ?? "尚未分組"}</T>
              </View>
              <Coin size={20} />
              <T bold>{r.total}</T>
            </View>
            <Progress value={goal ? done / goal : 0} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              <Chip label={`已交 ${done}／${goal}`} />
              {r.waiting ? <Chip tone="wait" label={`待批改 ${r.waiting}`} /> : null}
              {r.returned ? <Chip tone="bad" label={`退回 ${r.returned}`} /> : null}
              {r.late ? <Chip tone="bad" label={`逾期 ${r.late}`} /> : null}
            </View>
            <View style={{ flexDirection: "row", gap: 4 }}>
              {r.lessons.map((l, k) => (
                <View key={v.lessons[k]!.id} style={{ flex: 1, gap: 2, alignItems: "center" }}>
                  <T tiny muted numberOfLines={1}>{v.lessons[k]!.title}</T>
                  <T tiny bold>{l.done}／{v.lessons[k]!.itemCount}</T>
                </View>
              ))}
            </View>
          </FarmPanel>
        );
      })}
    </Screen>
  );
}
