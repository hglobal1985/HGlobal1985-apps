import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { KINDS, type ActivityView } from "@homework/contract";
import { api } from "@/api/client";
import { itemRule, StatusChip } from "@/features/items";
import { dueText, leftText } from "@/format";
import { rememberActivity } from "@/farm/ada-dock";
import { AdaHome } from "@/farm/ada-home";
import { useApplyTheme } from "@/farm/themes";
import { LevelBadge } from "@/farm/fx-game";
import { useData } from "@/state/session";
import { Btn, Card, Chip, Empty, flash, flashError, Loading, Note, Progress, Screen, T } from "@/kit";
import { F } from "@/farm/palette";
import { Crop, CoinBadge, FarmCelebration, FarmField, FarmPanel, type CropState, type FieldLesson } from "@/farm/ui";

export default function ActivityPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error } = useData<ActivityView>(`/activities/${id}`);
  const [lesson, setLesson] = useState<string | null>(null);
  useApplyTheme(v?.activity.theme);
  useEffect(() => {
    if (v?.activity.theme === "ada") rememberActivity(id);
  }, [v, id]);
  useEffect(() => {
    if (!v || lesson) return;
    const next = v.lessons.find((l) => l.dueAt && Date.parse(l.dueAt) > Date.now()) ?? v.lessons[v.lessons.length - 1];
    setLesson(next?.id ?? null);
  }, [v, lesson]);
  if (!v) return <Screen title="作業">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  const teacher = v.role !== "student";
  // 美國總部亞達城（2026-12-02）：學員的「中央花園」（藍天、建築物、一塊塊花圃）；點建築物進交誼廳。「切換作業」點一門作業就進這一頁
  if (!teacher && v.activity.theme === "ada") return <AdaHome v={v} />;
  const l = v.lessons.find((x) => x.id === lesson) ?? v.lessons[0];
  const fieldLessons: FieldLesson[] = v.lessons.map((x) => ({
    id: x.id,
    title: x.title,
    states: x.items.map((i): CropState => {
      if (!teacher) return (i.my?.status ?? "none") as CropState;
      const st = i.stats;
      if (!st || !st.submitted) return "none";
      return st.toReview ? "submitted" : st.submitted >= st.students ? "graded" : "draft";
    }),
  }));
  const lessonPts = l?.items.reduce((s, i) => s + (i.my?.status === "graded" && i.inTotal ? (i.my.points ?? 0) : 0), 0) ?? 0;
  return (
    <Screen
      title={v.activity.title}
      right={v.role === "manager" ? <Btn small flex={false} kind="grey" label="設定" onPress={() => router.push(`/manage/${id}`)} /> : undefined}
    >
      {teacher ? (
        <Card>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Chip label={`學員 ${v.counts.students} 人`} />
            <Chip label={`${v.counts.groups} 組`} />
            <Chip tone={v.counts.toReview ? "wait" : "plain"} label={`待批改 ${v.counts.toReview}`} />
            {v.counts.pendingJoin ? <Chip tone="bad" label={`待核准加入 ${v.counts.pendingJoin}`} /> : null}
            {v.activity.status === "draft" ? <Chip tone="gold" label="草稿：學員還看不到" /> : null}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Btn small label="批改" onPress={() => router.push(`/review/${id}`)} />
            <Btn small kind="grey" label="分組與名單" onPress={() => router.push(`/groups/${id}`)} />
            <Btn small kind="grey" label="成績總表" onPress={() => router.push(`/scores/${id}`)} />
          </View>
        </Card>
      ) : (
        <FarmPanel>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <CoinBadge value={v.total} label="我的總分" />
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <T small muted>{v.groupName ? `${v.groupName}${v.isLeader ? "・組長" : ""}` : "尚未分組"}</T>
            </View>
          </View>
          <Progress value={v.total / 100} />
          <LevelBadge total={v.total} />
          {v.groupId ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Btn small kind="grey" label={v.isLeader ? "本組名單與分組" : "本組名單"} onPress={() => router.push(`/groups/${id}`)} />
              {v.isLeader ? <Btn small label="確認組員作業" onPress={() => router.push(`/review/${id}`)} /> : null}
            </View>
          ) : null}
        </FarmPanel>
      )}
      {!teacher ? (
        <View style={{ gap: 8 }}>
          {v.activity.groupMode === "self" && !v.groupId ? <Btn flex={false} icon="home-outline" label="選一間小屋" onPress={() => router.push(`/houses/${id}`)} /> : null}
          <Btn flex={false} kind="grey" icon="storefront-outline" label="交誼廳" onPress={() => router.push(`/farm/${id}`)} />
        </View>
      ) : null}
      {!teacher && v.lessons.length && v.lessons.every((x) => x.items.length > 0 && x.items.every((i) => i.my?.status === "graded")) ? <FarmCelebration total={v.total} /> : null}
      {!v.lessons.length ? (
        <Empty title="還沒有作業項目" note={v.role === "manager" ? "到右上角「設定」新增每一堂與作業項目。" : "老師還沒出作業。"} />
      ) : (
        <>
          <FarmField lessons={fieldLessons} value={l.id} onChange={setLesson} />
          <Card style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <T small muted>截止 {dueText(l.dueAt)}</T>
              <T bold>
                {leftText(l.dueAt) || "沒有截止時間"}
                {l.dueAt && Date.parse(l.dueAt) < Date.now() && v.activity.lateAllowed ? "・可補交（標示逾期）" : ""}
              </T>
            </View>
            {teacher ? (
              <Btn
                small
                flex={false}
                kind="grey"
                label="提醒沒交的人"
                onPress={async () => {
                  try {
                    const r = await api<{ reminded: number }>("POST", `/lessons/${l.id}/remind`);
                    flash("已提醒", `${r.reminded} 位學員會收到通知`);
                  } catch (e) {
                    flashError(e);
                  }
                }}
              />
            ) : (
              <View style={{ alignItems: "flex-end" }}>
                <T tiny muted>本堂得分</T>
                <Text style={{ fontSize: 22, fontWeight: "800", color: F.greenDark }}>{lessonPts}</Text>
              </View>
            )}
          </Card>
          {l.items.map((i) => (
            <Card key={i.id} onPress={() => router.push(`/item/${i.id}`)}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                <View style={{ width: 30, alignItems: "center", paddingTop: 2 }}>
                  <Crop state={(teacher ? (i.stats?.submitted ? "submitted" : "none") : (i.my?.status ?? "none")) as CropState} size={26} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T bold>{i.name}</T>
                  <T small muted>{itemRule(i)}</T>
                </View>
                {teacher && i.stats ? (
                  <Chip tone={i.stats.toReview ? "wait" : i.stats.submitted >= i.stats.students && i.stats.students ? "ok" : "plain"} label={i.mode === "onsite" ? `已登錄 ${i.stats.graded}/${i.stats.students}` : `已交 ${i.stats.submitted}/${i.stats.students}`} />
                ) : (
                  <StatusChip status={i.my?.status ?? "none"} points={i.my?.points} late={i.my?.late} />
                )}
              </View>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                {i.kinds.length ? i.kinds.map((k) => <Chip key={k} label={KINDS[k]} />) : <Chip label="不用上傳" />}
              </View>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
