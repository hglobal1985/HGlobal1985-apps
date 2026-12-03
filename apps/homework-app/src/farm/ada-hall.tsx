import { router } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SHOP_CATS, type ActivityCard, type ActivityView, type ExploreCard, type Certificate, type FarmTask, type FarmView, type GroupView, type PeopleView, type Person, type RankView, type ShopCat, type ShopItem, type ShopView } from "@homework/contract";
import { api } from "@/api/client";
import type { ArtName } from "@/farm/art";
import { PixelBox } from "@/farm/pixel-box";
import { Sprite } from "@/farm/sprite";
import { Bob } from "@/farm/anim";
import { celebrate } from "@/farm/fx";
import { DockButton, OutlinedLabel, rememberActivity, useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { NewActivity } from "@/features/new-activity";
import { courseLabel, joinText, shareLink } from "@/features/share";
import { AdaTopBar } from "@/farm/ada-topbar";
import { HallIcon, type HallIconKind } from "@/farm/hall-icons";
import { FlagDepth } from "@/farm/ada-flags";
import { GamePanel } from "@/farm/ada-panel";
import { HallInterior } from "@/farm/ada-interior";
import { setFarmTheme, useSkin } from "@/farm/themes";
import { Coin, FarmPanel, GameText, Mci } from "@/farm/ui";
import { prefetch, useData, useSession } from "@/state/session";
import { GameDialog } from "@/lib/game-dialog";
import { GroupRewardSheet, RewardChips } from "@/features/reward";
import { Dropdown } from "@/ui/dropdown";
import { Avatar, Btn, Chip, Empty, Field, flash, flashError, Loading, Note, Progress, RoleTag, Sheet, T } from "@/kit";

type Tab = "task" | "shop" | "book" | "rank" | "show" | "cert" | "house";
const BADGE_ART: Record<string, ArtName> = { seed: "seed", flower: "flower", fruit: "tomato", star5: "star", streak: "flowerGold", friend: "gift", chatty: "letter", all: "trophy" };
const SHOP_ART: Record<string, ArtName> = { pet_cat: "cat", pet_bunny: "bunny", pet_dog: "dog", deco_rainbow: "rainbow", deco_flowers: "flowers" };

/**
 * 美國總部亞達城的交誼廳（杜杜龍 2026-12-02）：所有功能放在同一個畫面、不用上下滑，沒有上方工具列；
 * 金色大理石牆＋玻璃展板的場景，下方是一排排功能按鈕（樣式同首頁「班主任回覆」：圖示方框＋描邊字）；
 * 按一個功能就從下面拉起面板顯示內容（面板裡才可以捲動）。
 */
/** 一組功能鈕的順序（B 款弧形排列，杜杜龍 2026-12-02；展覽館改名「後花園」，是整頁地圖，不開視窗）。 */
type HallKey = Exclude<Tab, "show"> | "garden";

/** 一門課程的交誼廳（網址是 `/` 或 `/<課程編號>`，見 app/[n].tsx 與 app/(tabs)/index.tsx）。 */
export function CourseHall({ id: courseId, guestPanel }: { id: string | null; guestPanel?: ReactNode }) {
  // id＝null：還沒加入任何課程的人也看得到交誼廳（杜杜龍 2026-12-02）；六顆功能鈕與中央鈕都只開「我要交作業」選課程
  const id = courseId ?? "";
  useFullBleed();
  const { me } = useSession();
  const farm = useData<FarmView>(courseId ? `/activities/${id}/farm` : null);
  const act = useData<ActivityView>(courseId ? `/activities/${id}` : null);
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState({ w: 390, h: 640 });
  const [panel, setPanel] = useState<HallKey | "switch" | null>(null);
  useEffect(() => (courseId ? rememberActivity(id) : undefined), [id, courseId]);
  // 進交誼廳就先把後花園的資料讀好（杜杜龍 2026-12-02：進後花園等太久）
  useEffect(() => {
    if (guestPanel) return;
    const t = setTimeout(() => {
      prefetch("/garden");
      prefetch("/garden/cards");
    }, 300);
    return () => clearTimeout(t);
  }, [id]);
  const buttons: { key: HallKey; label: string; art?: ArtName; icon?: HallIconKind; badge?: number }[] = [
    { key: "task", label: "任務", art: "gift", badge: farm.data?.tasks.filter((t) => t.done && !t.claimed).length },
    { key: "shop", label: "商店", icon: "shop" },
    { key: "garden", label: "後花園", icon: "garden" },
    { key: "house", label: "小屋", icon: "cabin" }, // 小屋排在後花園右邊（杜杜龍 2026-12-02）
    { key: "rank", label: "排行", art: "trophy" },
    { key: "cert", label: "證書", art: "star" },
  ];
  const label = panel === "switch" ? (guestPanel ? "登入" : "我要交作業") : buttons.find((x) => x.key === panel)?.label;
  // 關掉視窗、等它退掉自己的瀏覽紀錄之後再前往別頁（否則前往會被退回來）
  const go = (path: string) => {
    setPanel(null);
    setTimeout(() => router.push(path as never), 320);
  };
  // 國旗景深走廊：從「四大基石展板」底座下面開始（展板保持清晰、不被旗擋住），到下方功能按鈕上緣為止
  const R = Math.min(box.w / 2 - 40, 150); // 彩虹弧半徑（圓弧，按鈕之間不會互相蓋住）
  const sc = box.w / 390;
  const DOWN = 10; // 四大基石展板位置（杜杜龍 2026-12-02：先上提過，之後又要求往下移一些）
  const flagTop = Math.round(box.h * 0.27 + 18 * sc + DOWN); // 展板底座（深色橫條）的下緣；最遠的旗子貼在這裡
  // 弧形按鈕最上緣以上才是國旗走廊（國名標籤在走廊裡，不能被按鈕蓋住；杜杜龍 2026-12-02 回報 Mac 瀏覽器國名被遮）
  const flagH = Math.max(150, Math.round(box.h - insets.bottom - (106 + R) - flagTop)); // 到弧形按鈕最上緣為止
  // 先畫出場景與按鈕，下一格再畫國旗：進交誼廳第一次不會因為一次畫太多東西而整頁空白
  const [flagsOn, setFlagsOn] = useState(false);
  const zoom = useRef(new Animated.Value(1)).current; // 國旗前進後退時，四大基石展板跟著微微放大縮小
  useEffect(() => {
    const t = setTimeout(() => setFlagsOn(true), 0);
    return () => clearTimeout(t);
  }, []);
  // B 款：六顆功能鈕排成彩虹弧，中央一顆大金色圓鈕＝我要交作業（選課程）
  const hubC = { x: box.w / 2, y: box.h - insets.bottom - 92 };
  const arcY = hubC.y + 28; // 弧的圓心比大圓鈕低一點：兩側最下面的按鈕與「切換課程」的字、作業名牌同高（切齊）
  const act0 = act.data?.activity.title ?? "";
  return (
    <View style={{ flex: 1 }} onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        const h = Math.floor(e.nativeEvent.layout.height);
        if (w > 50 && h > 50) setBox({ w, h });
      }}>
      <HallInterior width={box.w} height={box.h} zoom={zoom} down={DOWN} />
      {guestPanel ? null : <AdaTopBar title={act0} total={act.data?.total} showTitle={false} />}
      {/* 國旗在最底層：走過身邊的模糊旗子從下面滑過，功能按鈕永遠在旗子的最上層 */}
      {flagsOn ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: flagTop, height: flagH }}>
          <FlagDepth width={box.w} height={flagH} zoom={zoom} bottomGap={box.h - flagTop - flagH} country={me?.country} />
        </View>
      ) : null}
      {buttons.map((b, i) => {
        const a = Math.PI - (Math.PI / (buttons.length - 1)) * i;
        const x = hubC.x + R * Math.cos(a);
        const y = arcY - R * Math.sin(a);
        return (
          <View key={b.key} style={{ position: "absolute", left: x - 32, top: y - 30, width: 64, alignItems: "center" }}>
            <DockButton art={b.art} icon={b.icon ? <HallIcon kind={b.icon} /> : undefined} label={b.label} badge={b.badge || undefined} onPress={() => (b.key === "garden" && !guestPanel ? router.push("/garden" as never) : guestPanel ? setPanel("switch") : setPanel(b.key))} />
          </View>
        );
      })}
      <SwitchHub x={hubC.x} y={hubC.y} onPress={() => setPanel("switch")} />
      <GamePanel open={panel !== null} title={label} onClose={() => setPanel(null)}>
        {panel === "switch" && guestPanel ? guestPanel : null}
        {panel === "switch" && !guestPanel ? <SwitchActivity current={id} go={go} onClose={() => setPanel(null)} /> : null}
        {panel === "cert" && !courseId ? <Empty title="加入課程後才有證書" note="完成課程後，這裡會有你的豐收證書。" /> : null}
        {panel === "task" ? (
          <>
            <Tasks id={courseId ? id : null} farm={farm} />
            {/* 圖鑑併進任務（杜杜龍 2026-12-02）：完成對應的事就點亮，任務的獎勵幣在上面領取 */}
            <GameText size={18}>圖鑑</GameText>
            <Book farm={farm.data} />
          </>
        ) : null}
        {panel === "shop" ? <Shop onChange={farm.reload} /> : null}
        {panel === "rank" ? <RankPanel id={id} /> : null}
        {panel === "cert" && courseId ? <Cert id={id} /> : null}
        {panel === "house" ? <HousePanel id={id} go={go} /> : null}
      </GamePanel>
    </View>
  );
}

