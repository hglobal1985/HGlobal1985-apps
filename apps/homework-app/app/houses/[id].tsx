import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import type { HousesView } from "@homework/contract";
import { GROUP_MODES } from "@homework/contract";
import { api } from "@/api/client";
import { PixelBox } from "@/farm/pixel-box";
import { Sprite } from "@/farm/sprite";
import { PageHead, FarmPanel, GameText } from "@/farm/ui";
import { useData } from "@/state/session";
import { Btn, confirmSheet, Empty, flash, flashError, Loading, Note, Screen, T, LoadFail } from "@/kit";

/** 選小屋：學員自選組別（杜杜龍 2026-11-30）。每間小屋的床位＝人數上限；選了就不能自己換。 */
export default function Houses() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error, reload } = useData<HousesView>(`/activities/${id}/houses`);
  if (!v) return <Screen title="選小屋">{error ? <LoadFail message={error} /> : <Loading />}</Screen>;
  return (
    <Screen title="選小屋">
      <PageHead title="選一間小屋" sub={`分組方式：${GROUP_MODES[v.mode]}`} />
      {v.myGroupId ? <Note tone="ok">你已經住進小屋了。要換請找班主任。</Note> : v.canPick ? <T small muted>點一間還有床位的小屋，就住進去。選了以後不能自己換喔。</T> : <Note>{v.mode === "self" ? "現在不能選小屋。" : "這份作業的分組由班主任或屋長安排，不用自己選。"}</Note>}
      {!v.houses.length ? <Empty title="還沒有小屋" note="班主任建好組別後就能選。" /> : null}
      {v.houses.map((h) => (
        <FarmPanel key={h.id} tone={h.mine ? "gold" : "cream"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Sprite name="house" px={2} />
            <View style={{ flex: 1, gap: 4 }}>
              <GameText size={18}>{h.name}</GameText>
              {/* 床位：一格＝一個人，住了的是綠色 */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 3 }}>
                {Array.from({ length: h.cap ?? Math.max(h.count, 4) }, (_, i) => <View key={i} style={{ width: 14, height: 14, backgroundColor: i < h.count ? "#4a9a2c" : "#d9bf86", borderWidth: 2, borderColor: "#6e4322" }} />)}
              </View>
              <T tiny muted>{h.cap ? `${h.count} / ${h.cap} 人` : `${h.count} 人住在這裡`}</T>
            </View>
          </View>
          {v.canPick ? (
            <Btn
              small
              flex={false}
              label={h.full ? "已住滿" : "住進這間"}
              disabled={h.full}
              onPress={async () => {
                if (!(await confirmSheet(`住進「${h.name}」？`, "選了以後不能自己換小屋。", "住進去"))) return;
                try {
                  await api("POST", `/activities/${id}/houses/${h.id}/join`);
                  flash("歡迎入住！", h.name);
                  router.replace(`/activity/${id}`);
                } catch (e) {
                  flashError(e);
                  await reload();
                }
              }}
            />
          ) : null}
        </FarmPanel>
      ))}
      <PixelBox tone="sky" bw={2} pad={8} gap={0}><T tiny muted>床位數（每間人數上限）由助教在作業設定裡決定。</T></PixelBox>
    </Screen>
  );
}
