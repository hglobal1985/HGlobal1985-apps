import { router } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type ActivityView, type FarmView } from "@homework/contract";
import type { ArtName } from "@/farm/art";
import { DockButton, OutlinedLabel, rememberActivity, useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { AdaTopBar } from "@/farm/ada-topbar";
import { HallIcon, type HallIconKind } from "@/farm/hall-icons";
import { FlagDepth } from "@/farm/ada-flags";
import { buntingBottom, CountryLabel, FlagBunting } from "@/farm/ada-flag-bunting";
import type { Market } from "@/farm/ada-flag-data";
import { GamePanel } from "@/farm/ada-panel";
import { HallInterior } from "@/farm/ada-interior";
import { GameText, Mci } from "@/farm/ui";
import { prefetch, useData, useSession } from "@/state/session";
import { Empty } from "@/kit";
import { SwitchActivity } from "@/farm/hall-switch";
import { Tasks, Book } from "@/farm/hall-tasks";
import { Shop } from "@/farm/hall-shop";
import { RankPanel, HousePanel } from "@/farm/hall-rank";
import { Cert } from "@/farm/hall-cert";

type Tab = "task" | "shop" | "book" | "rank" | "show" | "cert" | "house";

/**
 * 美國總部亞達城的交誼廳（杜杜龍 2026-12-02）：所有功能放在同一個畫面、不用上下滑，沒有上方工具列；
 * 金色大理石牆＋玻璃展板的場景，下方是一排排功能按鈕（樣式同首頁「班主任回覆」：圖示方框＋描邊字）；
 * 按一個功能就從下面拉起面板顯示內容（面板裡才可以捲動）。
 */
/** 一組功能鈕的順序（B 款弧形排列，杜杜龍 2026-12-02；展覽館改名「後花園」，是整頁地圖，不開視窗）。 */
type HallKey = Exclude<Tab, "show"> | "garden";

/** 一門課程的交誼廳（網址是 `/` 或 `/<課程編號>`，見 app/[n].tsx 與 app/(tabs)/index.tsx）。 */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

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
  // 橫式（電腦、iPad 橫式、手機橫式；杜杜龍 2026-12-03）：寬高比 1.2 以上才啟用——舞台依寬度攤開、國旗改彩旗串、入口改底部一排；直式完全不變
  const wide = box.w >= 560 && box.w / box.h >= 1.2;
  const [curFlag, setCurFlag] = useState<Market | null>(null);
  const [labelW, setLabelW] = useState(0); // 右上角國名＋官網連結佔的寬度
  const sz = Math.max(24, Math.min(58, Math.min(box.w * 0.045, box.h * 0.085))); // 彩旗串每面旗的寬度
  const barTopY = insets.top + 2; // 彩旗串貼近視窗上緣（杜杜龍 2026-12-03）；左上資訊卡與信箱在旗串前面，把左邊的旗子蓋住
  const pitchB = Math.min(80, (box.w / 2 - 110) / 3); // 底部入口列：每顆鈕佔的寬度
  const kd = clamp(box.h / 560, 0.8, 1); // 底部入口列的縮放：矮的螢幕（手機橫式）壓矮，不蓋住牆上的四塊面板（杜杜龍 2026-12-04）
  const barH = Math.round(92 * kd);
  const barY = box.h - insets.bottom - 8 - barH;
  const cta = 66; // 中央「我要交作業」左右各留的寬度
  const press = (b: { key: HallKey }) => (b.key === "garden" && !guestPanel ? router.push("/garden" as never) : guestPanel ? setPanel("switch") : setPanel(b.key));
  return (
    <View style={{ flex: 1 }} onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        const h = Math.floor(e.nativeEvent.layout.height);
        if (w > 50 && h > 50) setBox({ w, h });
      }}>
      <HallInterior width={box.w} height={box.h} zoom={wide ? undefined : zoom} down={DOWN} wide={wide} reserve={barTopY + buntingBottom(sz)} />
      {guestPanel ? null : <AdaTopBar title={act0} total={act.data?.total} showTitle={false} />}
      {/* 橫式：國旗是一條彩旗串（點旗子或左右滑動換國家），國名＋安麗官網在右上角同一行 */}
      {wide && flagsOn ? (
        <>
          <FlagBunting width={box.w} top={barTopY} sz={sz} country={me?.country} onSelect={setCurFlag} rightClear={labelW + 24} leftClear={308} />
          <View pointerEvents="box-none" onLayout={(e) => setLabelW(Math.ceil(e.nativeEvent.layout.width) + 12)} style={{ position: "absolute", right: 12, top: insets.top + 6, height: 48, justifyContent: "center", alignItems: "flex-end", maxWidth: Math.max(180, box.w - 350) }}>
            <CountryLabel m={curFlag} maxWidth={Math.max(180, box.w - 350)} />
          </View>
        </>
      ) : null}
      {/* 直式：國旗在最底層，走過身邊的模糊旗子從下面滑過，功能按鈕永遠在旗子的最上層 */}
      {!wide && flagsOn ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: flagTop, height: flagH }}>
          <FlagDepth width={box.w} height={flagH} zoom={zoom} bottomGap={box.h - flagTop - flagH} country={me?.country} />
        </View>
      ) : null}
      {wide ? (
        <>
          {/* 橫式入口列：左 3 顆、中央「我要交作業」、右 3 顆（位置固定、都在拇指好按的底部） */}
          <View pointerEvents="none" style={{ position: "absolute", left: box.w / 2 - cta - pitchB * 3 - 14, width: (cta + pitchB * 3 + 14) * 2, top: barY, height: barH, borderRadius: barH / 2, backgroundColor: "rgba(42,31,77,.8)", borderWidth: 3, borderColor: "#ffc928" }} />
          {buttons.map((b, i) => {
            const x = i < 3 ? box.w / 2 - cta - pitchB * (2.5 - i) : box.w / 2 + cta + pitchB * (i - 3 + 0.5);
            return (
              <View key={b.key} style={{ position: "absolute", left: x - 32, top: barY + Math.round((barH - 72 * kd) / 2), width: 64, alignItems: "center", transform: [{ scale: kd }], transformOrigin: "50% 0%" } as object}>
                <DockButton art={b.art} icon={b.icon ? <HallIcon kind={b.icon} /> : undefined} label={b.label} badge={b.badge || undefined} onPress={() => press(b)} />
              </View>
            );
          })}
          <SwitchHub x={box.w / 2} y={barY + 46 - Math.round(20 * kd)} k={kd} onPress={() => setPanel("switch")} />
        </>
      ) : (
        <>
          {buttons.map((b, i) => {
            const a = Math.PI - (Math.PI / (buttons.length - 1)) * i;
            const x = hubC.x + R * Math.cos(a);
            const y = arcY - R * Math.sin(a);
            return (
              <View key={b.key} style={{ position: "absolute", left: x - 32, top: y - 30, width: 64, alignItems: "center" }}>
                <DockButton art={b.art} icon={b.icon ? <HallIcon kind={b.icon} /> : undefined} label={b.label} badge={b.badge || undefined} onPress={() => press(b)} />
              </View>
            );
          })}
          <SwitchHub x={hubC.x} y={hubC.y} onPress={() => setPanel("switch")} />
        </>
      )}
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
function SwitchHub({ x, y, onPress, k = 1 }: { x: number; y: number; onPress: () => void; k?: number }) {
  return (
    <View style={{ position: "absolute", left: x - 70, top: y - 46, width: 140, alignItems: "center", transform: [{ scale: k }], transformOrigin: "50% 0%" } as object} pointerEvents="box-none">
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