/** 中央的大金色圓鈕＝我要交作業（杜杜龍 2026-12-02：原「切換課程」；按鈕下方不再顯示課程名稱）；點了選要交哪一門作業。 */
function SwitchHub({ x, y, onPress }: { x: number; y: number; onPress: () => void }) {
  return (
    <View style={{ position: "absolute", left: x - 70, top: y - 46, width: 140, alignItems: "center" }} pointerEvents="box-none">
      <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel="我要交作業，選擇要交的課程">
        <View style={{ alignItems: "center" }}>
          <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: "#ffc928", borderWidth: 4, borderColor: "#4a3a5a", alignItems: "center", justifyContent: "center", shadowColor: "#ffe27a", shadowOpacity: 0.9, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, elevation: 6 }}>
            <View style={{ position: "absolute", top: 6, left: 14, width: 34, height: 14, borderRadius: 7, backgroundColor: "rgba(255,255,255,.55)" }} />
            <Mci name="book-open-page-variant" size={46} color="#4a3a5a" />
          </View>
          <OutlinedLabel size={14}>我要交作業</OutlinedLabel>
        </View>
      </Squish>
    </View>
  );
}

/** 「切換課程」視窗：列出我所有的作業，點一門就換成那門作業的交誼廳（金幣、任務、小屋、排行都跟著換）。班主任／助教還有批改與管理入口。 */
function SwitchActivity({ current, go, onClose }: { current: string; go: (path: string) => void; onClose: () => void }) {
  const { me } = useSession();
  const home = useData<ActivityCard[]>("/home");
  const [adding, setAdding] = useState(false);
  // 全部課程（所有登入的人都看得到；杜杜龍 2026-12-02）：最上方可搜尋名稱、編號、主辦單位；點課程進「課程介紹」，在那裡輸入課程密碼加入
  const all = useData<ExploreCard[]>("/explore");
  const [q, setQ] = useState("");
  const kw = q.trim().toLowerCase();
  const others = (all.data ?? []).filter((x) => (kw ? [x.title, x.host ?? "", String(x.shortNo), x.summary].some((t) => t.toLowerCase().includes(kw)) : !x.joined));
  const mine = kw ? home.data?.filter((a) => a.title.toLowerCase().includes(kw) || String(a.shortNo) === kw) : home.data;
  const explore = (x: ExploreCard) => {
    onClose();
    setTimeout(() => router.push(`/explore/${x.id}` as never), 320);
  };
  if (!home.data) return home.error ? <Note tone="bad">{home.error}</Note> : <Loading />;
  const open = (a: ActivityCard) => {
    // 點一門作業＝進那門作業的「中央花園」（藍天、建築物、一塊塊花圃那一頁，杜杜龍 2026-12-02）；點建築物回交誼廳
    setFarmTheme(a.theme);
    onClose();
    setTimeout(() => router.replace(`/activity/${a.id}` as never), 320);
  };
  const statusText = (a: ActivityCard) => (a.status === "draft" ? "草稿" : a.status === "closed" ? "已結束" : "進行中");
  return (
    <>
      <Field value={q} onChangeText={setQ} placeholder="🔍 搜尋全部課程（名稱、編號、主辦單位）" returnKeyType="search" autoCorrect={false} />
      {!home.data.length && !kw ? <Empty title="還沒有作業" note="請點助教給你的加入連結，或從下方「其他課程」輸入課程密碼加入。" /> : null}
      {mine?.map((a) => {
        const teacher = a.role !== "student";
        return (
          <FarmPanel key={a.id} tone={a.id === current ? "wood" : undefined} onPress={() => open(a)} gap={6}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: "#7fd1ff", borderWidth: 3, borderColor: "#4a3a5a", alignItems: "center", justifyContent: "center" }}>
                <Mci name="book-open-page-variant" size={26} color="#4a3a5a" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <GameText size={16}>{a.title}</GameText>
                <T small muted>
                  {[statusText(a), teacher ? (a.role === "manager" ? "助教" : "班主任") : a.groupName ?? "尚未分組", teacher ? (a.toReview ? `待批改 ${a.toReview}` : "") : a.todo ? `待繳 ${a.todo}` : ""].filter(Boolean).join("・")}
                </T>
                {/* 標籤放在文字下方（杜杜龍 2026-12-02 截圖：標籤太寬把課程名稱擠成一字一行） */}
                <View style={{ flexDirection: "row", marginTop: 6 }}>
                  <Chip tone={a.id === current ? "ok" : "gold"} label={a.id === current ? "目前・進中央花園" : "進中央花園"} />
                </View>
              </View>
            </View>
            {(teacher || a.isLeader || a.isVice) ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {/* 批改的唯一入口（杜杜龍 2026-12-02）：班主任、助教、組長都從這顆按鈕進批改台 */}
                <Btn small flex={false} kind="grey" label={a.toReview ? `批改（${a.toReview}）` : "批改"} onPress={() => go(`/review/${a.id}`)} />
                {teacher ? <Btn small flex={false} kind="grey" label="名單與成績" onPress={() => go(`/scores/${a.id}`)} /> : null}
                {teacher ? <Btn small flex={false} kind="grey" label="設定" onPress={() => go(`/manage/${a.id}`)} /> : null}
              </View>
            ) : null}
          </FarmPanel>
        );
      })}
      {others.length ? <GameText size={16}>{kw ? "搜尋結果" : "其他課程"}</GameText> : kw && !mine?.length ? <Empty title="找不到符合的課程" note="換個關鍵字試試。" /> : null}
      {others.slice(0, 40).map((x) => (
        <FarmPanel key={x.id} onPress={() => explore(x)} gap={4}>
          <GameText size={16}>{x.title}</GameText>
          <T small muted>{[`${x.shortNo} 號`, x.host, x.startsOn ? `${x.startsOn}～${x.endsOn ?? ""}` : null].filter(Boolean).join("・")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
            {x.joined ? <Chip tone="ok" label="已加入" /> : x.status === "closed" ? <Chip label="已結束" /> : x.hasPassword ? <Chip tone="gold" label="輸入密碼加入" /> : <Chip label="用連結加入" />}
          </View>
        </FarmPanel>
      ))}
      {me?.superAdmin ? <Btn flex={false} icon="add-circle-outline" label="新增課程" onPress={() => setAdding(true)} /> : null}
      <NewActivity open={adding} onClose={() => setAdding(false)} onDone={(nid) => { setAdding(false); go(`/manage/${nid}`); }} />
    </>
  );
}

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
function Tasks({ id, farm }: { id: string | null; farm: { data: FarmView | null; error: string | null; reload: () => Promise<void> } }) {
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

/** 商店有素材畫的幾件（其餘用表情符號圖）。 */
function ShopPic({ x }: { x: ShopItem }) {
  const art = SHOP_ART[x.id];
  return art ? <Sprite name={art} px={x.id === "deco_rainbow" ? 1.6 : 2.4} /> : <Text style={{ fontSize: 38 }}>{x.emoji}</Text>;
}

/** 外觀商店（杜杜龍 2026-12-02）：一列 3 個商品、分類篩選、每天隨機 4～9 折特價；超級管理員點價格可直接改定價。 */
function Shop({ onChange }: { onChange: () => Promise<void> }) {
  const shop = useData<ShopView>("/farm/shop");
  const [cat, setCat] = useState<ShopCat | "全部">("全部");
  const [catOpen, setCatOpen] = useState(false);
  const [edit, setEdit] = useState<ShopItem | null>(null);
  const [buying, setBuying] = useState<ShopItem | null>(null); // 購買確認視窗（共用 GameDialog）
  const [priceText, setPriceText] = useState("");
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
  const tap = async (x: ShopItem) => {
    if (x.owned) return flash("已經在你的花園了", "買過的商品會自動出現在所有課程的中央花園");
    if (v.coins < x.price) return flash("金幣不夠", `需要 ${x.price} 枚，你有 ${v.coins} 枚`, true);
    setBuying(x);
  };
  const saveEdit = async (price: number | null) => {
    if (!edit) return;
    try {
      await api("PUT", "/admin/shop/price", { id: edit.id, price });
      flash("已更新定價", price === null ? "已還原預設定價" : `${edit.name}：${price} 枚`);
      setEdit(null);
      await shop.reload();
    } catch (e) {
      flashError(e);
    }
  };
  const list = v.items.filter((x) => (cat === "全部" ? true : x.cat === cat));
  const rows: ShopItem[][] = [];
  for (let i = 0; i < list.length; i += 3) rows.push(list.slice(i, i + 3));
  return (
    <>
      <Dropdown flow label={cat === "全部" ? "全部類別" : cat} value={cat} options={(["全部", ...SHOP_CATS] as const).map((k) => ({ value: k, label: k === "全部" ? "全部類別" : k }))} open={catOpen} onOpenChange={setCatOpen} onPick={(k) => { setCat(k as ShopCat | "全部"); setCatOpen(false); }} />
      {v.canEdit ? <T tiny muted>超級管理員：點商品的價格可以直接修改定價。</T> : null}
      {!list.length ? <Empty title="這個分類沒有商品" /> : null}
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row", gap: 8 }}>
          {row.map((x) => (
            <View key={x.id} style={{ flex: 1 }}>
              <FarmPanel tone={x.owned ? "gold" : x.discount ? "wood" : "cream"} gap={4} onPress={() => void tap(x)}>
                <View style={{ alignItems: "center", gap: 2 }}>
                  {x.discount ? (
                    <View style={{ position: "absolute", right: -4, top: -4, zIndex: 2, backgroundColor: "#f0453a", borderRadius: 8, borderWidth: 2, borderColor: "#fff", paddingHorizontal: 5 }}>
                      <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>{`${x.discount}折`}</Text>
                    </View>
                  ) : null}
                  <View style={{ height: 52, justifyContent: "center" }}><ShopPic x={x} /></View>
                  <GameText size={13}>{x.name}</GameText>
                  {x.owned ? (
                    <Chip tone="ok" label="已在花園" />
                  ) : (
                    <Pressable accessibilityRole={v.canEdit ? "button" : undefined} accessibilityLabel={v.canEdit ? `修改${x.name}的定價` : undefined} disabled={!v.canEdit} onPress={() => { setEdit(x); setPriceText(String(x.basePrice)); }} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 3, minHeight: 28 }}>
                      <Coin size={18} />
                      <GameText size={15}>{x.price}</GameText>
                      {x.discount ? <Text style={{ fontSize: 11, color: "#8a7a6a", textDecorationLine: "line-through", fontWeight: "700" }}>{x.basePrice}</Text> : null}
                      {v.canEdit ? <Mci name="pencil" size={13} color="#6e4f30" /> : null}
                    </Pressable>
                  )}
                  <T tiny muted style={{ textAlign: "center" }}>{x.owned ? "自動套用中" : v.coins >= x.price ? "點一下買下" : "金幣不夠"}</T>
                </View>
              </FarmPanel>
            </View>
          ))}
          {Array.from({ length: 3 - row.length }, (_, k) => <View key={`sp${k}`} style={{ flex: 1 }} />)}
        </View>
      ))}
      <GameDialog
        open={!!buying}
        emoji={buying?.emoji ?? "🛍️"}
        title={`買下「${buying?.name ?? ""}」？`}
        message={buying ? `會用掉 ${buying.price} 枚金幣（不影響成績）。買下後自動放進你所有課程的花園。` : undefined}
        onClose={() => setBuying(null)}
        actions={[
          { label: "買下", onPress: () => { const x = buying; setBuying(null); if (x) void act(() => api("POST", "/farm/shop/buy", { id: x.id }), "買到了！已自動放進所有課程的花園"); } },
          { label: "再想想", onPress: () => setBuying(null), tone: "cancel" },
        ]}
      />
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit ? `修改「${edit.name}」定價` : undefined} dirty={!!edit && priceText !== String(edit.basePrice)} footer={<Btn label="儲存定價" onPress={() => void saveEdit(Number(priceText))} disabled={!/^\d{1,4}$/.test(priceText) || Number(priceText) < 1} />}>
        <Field label="定價（枚金幣，1～9999）" value={priceText} onChangeText={(t) => setPriceText(t.replace(/[^\d]/g, ""))} keyboardType="numeric" maxLength={4} />
        <T small muted>今日特價會在這個定價上打折。</T>
        <Btn flex={false} kind="grey" label="還原預設定價" onPress={() => void saveEdit(null)} />
      </Sheet>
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

