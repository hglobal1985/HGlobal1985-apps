import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import type { JournalEntry } from "@homework/contract";
import type { ArtName } from "@/farm/art";
import { Sprite } from "@/farm/sprite";
import { FarmBanner, FarmPanel, GameText } from "@/farm/ui";
import { useData } from "@/state/session";
import { Empty, Loading, Note, Screen, T } from "@/kit";

const EV: Record<JournalEntry["event"], { label: string; art: ArtName }> = {
  submit: { label: "把作物放進出貨箱（送出作業）", art: "chest" },
  unsubmit: { label: "把作物拿回來修改（收回）", art: "sprout" },
  return: { label: "郵差把作物退回來了", art: "wilt" },
  leader_ok: { label: "屋長檢查過了（組長確認）", art: "flowerGold" },
  grade: { label: "老師評分，作物結果了", art: "tomato" },
};

/** 農場日誌：這一項作業的每一次送出、收回、退回與評分（杜杜龍 2026-11-30；id＝作業項目編號，看自己的）。 */
export default function Journal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useData<JournalEntry[]>(`/items/${id}/journal`);
  if (!data) return <Screen title="農場日誌">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  return (
    <Screen title="農場日誌">
      <FarmBanner title="農場日誌" sub="這份作業的每一步都記在這裡" />
      {!data.length ? <Empty title="還沒有紀錄" note="送出作業後，每一次修改與批改都會記在日誌裡。" /> : null}
      {data.map((e) => (
        <FarmPanel key={e.id} gap={4}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Sprite name={EV[e.event]?.art ?? "seed"} px={2} />
            <View style={{ flex: 1 }}>
              <GameText size={15}>{EV[e.event]?.label ?? e.event}{e.points != null ? `　+${e.points}` : ""}</GameText>
              <T tiny muted>{new Date(e.createdAt).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</T>
            </View>
          </View>
          {e.note ? <T small>{e.note}</T> : null}
        </FarmPanel>
      ))}
    </Screen>
  );
}
