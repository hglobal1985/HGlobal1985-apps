import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ActivityView, Certificate, FarmView, RankView, ShopView, ShowcaseEntry } from "@homework/contract";
import { api } from "@/api/client";
import type { ArtName } from "@/farm/art";
import { PixelBox } from "@/farm/pixel-box";
import { Sprite } from "@/farm/sprite";
import { Bob } from "@/farm/anim";
import { celebrate } from "@/farm/fx";
import { DockButton, useFullBleed } from "@/farm/ada-dock";
import { AdaTopBar } from "@/farm/ada-topbar";
import { FlagDepth } from "@/farm/ada-flags";
import { GamePanel } from "@/farm/ada-panel";
import { HallInterior } from "@/farm/ada-interior";
import { useFarmTheme, useSkin } from "@/farm/themes";
import { Coin, CoinBadge, FarmBanner, FarmPanel, GameText } from "@/farm/ui";
import { useData, useSession } from "@/state/session";
import { Btn, Chip, confirmSheet, Empty, flash, flashError, Loading, Note, Progress, Screen, Seg, T } from "@/kit";

type Tab = "task" | "shop" | "book" | "rank" | "show" | "cert" | "house";
const BADGE_ART: Record<string, ArtName> = { seed: "seed", flower: "flower", fruit: "tomato", star5: "star", streak: "flowerGold", friend: "gift", chatty: "letter", all: "trophy" };
const SHOP_ART: Record<string, ArtName> = { pet_cat: "cat", pet_bunny: "bunny", pet_dog: "dog", deco_rainbow: "rainbow", deco_flowers: "flowers" };

/** 交誼廳（原「農場中心」，杜杜龍 2026-12-02 統一改名）：任務板、外觀商店、圖鑑、小屋排行、鎮上展覽館、豐收證書（杜杜龍 2026-11-30）。 */
export default function FarmCenter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return useFarmTheme() === "ada" ? <AdaHall id={id} /> : <ClassicHall id={id} />;
}

function ClassicHall({ id }: { id: string }) {
  const [tab, setTab] = useState<Tab>("task");
  const farm = useData<FarmView>(`/activities/${id}/farm`);
  return (
    <Screen title="交誼廳">
      <FarmBanner title="交誼廳" sub="任務、商店、圖鑑、排行" right={farm.data ? <CoinBadge value={farm.data.coins} /> : undefined} />
      <Seg<Tab> items={[["task", "任務板"], ["shop", "商店"], ["book", "圖鑑"], ["rank", "排行"], ["show", "展覽館"], ["cert", "證書"]]} value={tab} onChange={setTab} />
      {tab === "task" ? <Tasks id={id} farm={farm} /> : null}
      {tab === "shop" ? <Shop onChange={farm.reload} /> : null}
      {tab === "book" ? <Book farm={farm.data} /> : null}
      {tab === "rank" ? <Rank id={id} /> : null}
      {tab === "show" ? <Showcase id={id} /> : null}
      {tab === "cert" ? <Cert id={id} /> : null}
    </Screen>
  );
}

/**
 * 美國總部亞達城的交誼廳（杜杜龍 2026-12-02）：所有功能放在同一個畫面、不用上下滑，沒有上方工具列；
 * 金色大理石牆＋玻璃展板的場景，下方是一排排功能按鈕（樣式同首頁「老師回覆」：圖示方框＋描邊字）；
 * 按一個功能就從下面拉起面板顯示內容（面板裡才可以捲動）。
 */