/** 課程下拉（杜杜龍 2026-12-02）：排行、小屋會列出所有課程的內容，所以可以點開下拉選要看哪一門課程（預設是目前這門）。 */
/** 小屋與排行共用：放大鏡圖示＋課程下拉選單（杜杜龍 2026-12-03）；選了課程，內容直接顯示在下方同一頁，不另開視窗。 */
function CoursePicker({ value, onChange, list }: { value: string; onChange: (id: string) => void; list: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  const cur = list.find((a) => a.id === value);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, zIndex: 20 }}>
      <View style={{ height: 40, justifyContent: "center" }}><Mci name="magnify" size={28} color="#4a3a5a" /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Dropdown flow label={cur?.title ?? "選擇課程"} value={value} options={list.map((a) => ({ value: a.id, label: a.title }))} open={open} onOpenChange={setOpen} onPick={(v) => { onChange(v); setOpen(false); }} />
      </View>
    </View>
  );
}

/** 小屋、排行的共同外框：預設選目前的課程（沒有就選第一門）；沒加入任何課程就提示。 */
function CourseView({ id, children }: { id: string; children: (sel: string) => ReactNode }) {
  const home = useData<ActivityCard[]>("/home");
  const [pick, setPick] = useState(id);
  if (!home.data) return home.error ? <Note tone="bad">{home.error}</Note> : <Loading />;
  if (!home.data.length) return <Empty title="還沒有加入課程" note="加入課程後，這裡就看得到你的小屋與排行。" />;
  const sel = home.data.some((a) => a.id === pick) ? pick : home.data[0]!.id;
  return (
    <>
      <CoursePicker value={sel} onChange={setPick} list={home.data} />
      {children(sel)}
    </>
  );
}

