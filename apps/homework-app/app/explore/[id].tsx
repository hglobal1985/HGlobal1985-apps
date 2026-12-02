import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { MODES, hasReward, periodLabel, type ExploreView } from "@homework/contract";
import { api } from "@/api/client";
import { RewardChips } from "@/features/reward";
import { itemRule } from "@/features/items";
import { PageHead } from "@/farm/ui";
import { FarmPanel, GameText } from "@/farm/ui";
import { dueText } from "@/format";
import { useData } from "@/state/session";
import { Btn, Chip, Field, flash, flashError, Loading, Note, Screen, T } from "@/kit";

/**
 * 課程介紹頁（杜杜龍 2026-12-02）：所有登入的人都能看——課程名稱、日期、說明、每一堂與作業項目、規則、實體獎勵、組別獎勵；
 * 沒有任何同學的名單與成績。還沒加入的人在最下方輸入「課程密碼」（3～12 位數字）加入；已加入的人直接進入課程。
 */
export default function ExplorePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error, reload } = useData<ExploreView>(`/explore/${id}`);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  if (!v) return <Screen title="課程介紹">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  const join = async () => {
    setBusy(true);
    try {
      await api("POST", `/explore/${v.id}/join`, { password: pw });
      flash("已加入", v.title);
      await reload();
      router.replace(`/activity/${v.id}`);
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title="課程介紹">
      <PageHead title={v.title} sub={[`${v.shortNo} 號課程`, v.host, v.startsOn ? `${v.startsOn}～${v.endsOn ?? ""}` : null].filter(Boolean).join("・")} />
      <FarmPanel tone="cream" gap={6}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {v.joined ? <Chip tone="ok" label="已加入" /> : null}
          {v.status === "closed" ? <Chip tone="plain" label="已結束" /> : null}
          <Chip label={`${v.lessons} ${v.periodUnit === "個月" ? "個月" : v.periodUnit}`} />
          <Chip label={`${v.students} 位學員`} />
        </View>
        {v.summary ? <T>{v.summary}</T> : <T small muted>老師還沒有寫課程說明。</T>}
      </FarmPanel>
      {v.lessonsDetail.map((l) => (
        <FarmPanel key={l.id} gap={8}>
          <GameText size={16}>{l.title || periodLabel(l.position, v.periodUnit)}</GameText>
          <T tiny muted>截止 {dueText(l.dueAt)}</T>
          {l.items.length ? l.items.map((i) => (
            <View key={i.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: "rgba(127,127,127,0.25)", paddingTop: 8 }}>
              <T bold>{i.name}</T>
              <T small muted>{MODES[i.mode]}・{itemRule(i)}</T>
              <RewardChips reward={i.reward} />
            </View>
          )) : <T small muted>這一堂還沒有作業項目。</T>}
        </FarmPanel>
      ))}
      {v.groupRewards.length ? (
        <FarmPanel tone="wood" gap={6}>
          <GameText size={16}>組別獎勵</GameText>
          <T tiny muted>{v.groupRewardMode === "avg" ? "依各組成員的平均分數排名" : "依各組成員的總分加總排名"}；得獎組別每位成員各得一份。</T>
          {v.groupRewards.filter((g) => hasReward(g.reward)).map((g) => (
            <View key={g.rank} style={{ gap: 4 }}>
              <T small bold>{`第 ${g.rank} 名的組別，每人得到`}</T>
              <RewardChips reward={g.reward} />
            </View>
          ))}
        </FarmPanel>
      ) : null}
      {v.joined ? (
        <Btn flex={false} label="進入課程" onPress={() => router.replace(`/activity/${v.id}`)} />
      ) : v.status === "closed" ? (
        <Note>這門課程已結束，不能再加入。</Note>
      ) : v.hasPassword ? (
        <FarmPanel tone="gold" gap={8}>
          <GameText size={16}>加入課程</GameText>
          <Field label="課程密碼（3～12 位數字）" value={pw} onChangeText={(t) => setPw(t.replace(/\D/g, "").slice(0, 12))} keyboardType="numeric" placeholder="向老師索取密碼" maxLength={12} secureTextEntry={false} />
          <Btn flex={false} label="加入課程" busy={busy} disabled={pw.length < 3} onPress={join} />
          <T tiny muted>輸入錯誤太多次會暫時鎖住。也可以請老師給你加入連結，連結不用密碼。</T>
        </FarmPanel>
      ) : (
        <Note>這門課程沒有開放從清單加入，請向老師索取加入連結。</Note>
      )}
    </Screen>
  );
}