function AdaHall({ id }: { id: string }) {
  useFullBleed();
  const { me } = useSession();
  const farm = useData<FarmView>(`/activities/${id}/farm`);
  const act = useData<ActivityView>(`/activities/${id}`);
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState({ w: 390, h: 640 });
  const [panel, setPanel] = useState<Tab | null>(null);
  const buttons: { key: Tab; label: string; art: ArtName; badge?: number }[] = [
    { key: "task", label: "任務", art: "gift", badge: farm.data?.tasks.filter((t) => t.done && !t.claimed).length },
    { key: "shop", label: "商店", art: "bag" },
    { key: "book", label: "圖鑑", art: "flowers" },
    { key: "rank", label: "排行", art: "trophy" },
    { key: "show", label: "展覽館", art: "sign" },
    { key: "cert", label: "證書", art: "star" },
    { key: "house", label: "小屋", art: "house" },
  ];
  const label = buttons.find((x) => x.key === panel)?.label;
  // 關掉視窗、等它退掉自己的瀏覽紀錄之後再前往別頁（否則前往會被退回來）
  const go = (path: string) => {
    setPanel(null);
    setTimeout(() => router.push(path as never), 320);
  };
  // 國旗景深走廊：從「四大基石展板」底座下面開始（展板保持清晰、不被旗擋住），到下方功能按鈕上緣為止
  const sc = box.w / 390;
  const DOWN = 56; // 國名標籤移到旗子中間後空出來的高度：整組四大基石展板往下移
  const flagTop = Math.round(box.h * 0.27 + 18 * sc + DOWN); // 展板底座（深色橫條）的下緣；最遠的旗子貼在這裡
  const flagH = Math.max(160, Math.round(box.h - insets.bottom - 10 - 160 - flagTop));
  // 先畫出場景與按鈕，下一格再畫國旗：進交誼廳第一次不會因為一次畫太多東西而整頁空白
  const [flagsOn, setFlagsOn] = useState(false);
  const zoom = useRef(new Animated.Value(1)).current; // 國旗前進後退時，四大基石展板跟著微微放大縮小
  useEffect(() => {
    const t = setTimeout(() => setFlagsOn(true), 0);
    return () => clearTimeout(t);
  }, []);
  return (
    <View style={{ flex: 1 }} onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        const h = Math.floor(e.nativeEvent.layout.height);
        if (w > 50 && h > 50) setBox({ w, h });
      }}>
      <HallInterior width={box.w} height={box.h} zoom={zoom} down={DOWN} />
      <AdaTopBar title={act.data?.activity.title ?? ""} total={act.data?.total} showTitle={false} />
      {/* 國旗在最底層：走過身邊的模糊旗子從下面滑過，功能按鈕永遠在旗子的最上層 */}
      {/* 交誼廳首頁：國旗景深走廊（上下滑動前進後退，看 61 國國旗；位置在四大基石展板下方） */}
      {flagsOn ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: flagTop, height: flagH }}>
          <FlagDepth width={box.w} height={flagH} zoom={zoom} bottomGap={box.h - flagTop - flagH} country={me?.country} />
        </View>
      ) : null}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 10, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", rowGap: 10, paddingHorizontal: 8 }}>
        {buttons.map((b) => (
          <View key={b.key} style={{ width: "25%", alignItems: "center" }}>
            <DockButton art={b.art} label={b.label} badge={b.badge || undefined} onPress={() => setPanel(b.key)} />
          </View>
        ))}
      </View>
      <GamePanel open={panel !== null} title={label} onClose={() => setPanel(null)}>
        {panel === "task" ? <Tasks id={id} farm={farm} /> : null}
        {panel === "shop" ? <Shop onChange={farm.reload} /> : null}
        {panel === "book" ? <Book farm={farm.data} /> : null}
        {panel === "rank" ? <Rank id={id} /> : null}
        {panel === "show" ? <Showcase id={id} /> : null}
        {panel === "cert" ? <Cert id={id} /> : null}
        {panel === "house" ? <MyHouse id={id} v={act.data} error={act.error} go={go} /> : null}
      </GamePanel>
    </View>
  );
}

function Tasks({ id, farm }: { id: string; farm: { data: FarmView | null; error: string | null; reload: () => Promise<void> } }) {
  const v = farm.data;
  if (!v) return farm.error ? <Note tone="bad">{farm.error}</Note> : <Loading />;
  return (
    <>
      <FarmPanel tone="wood" gap={4}>
        <GameText size={18}>小鎮任務板</GameText>
        <T small muted>完成任務領金幣，金幣可以到商店換小動物和風景裝飾。金幣是額外獎勵，不影響你的成績。</T>
        <T small>連續準時出貨：{v.streak} 堂</T>
      </FarmPanel>
      {v.tasks.map((t) => (
        <FarmPanel key={t.id} tone={t.claimed ? "cream" : t.done ? "gold" : "cream"}>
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
                  await api("POST", `/activities/${id}/tasks/${t.id}/claim`);
                  flash("領到金幣了！", `+${t.reward}`);
                  celebrate();
                  await farm.reload();
                } catch (e) {
                  flashError(e);
                }
              }}
            />
          )}
        </FarmPanel>
      ))}
    </>
  );
}