/** 排行榜開放給所有人（杜杜龍 2026-12-03）：課程下拉列出全部公開課程（我參加的排前面），不用加入也能看。 */
function RankPanel({ id }: { id: string }) {
  const home = useData<ActivityCard[]>("/home");
  const all = useData<ExploreCard[]>("/explore");
  const [pick, setPick] = useState(id);
  if (!home.data || !all.data) return home.error || all.error ? <Note tone="bad">{home.error ?? all.error}</Note> : <Loading />;
  const mine = new Set(home.data.map((a) => a.id));
  const list = [...home.data.map((a) => ({ id: a.id, title: a.title })), ...all.data.filter((x) => !mine.has(x.id)).map((x) => ({ id: x.id, title: x.title }))];
  if (!list.length) return <Empty title="還沒有課程" note="有課程之後，這裡就看得到排行榜。" />;
  const sel = list.some((a) => a.id === pick) ? pick : list[0]!.id;
  return (
    <>
      <CoursePicker value={sel} onChange={setPick} list={list} />
      <Rank key={sel} id={sel} />
    </>
  );
}

function HousePanel({ id, go }: { id: string; go: (path: string) => void }) {
  return <CourseView id={id}>{(sel) => <HouseBody key={sel} id={sel} go={go} />}</CourseView>;
}
function HouseBody({ id, go }: { id: string; go: (path: string) => void }) {
  const act = useData<ActivityView>(`/activities/${id}`);
  return <MyHouse id={id} v={act.data} error={act.error} go={go} />;
}

