import type { ReactNode } from "react";
import { View } from "react-native";
import { Bob, Drift, Pop } from "./anim";
import { Floaters, Hop, Twinkle } from "./fx";
import { Sprite, Tiled } from "./sprite";
import { useFarmTheme, useSkin } from "./themes";
import { Bouquet } from "./vec";
import { loginFlowerXml } from "./login-flower";
import { ScopedSvgXml } from "./svg-ids";

/** 標題畫面：藍天、太陽、飄動的雲、遠方的農舍與樹、柵欄、小雞；children 放在中間的面板位置。 */
export function TitleScene({ children }: { children: ReactNode }) {
  const sk = useSkin();
  const theme = useFarmTheme();
  if (sk.paper) {
    return (
      <View style={{ flex: 1, backgroundColor: sk.table, overflow: "hidden" }}>
        {sk.hand ? <Floaters /> : null}
        <View style={{ alignItems: "center", paddingTop: 36 }}>{theme === "ada" ? (
            <View>
              <Hop height={22} pause={700}><ScopedSvgXml xml={loginFlowerXml} width={200} height={200} /></Hop>
              <Twinkle size={22} style={{ right: -14, top: 6 }} />
              <Twinkle size={16} color="#ff6f91" style={{ left: -12, top: 30 }} delay={500} />
              <Twinkle size={18} color="#3d8bf2" style={{ right: 4, bottom: 40 }} delay={1000} />
            </View>
          ) : (
            <Bob px={4}><Bouquet size={190} /></Bob>
          )}</View>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
          <Pop style={{ width: "100%", maxWidth: 380 }}>{children}</Pop>
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: "#8fd0f0", overflow: "hidden" }}>
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: "38%", backgroundColor: "#a6dcf5" }} />
      <Sprite name="sun" px={4} style={{ position: "absolute", top: 36, right: 24 }} />
      <Drift style={{ position: "absolute", top: 60, left: 8 }} dist={60} ms={9000}><Sprite name="cloud" px={3} /></Drift>
      <Drift style={{ position: "absolute", top: 130, right: 90 }} dist={40} ms={12000} delay={1200}><Sprite name="cloud" px={2} /></Drift>
      <Tiled name="grass" px={4} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "46%" }} />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: "46%", height: 4, backgroundColor: "#4a9a2c" }} />
      <Sprite name="house" px={4} style={{ position: "absolute", left: 6, bottom: "46%", marginBottom: -34 }} />
      <Sprite name="tree" px={4} style={{ position: "absolute", right: 4, bottom: "46%", marginBottom: -30 }} />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, bottom: 14, flexDirection: "row" }}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Sprite key={i} name="fence" px={4} />)}
      </View>
      <Bob px={4} style={{ position: "absolute", left: 40, bottom: 76 }}><Sprite name="chick" px={4} /></Bob>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}>
        <Pop style={{ width: "100%", maxWidth: 380 }}>{children}</Pop>
      </View>
    </View>
  );
}