function Shop({ onChange }: { onChange: () => Promise<void> }) {
  const shop = useData<ShopView>("/farm/shop");
  const v = shop.data;
  if (!v) return shop.error ? <Note tone="bad">{shop.error}</Note> : <Loading />;
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      flash(msg);
      celebrate();
      await Promise.all([shop.reload(), onChange()]);
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <>
      <FarmPanel tone="wood">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Sprite name="farmer" px={3} />
          <View style={{ flex: 1 }}>
            <GameText size={18}>外觀商店</GameText>
            <T small muted>老園丁的小攤子。你有 {v.coins} 枚金幣。</T>
          </View>
        </View>
      </FarmPanel>
      {v.items.map((x) => (
        <FarmPanel key={x.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 72, alignItems: "center" }}><Bob px={2}><Sprite name={SHOP_ART[x.id] ?? "gift"} px={x.id === "deco_rainbow" ? 2 : 3} /></Bob></View>
            <View style={{ flex: 1, gap: 2 }}>
              <GameText size={16}>{x.name}</GameText>
              <T small muted>{x.note}</T>
              {x.owned ? null : <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Coin size={24} /><GameText size={16}>{x.price}</GameText></View>}
            </View>
          </View>
          {x.owned ? (
            <Btn small flex={false} kind={x.equipped ? "grey" : "main"} label={x.equipped ? "卸下" : "使用"} onPress={() => act(() => api("POST", "/farm/shop/equip", { id: x.id, on: !x.equipped }), x.equipped ? "已卸下" : "已換上，回首頁看看")} />
          ) : (
            <Btn
              small
              flex={false}
              label={v.coins >= x.price ? "買下" : "金幣不夠"}
              disabled={v.coins < x.price}
              onPress={async () => {
                if (await confirmSheet(`買下「${x.name}」？`, `會用掉 ${x.price} 枚金幣（不影響成績）。`, "買下")) await act(() => api("POST", "/farm/shop/buy", { id: x.id }), "買到了！");
              }}
            />
          )}
        </FarmPanel>
      ))}
    </>
  );
}

function Book({ farm }: { farm: FarmView | null }) {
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

function Rank({ id }: { id: string }) {
  const r = useData<RankView>(`/activities/${id}/ranking`);
  if (!r.data) return r.error ? <Note tone="bad">{r.error}</Note> : <Loading />;
  const v = r.data;
  return (
    <>
      <T small muted>小屋排行比的是全組的總金幣（成績分數加總）。{v.fundLesson ? `集資包是「${v.fundLesson}」：全組每個人每一項都出貨，就集滿一格。` : ""}</T>
      {!v.houses.length ? <Empty title="還沒有小屋" note="老師建好分組後這裡就會出現。" /> : null}
      {v.houses.map((h) => (
        <FarmPanel key={h.id} tone={h.mine ? "gold" : "cream"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 36, alignItems: "center" }}><GameText size={24}>{h.rank}</GameText></View>
            <Sprite name="house" px={1} />
            <View style={{ flex: 1 }}>
              <GameText size={16}>{h.name}{h.mine ? "（我的小屋）" : ""}</GameText>
              <T tiny muted>{h.members} 位居民</T>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Coin size={24} /><GameText size={18}>{h.total}</GameText></View>
          </View>
          {h.fundTotal ? (
            <>
              <Progress value={h.fundDone / h.fundTotal} />
              <T tiny muted>{`集資包 ${h.fundDone} / ${h.fundTotal} 格`}</T>
            </>
          ) : null}
        </FarmPanel>
      ))}
      {v.personal ? (
        <>
          <GameText size={16}>個人排行（老師有開放）</GameText>
          {v.personal.map((p) => (
            <FarmPanel key={`${p.rank}-${p.name}-${p.mine}`} tone={p.mine ? "gold" : "cream"} gap={0}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <GameText size={18}>{p.rank}</GameText>
                <T bold style={{ flex: 1 }}>{p.name}{p.mine ? "（我）" : ""}</T>
                <GameText size={16}>{p.total}</GameText>
              </View>
            </FarmPanel>
          ))}
        </>
      ) : null}
    </>
  );
}

