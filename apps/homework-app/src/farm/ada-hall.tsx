import { router } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type ActivityView, type FarmView } from "@homework/contract";
import { rememberActivity, useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { AdaTopBar, chip, INK } from "@/farm/ada-topbar";
import { GamePanel } from "@/farm/ada-panel";
import { HallInterior } from "@/farm/ada-interior";
import { GameText } from "@/farm/ui";
import { prefetch, useData, useSession } from "@/state/session";
import { Empty } from "@/kit";
import { SwitchActivity } from "@/farm/hall-switch";
import { Tasks, Book } from "@/farm/hall-tasks";
import { Shop } from "@/farm/hall-shop";
import { RankPanel, HousePanel } from "@/farm/hall-rank";
import { Cert } from "@/farm/hall-cert";
import { DOWN, hallScale, portraitLayout, wideLayout } from "./hall-layout";
import { HallPortraitStage, HallWideStage, type HallButton } from "./ada-hall-stage";


type Tab = "task" | "shop" | "book" | "rank" | "show" | "cert" | "house";

/**
 * 美國總部亞達城的交誼廳（杜杜龍 2026-12-02）：所有功能放在同一個畫面、不用上下滑，沒有上方工具列；
 * 金色大理石牆＋玻璃展板的場景，下方是一排排功能按鈕（樣式同首頁「班主任回覆」：圖示方框＋描邊字）；
 * 按一個功能就從下面拉起面板顯示內容（面板裡才可以捲動）。
 */
/** 一組功能鈕的順序（B 款弧形排列，杜杜龍 2026-12-02；展覽館改名「後花園」，是整頁地圖，不開視窗）。 */
type HallKey = Exclude<Tab, "show"> | "garden" | "flowers"; // flowers＝花園（2026-12-10，可移除）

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
  const buttons: HallButton<HallKey>[] = [
    { key: "task", label: "任務", art: "gift", badge: farm.data?.tasks.filter((t) => t.done && !t.claimed).length },
    { key: "shop", label: "商店", icon: "shop" },
    { key: "garden", label: "後花園", icon: "garden" },
    { key: "flowers", label: "花園", icon: "flowers" }, // 花園（杜杜龍 2026-12-10；可整包移除，見 docs/rules/homework-app.md「花園：移除方法」）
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
  // 版面全部由 hall-layout.ts 計算（統一縮放、直式／橫式、平板；可自動測試）
  const { wide, u, dw, dh } = hallScale(box.w, box.h);
  const P = wide ? null : portraitLayout(dw, dh, u, insets.bottom);
  const W = wide ? wideLayout(box.w, box.h, u, insets.top, insets.bottom, buttons.length) : null;
  // 先畫出場景與按鈕，下一格再畫國旗：進交誼廳第一次不會因為一次畫太多東西而整頁空白
  const [flagsOn, setFlagsOn] = useState(false);
  const zoom = useRef(new Animated.Value(1)).current; // 國旗前進後退時，四大基石展板跟著微微放大縮小
  useEffect(() => {
    const t = setTimeout(() => setFlagsOn(true), 0);
    return () => clearTimeout(t);
  }, []);
  const act0 = act.data?.activity.title ?? "";
  // 左上角：已登入＝個人資訊卡＋班主任回覆；還沒登入＝「點這裡登入」（杜杜龍 2026-12-04：左上角空空的像資訊卡不見了）
  const hud = guestPanel ? (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 8, top: insets.top + 6 }}>
      <Squish onPress={() => setPanel("switch")} accessibilityRole="button" accessibilityLabel="登入">
        <View style={[chip, { height: 48, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 8 }]}>
          <Text style={{ fontSize: 20 }}>👤</Text>
          <Text style={{ fontSize: 14, fontWeight: "900", color: INK }}>點這裡登入</Text>
        </View>
      </Squish>
    </View>
  ) : (
    <AdaTopBar title={act0} total={act.data?.total} showTitle={false} />
  );
  const press = (b: { key: string }) =>
    b.key === "garden" && !guestPanel ? router.push("/garden" as never)
    : b.key === "flowers" && !guestPanel ? router.push("/flower-garden" as never) // 花園（可移除）
    : guestPanel ? setPanel("switch") : setPanel(b.key as HallKey);
  const common = { dw, dh, u, hud, buttons, onPress: press, onHub: () => setPanel("switch"), flagsOn, country: me?.country };
  return (
    <View style={{ flex: 1 }} onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        const h = Math.floor(e.nativeEvent.layout.height);
        if (w > 50 && h > 50) setBox({ w, h });
      }}>
      <HallInterior width={box.w} height={box.h} scale={wide ? undefined : u} zoom={wide ? undefined : zoom} down={DOWN} extra={P?.EX ?? 0} minTop={P?.minTop} wide={wide} reserve={(W?.reserveR ?? 0) * u} reserveLeft={(W?.reserveL ?? 0) * u} left={W ? W.leftW * u : 0} />
      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width: dw, height: dh, transform: [{ scale: u }], transformOrigin: "0 0" } as object}>
        {W ? <HallWideStage L={W} {...common} /> : <HallPortraitStage L={P!} zoom={zoom} {...common} />}
      </View>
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
