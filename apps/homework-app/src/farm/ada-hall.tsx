import { router } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type ActivityView, type FarmView } from "@homework/contract";
import type { ArtName } from "@/farm/art";
import { DockButton, OutlinedLabel, rememberActivity, useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { AdaTopBar, chip, INK } from "@/farm/ada-topbar";
import { HallIcon, type HallIconKind } from "@/farm/hall-icons";
import { FlagDepth } from "@/farm/ada-flags";
import { buntingBottom, CountryLabel, FlagBunting, selectedWidth } from "@/farm/ada-flag-bunting";
import type { Market } from "@/farm/ada-flag-data";
import { GamePanel } from "@/farm/ada-panel";
import { HallInterior, wideGeom } from "@/farm/ada-interior";
import { GameText, Mci } from "@/farm/ui";
import { prefetch, useData, useSession } from "@/state/session";
import { Empty } from "@/kit";
import { SwitchActivity } from "@/farm/hall-switch";
import { Tasks, Book } from "@/farm/hall-tasks";
import { Shop } from "@/farm/hall-shop";
import { RankPanel, HousePanel } from "@/farm/hall-rank";
import { Cert } from "@/farm/hall-cert";
import { clamp } from "./util";

/** 平板直式：前三塊展板頂端（由左到右），形成高低階梯並避開左上資訊卡（杜杜龍 2026-12-04）。 */
const STEP_TOPS = [112, 96, 80];

type Tab = "task" | "shop" | "book" | "rank" | "show" | "cert" | "house";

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
  // 橫式（電腦、iPad 橫式、手機橫式；杜杜龍 2026-12-03）：寬高比 1.2 以上才啟用——舞台依寬度攤開、國旗改彩旗串、功能鈕改左側弧形
  const wide = box.w >= 560 && box.w / box.h >= 1.2;
  // 「統一縮放」（杜杜龍 2026-12-04，橫式與直式都一樣）：所有元件（資訊卡、信箱、旗子、國名、按鈕）都照基準畫面的**設計座標**排
  // （橫式 844×390、直式 390×620 起，平板比較寬就多出橫向空間），視窗放大只算一個倍率 u，整個內容包在一個 scale(u) 的容器裡一起放大；dw×dh＝視窗尺寸 ÷ u 是設計座標的畫面大小。
  // 新增元件一律放進這個容器、用設計座標排，不要在個別元件另寫放大程式。背景場景（牆、展板、光束）仍用像素，傳進去的位置要乘 u。
  const u = wide ? clamp(Math.min(box.w / 844, box.h / 390), 0.8, 2.2) : clamp(Math.min(box.w / 390, box.h / 620), 0.9, 2.2);
  const dw = box.w / u;
  const dh = box.h / u;
  // 國旗景深走廊：從「四大基石展板」底座下面開始（展板保持清晰、不被旗擋住），到下方功能按鈕上緣為止
  // 直式平板（設計寬度比手機寬很多；杜杜龍 2026-12-04）：按鈕弧縮小、更靠近中央大圓鈕，國旗走廊收窄在中間，展板底座往下移讓展板更高
  const tab = !wide && dw > 420;
  const EX = tab ? 44 : 0;
  const HB = tab ? 70 : 92; // 大圓鈕中心離視窗底部的距離（平板再往下移）
  const BK = tab ? 0.82 : 1; // 平板：整組功能鈕（含大圓鈕）縮小，更靠近中央 // 展板底座往下移的設計像素（展板頂端不動、變高）
  const R = tab ? 130 : Math.min(dw / 2 - 40, 150); // 彩虹弧半徑（圓弧，按鈕之間不會互相蓋住）
  const flagW = tab ? 380 : dw; // 國旗走廊寬度（平板收窄、置中）
  const DOWN = 10; // 四大基石展板位置（杜杜龍 2026-12-02：先上提過，之後又要求往下移一些）
  const flagTop = Math.round(dh * 0.27 + 18 + DOWN / u) + EX; // 展板底座（深色橫條）的下緣；最遠的旗子貼在這裡（設計座標）
  // 弧形按鈕最上緣以上才是國旗走廊（國名標籤在走廊裡，不能被按鈕蓋住；杜杜龍 2026-12-02 回報 Mac 瀏覽器國名被遮）
  const flagH = tab ? Math.max(150, Math.round(dh - insets.bottom / u - HB - BK * (R + 2) - 22 - flagTop)) : Math.max(150, Math.round(dh - insets.bottom / u - (106 + R) - flagTop)); // 到弧形按鈕最上緣為止
  // 先畫出場景與按鈕，下一格再畫國旗：進交誼廳第一次不會因為一次畫太多東西而整頁空白
  const [flagsOn, setFlagsOn] = useState(false);
  const zoom = useRef(new Animated.Value(1)).current; // 國旗前進後退時，四大基石展板跟著微微放大縮小
  useEffect(() => {
    const t = setTimeout(() => setFlagsOn(true), 0);
    return () => clearTimeout(t);
  }, []);
  // B 款：六顆功能鈕排成彩虹弧，中央一顆大金色圓鈕＝我要交作業（選課程）
  const hubC = { x: dw / 2, y: dh - insets.bottom / u - HB };
  const arcY = hubC.y + 28; // 弧的圓心比大圓鈕低一點：兩側最下面的按鈕與「切換課程」的字、作業名牌同高（切齊）
  const act0 = act.data?.activity.title ?? "";
  const [curFlag, setCurFlag] = useState<Market | null>(null);
  const sz = 34; // 彩旗串每面旗的寬度（設計座標）
  const barTopY = 2 + insets.top / u; // 彩旗串貼近視窗上緣；左上資訊卡與信箱在旗串前面，把左邊的旗子蓋住
  // 橫式左側：「我要交作業」大圓鈕靠左、上下置中，六顆功能鈕沿右側半橢圓弧環繞（直式彩虹弧轉 90 度）
  const areaTop = barTopY + 64; // 左上資訊卡與信箱的下緣
  const areaBot = dh - 8 - insets.bottom / u;
  const kc = clamp((areaBot - areaTop) / 4.24 / 72, 0.62, 0.85); // 按鈕縮放：只用來讓 6 顆放得下（矮的視窗縮小）
  const hubR = 44 * kc;
  const hubX = Math.max(52, 8 + hubR + 6);
  const hubY = (areaTop + areaBot) / 2;
  const arcRy = Math.min(1.7 * 72 * kc, (areaBot - areaTop - 72 * kc) / 2);
  const arcRx = Math.min(140, arcRy * 1.3);
  const leftW = Math.round(hubX + arcRx + 32 * kc + 12); // 左側功能區的寬度：四大基石放在它的右邊
  // 國名＋安麗官網放在最左邊 FREEDOM 展板的正上方，被選中的國旗在國名正上方
  const labelH = 64; // 國名在上、安麗官網在下（兩行）
  const labelTop = barTopY + buntingBottom(sz) + 2;
  const labelW = clamp(dw * 0.4, 220, 440);
  const reserveR = barTopY + Math.round(sz * 1.5) + 8;
  const reserveL = labelTop + labelH;
  const wg = wide ? wideGeom(box.w, box.h, leftW * u, reserveR * u, reserveL * u) : null;
  const p0 = wg?.panels[0];
  const labelCx = clamp(p0 ? ((p0.x + p0.w / 2) * wg!.s) / u : dw / 2, Math.max(238 + selectedWidth(sz) / 2 + 6, leftW + 60), dw - labelW / 2 - 8);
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
  const press = (b: { key: HallKey }) => (b.key === "garden" && !guestPanel ? router.push("/garden" as never) : guestPanel ? setPanel("switch") : setPanel(b.key));
  return (
    <View style={{ flex: 1 }} onLayout={(e) => {
        const w = Math.floor(e.nativeEvent.layout.width);
        const h = Math.floor(e.nativeEvent.layout.height);
        if (w > 50 && h > 50) setBox({ w, h });
      }}>
      <HallInterior width={box.w} height={box.h} scale={wide ? undefined : u} zoom={wide ? undefined : zoom} down={DOWN} extra={EX} minTop={tab ? STEP_TOPS : undefined} wide={wide} reserve={reserveR * u} reserveLeft={reserveL * u} left={wide ? leftW * u : 0} />
      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width: dw, height: dh, transform: [{ scale: u }], transformOrigin: "0 0" } as object}>
      {wide ? (
        <>
          {/* 國旗是一條彩旗串（點旗子或左右滑動換國家），國名＋安麗官網在最左邊展板上方、選中的旗子在它正上方 */}
          {flagsOn ? (
            <>
              <FlagBunting width={dw} top={barTopY} sz={sz} ui={u} country={me?.country} onSelect={setCurFlag} leftClear={238} centerX={labelCx} />
              <View pointerEvents="box-none" style={{ position: "absolute", left: labelCx - labelW / 2, top: labelTop, width: labelW, height: labelH, justifyContent: "center", alignItems: "center" }}>
                <CountryLabel m={curFlag} maxWidth={labelW} />
              </View>
            </>
          ) : null}
          {hud}
          {/* 左側：中央大圓鈕＋六顆功能鈕沿右側半橢圓弧（上到下依序）環繞 */}
          {buttons.map((b, i) => {
            const a = -Math.PI / 2 + (Math.PI / (buttons.length - 1)) * i;
            const x = hubX + arcRx * Math.cos(a);
            const y = hubY + arcRy * Math.sin(a);
            return (
              <View key={b.key} style={{ position: "absolute", left: x - 32, top: y - 36 * kc, width: 64, alignItems: "center", transform: [{ scale: kc }], transformOrigin: "50% 0%" } as object}>
                <DockButton art={b.art} icon={b.icon ? <HallIcon kind={b.icon} /> : undefined} label={b.label} badge={b.badge || undefined} onPress={() => press(b)} />
              </View>
            );
          })}
          <SwitchHub x={hubX} y={hubY - hubR + 46 * kc} k={kc} onPress={() => setPanel("switch")} />
        </>
      ) : (
        <>
          {hud}
          {/* 直式：國旗在最底層，走過身邊的模糊旗子從下面滑過，功能按鈕永遠在旗子的最上層 */}
          {flagsOn ? (
            <View pointerEvents="box-none" style={{ position: "absolute", left: (dw - flagW) / 2, width: flagW, top: flagTop, height: flagH }}>
              <FlagDepth labelW={tab ? 430 : undefined} width={flagW} height={flagH} ui={u} zoom={zoom} bottomGap={dh - flagTop - flagH} country={me?.country} />
            </View>
          ) : null}
          <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width: dw, height: dh, transform: [{ scale: BK }], transformOrigin: `${hubC.x}px ${hubC.y}px` } as object}>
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
          </View>
        </>
      )}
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

