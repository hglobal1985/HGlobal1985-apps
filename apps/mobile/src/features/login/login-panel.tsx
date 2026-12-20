import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { type AuthProvider, PROVIDER_LABEL, authProviders, lastProvider } from "@/api/central";
import { space } from "@/theme/tokens";
import { AppText, BrandTitle, Button, Card } from "@/ui";
import { PasskeySignInButton } from "./passkey";

const ICON: Record<AuthProvider, "logo-google" | "chatbubble-ellipses-outline" | "logo-apple"> = { google: "logo-google", line: "chatbubble-ellipses-outline", apple: "logo-apple" };

/** 這台裝置預設的順序（杜杜龍 2026-12-20 規劃）：在 LINE 裡 LINE 第一；iPhone／iPad／Mac Apple 第一；安卓與電腦 LINE 第一。 */
function deviceOrder(): AuthProvider[] {
  const ua = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/\bLine\//i.test(ua)) return ["line", "apple", "google"];
  const apple = Platform.OS === "ios" || /iPhone|iPad|Macintosh/i.test(ua);
  return apple ? ["apple", "line", "google"] : ["line", "google", "apple"];
}

/**
 * 登入面板（杜杜龍 2026-12-21「登入 UI 排版亂七八糟，請重新優化」）：未登入時設定頁最上面的唯一一塊。
 * - 最上面是寰宇 logo＋「寰宇行動大學」彩色漸變標題（和首頁同一個共用元件 BrandTitle）；登入成功後整塊不顯示，標題也跟著消失。
 * - 所有登入方式排成同一疊、每顆同寬：上次用的排第一（沒有就照裝置的預設順序），第一顆是深綠實心，其餘是外框；
 *   最後一顆是 Face ID／指紋（瀏覽器支援才有）。只顯示會員中心有開通的登入方式（GET /v1/auth/providers）。
 * - 第一次用任何一種方式登入＝自動註冊，不另外做註冊頁。
 */
export function LoginPanel({ busy, onLogin, onPasskeyDone }: { busy?: boolean; onLogin: (p: AuthProvider) => void; onPasskeyDone?: () => void }) {
  const [list, setList] = useState<AuthProvider[]>(["google"]);
  useEffect(() => {
    let alive = true;
    void authProviders().then((x) => alive && x.length && setList(x));
    return () => {
      alive = false;
    };
  }, []);
  const last = lastProvider();
  const base = deviceOrder();
  const order = [...list].sort((a, b) => Number(b === last) - Number(a === last) || base.indexOf(a) - base.indexOf(b));
  return (
    <View style={styles.wrap}>
      <BrandTitle />
      <Card style={styles.card}>
        <AppText variant="headline" style={styles.center}>登入／註冊</AppText>
        <AppText variant="callout" tone="muted" style={styles.center}>登入後即可報名課程、記錄學習進度。</AppText>
        <View style={styles.stack}>
          {order.map((p, i) => (
            <Button key={p} fullWidth variant={i === 0 ? "primary" : "secondary"} icon={ICON[p]} label={`用 ${PROVIDER_LABEL[p]} 登入${p === last ? "（上次使用）" : ""}`} loading={busy && i === 0} disabled={busy} onPress={() => onLogin(p)} />
          ))}
          <PasskeySignInButton soft onDone={onPasskeyDone} />
        </View>
        <AppText variant="caption" tone="muted" style={styles.center}>第一次使用？選一種方式登入，就會自動完成註冊。</AppText>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", maxWidth: 460, alignSelf: "center", alignItems: "center", gap: space.md },
  card: { alignSelf: "stretch", gap: space.sm },
  stack: { gap: space.sm, marginVertical: space.sm },
  center: { textAlign: "center" },
});