function Rank({ id }: { id: string }) {
  const r = useData<RankView>(`/activities/${id}/ranking`);
  const act = useData<ActivityView>(`/activities/${id}`);
  const [editing, setEditing] = useState(false);
  if (!r.data) return r.error ? <Note tone="bad">{r.error}</Note> : <Loading />;
  const v = r.data;
  const teacher = !!act.data && act.data.role !== "student";
  return (
    <>
      <T small muted>{v.houses.length ? "小屋排行比的是全組的平均分數（全組成員成績分數加總÷人數）。" : "這門課沒有分組，比的是個人成績分數。"}{v.fundLesson ? `集資包是「${v.fundLesson}」：全組每個人每一項都出貨，就集滿一格。` : ""}</T>
      {v.groupRewards.length || teacher ? (
        <FarmPanel tone="wood" gap={6}>
          <GameText size={16}>組別獎勵</GameText>
          {v.groupRewards.length ? v.groupRewards.map((g) => (
            <View key={g.rank} style={{ gap: 4 }}>
              <T small bold>{`第 ${g.rank} 名的小屋，每位成員得到`}</T>
              <RewardChips reward={g.reward} />
            </View>
          )) : <T small muted>還沒有設定。班主任可以設定前幾名的小屋有什麼實體獎勵。</T>}
          {teacher ? <Btn small flex={false} kind="grey" label="設定組別獎勵" onPress={() => setEditing(true)} /> : null}
        </FarmPanel>
      ) : null}
      {teacher ? <GroupRewardSheet open={editing} id={id} rewards={v.groupRewards} onClose={() => setEditing(false)} onDone={() => void r.reload()} /> : null}
      {!v.houses.length && !v.personal?.length ? <Empty title={v.hidden > 0 ? "還沒有人上榜" : "還沒有小屋"} note={v.hidden > 0 ? "有分數之後，前 30% 會出現在這裡。" : "班主任建好分組後這裡就會出現。"} /> : null}
      {v.houses.map((h) => (
        <FarmPanel key={h.id} tone={h.mine ? "gold" : "cream"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 36, alignItems: "center" }}><GameText size={24}>{h.rank}</GameText></View>
            <Sprite name="house" px={1} />
            <View style={{ flex: 1 }}>
              <GameText size={16}>{h.name}{h.mine ? "（我的小屋）" : ""}</GameText>
              <T tiny muted>{h.members} 位居民</T>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Coin size={24} /><GameText size={18}>{h.score}</GameText></View>
          </View>
          {h.reward ? (
            <>
              <T tiny bold>{`得到：`}</T>
              <RewardChips reward={h.reward} />
              {h.memberNames?.length ? <T tiny muted>{`成員：${h.memberNames.join("、")}`}</T> : null}
            </>
          ) : null}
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
          <GameText size={16}>個人排行</GameText>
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
      {v.hidden > 0 ? <T small muted>{`只公開前 30% 的名次，其餘 ${v.hidden} 個名次不公開。`}</T> : null}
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
      <Text style={{ color: "#4a2c14", textAlign: "center", lineHeight: 22, fontWeight: "700" }}>在「{v.title}」{v.houseName ? `（${v.houseName}小屋）` : ""}認真耕耘花園，{"\n"}一共收成 {v.total} 枚金幣。</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Sprite name="star" px={3} /><Sprite name="tomato" px={3} /><Sprite name="star" px={3} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => flash("可以截圖保存", "長按畫面或用手機截圖")}>
        <Text style={{ color: "#6e4f30", fontSize: 13, fontWeight: "700" }}>頒發日期 {v.issuedOn}</Text>
      </Pressable>
    </PixelBox>
  );
}

/** 小屋（美國總部亞達城風格：選小屋、本組名單、確認組員作業、花園日誌，以及所有「分享」功能集中在這裡；杜杜龍 2026-12-02）。 */
function MyHouse({ id, v, error, go }: { id: string; v: ActivityView | null; error: string | null; go: (path: string) => void }) {
  const people = useData<PeopleView>(`/activities/${id}/people`);
  if (!v) return error ? <Note tone="bad">{error}</Note> : <Loading />;
  return (
    <>
      <FarmPanel tone="wood" gap={8}>
        <GameText size={18}>{v.groupName ? `我的小屋：${v.groupName}${v.isLeader ? "（組長）" : v.isVice ? "（副組長）" : ""}` : "我還沒有小屋"}</GameText>
        {v.activity.groupMode === "self" && !v.groupId ? <Btn flex={false} icon="home-outline" label="選一間小屋" onPress={() => go(`/houses/${id}`)} /> : null}
        {v.groupId ? <Btn flex={false} kind="grey" label={v.isLeader || v.isVice ? "本組名單與分組" : "本組名單"} onPress={() => go(`/groups/${id}`)} /> : null}
        <Btn flex={false} kind="grey" label="花園日誌" onPress={() => go(`/journal/${id}`)} />
      </FarmPanel>
      <Roster people={people} mineGroupId={v.groupId} />
      <ShareSection id={id} v={v} people={people} />
    </>
  );
}

/** 詳細分組名單（杜杜龍 2026-12-02）：班主任與助教看得到全部小屋（每位成員、組長、副組長、目前總分）、尚未分組的人與班主任；學員只看得到自己這一組。 */
function Roster({ people, mineGroupId }: { people: { data: PeopleView | null; error: string | null }; mineGroupId: string | null }) {
  const p = people.data;
  if (!p) return people.error ? <Note tone="bad">{people.error}</Note> : <Loading />;
  const row = (m: Person) => (
    <View key={m.memberId} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 }}>
      <Avatar name={m.name} url={m.avatarUrl} sizePx={32} />
      <T bold style={{ flexShrink: 1 }}>{m.name}</T>
      <RoleTag isLeader={m.isLeader} isVice={m.isVice} />
      <View style={{ flex: 1 }} />
      {m.total != null ? <T small muted>{`${m.total} 分`}</T> : null}
    </View>
  );
  const lead = (g: GroupView) => [...g.members].sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || Number(b.isVice) - Number(a.isVice));
  return (
    <>
      <FarmPanel tone="wood" gap={2}>
        <GameText size={18}>{mineGroupId && p.groups.length === 1 ? "本組名單" : "全部小屋的分組名單"}</GameText>
        <T small muted>{p.groups.length ? `${p.groups.length} 間小屋・${p.groups.reduce((n, g) => n + g.members.length, 0)} 位學員` : "班主任建好分組後這裡就會出現。"}</T>
      </FarmPanel>
      {p.groups.map((g) => (
        <FarmPanel key={g.id} tone={g.id === mineGroupId ? "gold" : "cream"} gap={4}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <GameText size={16}>{g.name}</GameText>
            {g.id === mineGroupId ? <Chip tone="ok" label="我的小屋" /> : null}
            <T small muted style={{ marginLeft: "auto" }}>{`${g.members.length} 人`}</T>
          </View>
          {g.members.length ? lead(g).map(row) : <T small muted>還沒有人加入。</T>}
        </FarmPanel>
      ))}
      {p.unassigned.length ? (
        <FarmPanel gap={4}>
          <GameText size={16}>{`尚未分組（${p.unassigned.length} 人）`}</GameText>
          {p.unassigned.map(row)}
        </FarmPanel>
      ) : null}
      {p.staff.length ? (
        <FarmPanel gap={4}>
          <GameText size={16}>班主任與助教</GameText>
          {p.staff.map(row)}
        </FarmPanel>
      ) : null}
    </>
  );
}