function Showcase({ id }: { id: string }) {
  const s = useData<ShowcaseEntry[]>(`/activities/${id}/showcase`);
  if (!s.data) return s.error ? <Note tone="bad">{s.error}</Note> : <Loading />;
  return (
    <>
      <FarmPanel tone="wood" gap={2}>
        <GameText size={18}>鎮上展覽館</GameText>
        <T small muted>老師挑選的好作品，大家可以參觀學習（不顯示分數）。</T>
      </FarmPanel>
      {!s.data.length ? <Empty title="展覽館還是空的" note="老師看到很棒的作品，會把它放進來。" /> : null}
      {s.data.map((e) => (
        <FarmPanel key={e.submissionId} onPress={() => router.push(`/sub/${e.submissionId}`)}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Sprite name="trophy" px={2} />
            <View style={{ flex: 1 }}>
              <GameText size={16}>{e.itemName}</GameText>
              <T small muted>{`${e.name}・${e.lessonTitle}・${e.files} 個檔案`}</T>
            </View>
          </View>
        </FarmPanel>
      ))}
    </>
  );
}

function Cert({ id }: { id: string }) {
  const c = useData<Certificate>(`/activities/${id}/certificate`);
  if (!c.data) return c.error ? <Note tone="bad">{c.error}</Note> : <Loading />;
  const v = c.data;
  if (!v.eligible) return <FarmPanel><View style={{ alignItems: "center", gap: 8 }}><Sprite name="seed" px={4} /><T style={{ textAlign: "center" }}>{v.reason}</T></View></FarmPanel>;
  return (
    <PixelBox tone="gold" bw={4} pad={18} gap={8} innerStyle={{ alignItems: "center", gap: 8 }}>
      <Bob px={4}><Sprite name="trophy" px={6} /></Bob>
      <GameText size={26}>豐收證書</GameText>
      <Text style={{ color: "#6e4f30", fontWeight: "700" }}>茲證明</Text>
      <GameText size={28}>{v.name}</GameText>
      <Text style={{ color: "#4a2c14", textAlign: "center", lineHeight: 22, fontWeight: "700" }}>在「{v.title}」{v.houseName ? `（${v.houseName}小屋）` : ""}認真種田，{"\n"}一共收成 {v.total} 枚金幣。</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Sprite name="star" px={3} /><Sprite name="tomato" px={3} /><Sprite name="star" px={3} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => flash("可以截圖保存", "長按畫面或用手機截圖")}>
        <Text style={{ color: "#6e4f30", fontSize: 13, fontWeight: "700" }}>頒發日期 {v.issuedOn}</Text>
      </Pressable>
    </PixelBox>
  );
}

/** 小屋（美國總部亞達城風格：原本首頁上的選小屋、本組名單、確認組員作業，全部搬進交誼廳）。 */
function MyHouse({ id, v, error, go }: { id: string; v: ActivityView | null; error: string | null; go: (path: string) => void }) {
  if (!v) return error ? <Note tone="bad">{error}</Note> : <Loading />;
  return (
    <FarmPanel tone="wood" gap={8}>
      <GameText size={18}>{v.groupName ? `我的小屋：${v.groupName}${v.isLeader ? "（屋長）" : ""}` : "我還沒有小屋"}</GameText>
      {v.activity.groupMode === "self" && !v.groupId ? <Btn flex={false} icon="home-outline" label="選一間小屋" onPress={() => go(`/houses/${id}`)} /> : null}
      {v.groupId ? <Btn flex={false} kind="grey" label={v.isLeader ? "本組名單與分組" : "本組名單"} onPress={() => go(`/groups/${id}`)} /> : null}
      {v.groupId && v.isLeader ? <Btn flex={false} label="確認組員作業" onPress={() => go(`/review/${id}`)} /> : null}
      <Btn flex={false} kind="grey" label="農場日誌" onPress={() => go(`/journal/${id}`)} />
    </FarmPanel>
  );
}
