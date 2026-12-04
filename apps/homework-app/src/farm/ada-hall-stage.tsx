/**
 * 交誼廳的前景（2026-12-04 架構健康檢查：從 ada-hall.tsx 拆出）：直式與橫式各一個元件，位置全部來自 hall-layout.ts。
 * 兩個元件都畫在 ada-hall 的 scale(u) 容器裡，用設計座標排。改直式不會動到橫式，反之亦然。
 */
import { useState, type ReactNode } from "react";
import { Animated, View } from "react-native";
import type { ArtName } from "@/farm/art";
import { DockButton, OutlinedLabel } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { HallIcon, type HallIconKind } from "@/farm/hall-icons";
import { FlagDepth } from "@/farm/ada-flags";
import { CountryLabel, FlagBunting } from "@/farm/ada-flag-bunting";
import type { Market } from "@/farm/ada-flag-data";
import { Mci } from "@/farm/ui";
import { BUTTON_W, portraitButton, wideButton, type portraitLayout, type wideLayout } from "./hall-layout";

export type HallButton<K extends string = string> = { key: K; label: string; art?: ArtName; icon?: HallIconKind; badge?: number };
type Common = { dw: number; dh: number; u: number; hud: ReactNode; buttons: HallButton[]; onPress: (b: HallButton) => void; onHub: () => void; flagsOn: boolean; country?: string | null };

const Btn = ({ b, onPress }: { b: HallButton; onPress: (b: HallButton) => void }) => (
  <DockButton art={b.art} icon={b.icon ? <HallIcon kind={b.icon} /> : undefined} label={b.label} badge={b.badge || undefined} onPress={() => onPress(b)} />
);

/** 直式：國旗景深走廊在最底層（走過身邊的模糊旗子從下面滑過），六顆功能鈕排成彩虹弧、中央大圓鈕，按鈕永遠在旗子的最上層。 */
export function HallPortraitStage({ L, dw, dh, u, hud, buttons, onPress, onHub, flagsOn, country, zoom }: Common & { L: ReturnType<typeof portraitLayout>; zoom: Animated.Value }) {
  return (
    <>
      {hud}
      {flagsOn ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: (dw - L.flagW) / 2, width: L.flagW, top: L.flagTop, height: L.flagH }}>
          <FlagDepth labelW={L.labelW} width={L.flagW} height={L.flagH} ui={u} zoom={zoom} bottomGap={dh - L.flagTop - L.flagH} country={country} />
        </View>
      ) : null}
      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, width: dw, height: dh, transform: [{ scale: L.BK }], transformOrigin: `${L.hubC.x}px ${L.hubC.y}px` } as object}>
        {buttons.map((b, i) => {
          const { x, y } = portraitButton(L, i, buttons.length);
          return (
            <View key={b.key} style={{ position: "absolute", left: x - BUTTON_W / 2, top: y - 30, width: BUTTON_W, alignItems: "center" }}>
              <Btn b={b} onPress={onPress} />
            </View>
          );
        })}
        <SwitchHub x={L.hubC.x} y={L.hubC.y} onPress={onHub} />
      </View>
    </>
  );
}

/** 橫式：國旗是一條彩旗串（點旗子或左右滑動換國家），國名＋安麗官網在最左邊展板上方；左側大圓鈕＋六顆功能鈕沿右側半橢圓弧環繞。 */
export function HallWideStage({ L, dw, u, hud, buttons, onPress, onHub, flagsOn, country }: Common & { L: ReturnType<typeof wideLayout> }) {
  const [curFlag, setCurFlag] = useState<Market | null>(null);
  return (
    <>
      {flagsOn ? (
        <>
          <FlagBunting width={dw} top={L.barTopY} sz={L.sz} ui={u} country={country} onSelect={setCurFlag} leftClear={238} centerX={L.labelCx} />
          <View pointerEvents="box-none" style={{ position: "absolute", left: L.labelCx - L.labelW / 2, top: L.labelTop, width: L.labelW, height: L.labelH, justifyContent: "center", alignItems: "center" }}>
            <CountryLabel m={curFlag} maxWidth={L.labelW} />
          </View>
        </>
      ) : null}
      {hud}
      {buttons.map((b, i) => {
        const { x, y } = wideButton(L, i, buttons.length);
        return (
          <View key={b.key} style={{ position: "absolute", left: x - BUTTON_W / 2, top: y - 36 * L.kc, width: BUTTON_W, alignItems: "center", transform: [{ scale: L.kc }], transformOrigin: "50% 0%" } as object}>
            <Btn b={b} onPress={onPress} />
          </View>
        );
      })}
      <SwitchHub x={L.hubX} y={L.hubY - L.hubR + 46 * L.kc} k={L.kc} onPress={onHub} />
    </>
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