/** 分享：組長發送分組連結（邀請組員）、助教邀請組長／班主任、分享作業加入連結——全部集中在小屋（杜杜龍 2026-12-02）。 */
function ShareSection({ id, v, people }: { id: string; v: ActivityView; people: { data: PeopleView | null; error: string | null } }) {
  const p = people.data;
  if (!p) return people.error ? <Note tone="bad">{people.error}</Note> : <Loading />;
  const groups = p.groups.filter((g) => p.canManage || p.canEditGroupId === g.id);
  const joinCode = (v.activity as { joinCode?: string }).joinCode;
  if (!groups.length && !p.canManage) return null;
  const run = async (f: () => Promise<void>) => {
    try {
      await f();
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <FarmPanel gap={8}>
      <GameText size={18}>分享連結</GameText>
      {p.canManage && joinCode ? <Btn flex={false} icon="share-social-outline" label="分享作業加入連結" onPress={() => run(() => shareLink(`/join/${joinCode}`, joinText("學員", courseLabel(v.activity))))} /> : null}
      {groups.map((g) => (
        <View key={g.id} style={{ gap: 6 }}>
          {g.joinCode ? <Btn flex={false} kind="grey" icon="share-social-outline" label={`分享「${g.name}」加入連結`} onPress={() => run(() => shareLink(`/join/${g.joinCode}`, joinText("學員", courseLabel(v.activity, g.name))))} /> : null}
          {p.canManage ? (
            <Btn
              flex={false}
              kind="grey"
              icon="person-add-outline"
              label={g.members.some((m) => m.isLeader) ? `「${g.name}」換組長（邀請連結）` : `邀請「${g.name}」的組長`}
              onPress={() =>
                run(async () => {
                  const r = await api<{ code: string }>("POST", `/activities/${id}/invites`, { role: "leader", groupId: g.id });
                  await shareLink(`/${r.code}`, joinText("組長", courseLabel(v.activity, g.name), "（7 天內有效，只能一人使用）"));
                })
              }
            />
          ) : null}
        </View>
      ))}
      {p.canManage ? (
        <Btn
          flex={false}
          kind="grey"
          icon="school-outline"
          label="產生班主任邀請連結"
          onPress={() =>
            run(async () => {
              const r = await api<{ code: string }>("POST", `/activities/${id}/invites`, { role: "teacher" });
              await shareLink(`/${r.code}`, joinText("班主任", courseLabel(v.activity), "（24 小時內有效，只能一人使用）"));
            })
          }
        />
      ) : null}
      {!p.canManage ? <T small muted>組員點這個連結登入，就會直接加入你這一組；你會收到通知。</T> : <T small muted>班主任邀請連結 24 小時有效、只能一人使用；組長邀請連結 7 天有效。</T>}
    </FarmPanel>
  );
}
