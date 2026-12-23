import { Redirect, router, useLocalSearchParams } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";
import { rememberInvite } from "@/lib/invite-link";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Screen } from "@/ui";

/**
 * /join/邀請碼：會員的專屬註冊連結（杜杜龍 2026-12-15，固定不變、可以印在海報）。
 * 打開時記下「這台裝置是誰邀請的」（和網址帶 ?r= 同一套，lib/invite-link.ts），顯示「○○ 邀請你加入寰宇行動大學」與註冊按鈕。
 * 已經登入的會員直接回首頁（伺服器也不會記已登入的人）。
 */
export default function JoinRoute() {
  const { code: raw } = useLocalSearchParams<{ code: string }>();
  const code = String(raw ?? "").trim().toUpperCase();
  const { member, ready } = useSession();
  const { c } = useTheme();
  const info = useApi<{ name: string | null; avatar?: string | null }>(code ? `/invite/info?code=${encodeURIComponent(code)}` : null);
  useEffect(() => {
    if (ready && !member && code) rememberInvite(code);
  }, [ready, member, code]);
  if (ready && member) return <Redirect href="/" />;
  const name = info.data?.name;
  return (
    <Screen header={false}>
      <Card>
        <View style={styles.box}>
          {info.data?.avatar ? <Image source={{ uri: info.data.avatar }} style={styles.av} accessibilityIgnoresInvertColors /> : <Image source={{ uri: "/icon-192.png" }} style={styles.av} accessibilityIgnoresInvertColors />}
          <AppText variant="headline" style={{ textAlign: "center" }}>{name ? `${name} 邀請你加入寰宇行動大學` : "歡迎加入寰宇行動大學"}</AppText>
          <AppText tone="muted" style={{ textAlign: "center" }}>免費註冊後就能報名課程、收看重播。基本資料會自動幫你填好一部分，你可以再修改。</AppText>
          <Button label="免費註冊／登入" icon="log-in-outline" onPress={() => openTab({ pathname: "/me", params: { next: "/" } })} fullWidth />
          <Button variant="ghost" label="先逛逛" onPress={() => router.replace("/")} fullWidth />
          <View style={{ height: 1, alignSelf: "stretch", backgroundColor: c.border }} />
          <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>邀請碼 {code}</AppText>
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: space.md, paddingVertical: space.md },
  av: { width: 88, height: 88, borderRadius: 44 },
});
