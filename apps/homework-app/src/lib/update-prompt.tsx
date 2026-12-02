/**
 * 新版本自動提示（杜杜龍 2026-12-02）：網站程式有更新時，網頁版自動在畫面正中央跳出超明顯的視窗，點一下就重新載入、升級到最新版。
 * 做法：開啟時記下目前的版本編號（GET /api/version 的 sha＝部署時的 git 提交編號），之後每 60 秒與回到前景時再問一次，編號不一樣就跳出視窗。
 * 視窗不能關掉（只有「立即更新」一顆鈕）；查詢失敗（離線、暫時連不上）就當作沒有更新，不打擾使用者。手機 App 版不用（它走商店更新）。
 */
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { api } from "@/api/client";

const CHECK_MS = 60_000;

async function currentSha(): Promise<string | null> {
  try {
    const v = await api<{ sha?: string | null }>("GET", "/version");
    return v.sha ?? null;
  } catch {
    return null;
  }
}

export function UpdatePrompt() {
  const [stale, setStale] = useState(false);
  const base = useRef<string | null>(null);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    let alive = true;
    const check = async () => {
      if (document.hidden) return;
      const sha = await currentSha();
      if (!alive || !sha) return;
      if (base.current === null) base.current = sha;
      else if (sha !== base.current) setStale(true);
    };
    void check();
    const t = setInterval(() => void check(), CHECK_MS);
    const onVis = () => void check();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  useEffect(() => {
    if (!stale) return;
    const a = Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }), Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [stale, pulse]);
  if (!stale) return null;
  return (
    <View accessibilityViewIsModal style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 100000, backgroundColor: "rgba(40,30,60,.78)", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <View style={{ width: "100%", maxWidth: 380, backgroundColor: "#fff2b8", borderWidth: 5, borderColor: "#4a3a5a", borderRadius: 28, padding: 24, alignItems: "center", gap: 14 }}>
        <Text style={{ fontSize: 64 }}>🎉</Text>
        <Text style={{ fontSize: 28, fontWeight: "900", color: "#4a3a5a", textAlign: "center" }}>有新版本囉！</Text>
        <Text style={{ fontSize: 17, fontWeight: "700", color: "#4a3a5a", textAlign: "center", lineHeight: 25 }}>新增了功能，請點一下按鈕立即更新，幾秒鐘就完成。</Text>
        <Animated.View style={{ alignSelf: "stretch", transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }}>
          <Pressable accessibilityRole="button" accessibilityLabel="立即更新" onPress={() => window.location.reload()} style={{ minHeight: 68, backgroundColor: "#ff6f91", borderWidth: 4, borderColor: "#b8345a", borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 26, fontWeight: "900", color: "#fff", letterSpacing: 2 }}>立即更新</Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}
