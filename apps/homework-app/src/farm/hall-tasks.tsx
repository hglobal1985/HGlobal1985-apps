/** 交誼廳「任務」與圖鑑（從 ada-hall.tsx 拆出，杜杜龍 2026-12-03，內容不變）。 */
import { Text, View } from "react-native";
import { type FarmTask, type FarmView } from "@homework/contract";
import { api } from "@/api/client";
import type { ArtName } from "@/farm/art";
import { PixelBox } from "@/farm/pixel-box";
import { Sprite } from "@/farm/sprite";
import { celebrate } from "@/farm/fx";
import { useSkin } from "@/farm/themes";
import { Coin, FarmPanel, GameText } from "@/farm/ui";
import { useData } from "@/state/session";
import { Btn, Chip, flash, flashError, Loading, Note, Progress, T } from "@/kit";


const BADGE_ART: Record<string, ArtName> = { seed: "seed", flower: "flower", fruit: "tomato", star5: "star", streak: "flowerGold", friend: "gift", chatty: "letter", all: "trophy" };
/** 一張任務卡（課程任務與全站任務共用）。 */
function TaskCard({ t, onClaim }: { t: FarmTask; onClaim: () => Promise<void> }) {
  return (
    <FarmPanel tone={t.claimed ? "cream" : t.done ? "gold" : "cream"}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <GameText size={16}>{t.title}</GameText>
          <T small muted>{t.note}</T>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Coin size={24} />
          <GameText size={18}>{`+${t.reward}`}</GameText>
        </View>
      </View>
      <Progress value={t.progress / t.goal} />
      <T tiny muted>{`${t.progress} / ${t.goal}`}</T>
      {t.claimed ? (
        <Chip tone="ok" label="已領取" />
      ) : (
        <Btn
          small
          flex={false}
          label={t.done ? "領獎勵" : "還沒完成"}
          disabled={!t.done}
          onPress={async () => {
            try {
              await onClaim();
              flash("領到金幣了！", `+${t.reward}`);
              celebrate();
            } catch (e) {
              flashError(e);
            }
          }}
        />
      )}
    </FarmPanel>
  );
}

/** 任務頁：上面是全站任務（沒有加入任何課程也能做），下面是這門課程的任務（有課程才有）。 */
export function Tasks({ id, farm }: { id: string | null; farm: { data: FarmView | null; error: string | null; reload: () => Promise<void> } }) {
  const v = farm.data;
  const gt = useData<{ tasks: FarmTask[] }>("/farm/tasks");
  if (id && !v) return farm.error ? <Note tone="bad">{farm.error}</Note> : <Loading />;
  return (
    <>
      {v ? (
        <FarmPanel tone="gold" gap={2}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Coin size={26} />
            <GameText size={18}>{`這門課程已獲得 ${v.earned} 金幣`}</GameText>
          </View>
          <T small muted>＝目前的個人總成績；目前持有 {v.coins} 金幣（買東西會減少，總成績不會）。</T>
        </FarmPanel>
      ) : null}
      <GameText size={16}>全站任務（不用加入課程）</GameText>
      {gt.data ? gt.data.tasks.map((t) => <TaskCard key={t.id} t={t} onClaim={async () => { await api("POST", `/farm/tasks/${t.id}/claim`); await Promise.all([gt.reload(), farm.reload()]); }} />) : gt.error ? <Note tone="bad">{gt.error}</Note> : <Loading />}
      {id && v ? (
        <>
          <GameText size={16}>這門課程的任務</GameText>
          {v.tasks.map((t) => <TaskCard key={t.id} t={t} onClaim={async () => { await api("POST", `/activities/${id}/tasks/${t.id}/claim`); await farm.reload(); }} />)}
        </>
      ) : (
        <T small muted>加入課程後，這裡還會多出課程任務（交作業、準時、連續準時…）。</T>
      )}
    </>
  );
}


export function Book({ farm }: { farm: FarmView | null }) {
  const sk = useSkin();
  const garden = sk.paper;
  if (!farm) return <Loading />;
  // 花園手帳：標本冊——每一頁一張貼了紙膠帶的標本卡，收集到的是彩色標本與編號，還沒收集的是虛線空格
  if (garden)
    return (
      <>
        <T small muted>標本冊：完成對應的事就會貼上一張標本。已收集 {farm.badges.filter((b) => b.done).length} / {farm.badges.length}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          {farm.badges.map((b, i) => (
            <View key={b.id} style={{ flexBasis: "46%", flexGrow: 1 }}>
              <View style={{ backgroundColor: b.done ? sk.cream : sk.wood, borderRadius: 6, borderWidth: 1.5, borderColor: sk.edge, borderStyle: b.done ? "solid" : "dashed", padding: 10, alignItems: "center", gap: 4, transform: [{ rotate: `${(i % 3 - 1) * 1.2}deg` }] }}>
                <View style={{ position: "absolute", top: -7, width: 54, height: 14, backgroundColor: sk.accent, opacity: 0.55, borderRadius: 2, transform: [{ rotate: "-3deg" }] }} />
                <GameText size={11} style={{ color: sk.muted, alignSelf: "flex-start" }}>No.{String(i + 1).padStart(2, "0")}</GameText>
                <View style={{ opacity: b.done ? 1 : 0.28 }}><Sprite name={BADGE_ART[b.id] ?? "star"} px={3} /></View>
                <GameText size={14}>{b.done ? b.name : "？？？"}</GameText>
                <Text style={{ fontSize: 12, color: sk.muted, textAlign: "center", fontWeight: "600" }}>{b.note}</Text>
              </View>
            </View>
          ))}
        </View>
      </>
    );
  return (
    <>
      <T small muted>圖鑑：完成對應的事就會點亮。已收集 {farm.badges.filter((b) => b.done).length} / {farm.badges.length}</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {farm.badges.map((b) => (
          <View key={b.id} style={{ flexBasis: "47%", flexGrow: 1 }}>
            <PixelBox tone={b.done ? "gold" : "dirt"} bw={2} pad={8} gap={4} innerStyle={{ alignItems: "center", gap: 4 }}>
              <View style={{ opacity: b.done ? 1 : 0.3 }}><Sprite name={BADGE_ART[b.id] ?? "star"} px={3} /></View>
              <GameText size={14} light={!b.done}>{b.done ? b.name : "？？？"}</GameText>
              <Text style={{ fontSize: 12, color: b.done ? "#6e4f30" : "#f2cb90", textAlign: "center", fontWeight: "700" }}>{b.note}</Text>
            </PixelBox>
          </View>
        ))}
      </View>
    </>
  );
}
