import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { type AuthProvider, PROVIDER_LABEL, authProviders, lastProvider } from "@/api/central";
import { space } from "@/theme/tokens";
import { AppText, BrandTitle, Button, Card } from "@/ui";
import { LineLogo } from "@/ui/line-logo";
import { PasskeySignInButton } from "./passkey";

const ICON: Record<AuthProvider, "logo-google" | "chatbubble-ellipses-outline" | "logo-apple"> = { google: "logo-google", line: "chatbubble-ellipses-outline", apple: "logo-apple" };

/**
 * 這台裝置的順序（杜杜龍 2026-12-21 定案）：蘋果用戶（iPhone／iPad／Mac）Apple 第一、LINE 第二；其他人 LINE 第一、Apple 第二；
 * Google 一律最後一顆。順序固定，不因上次使用而移動。
 */
function deviceOrder(): { order: AuthProvider[]; pick: AuthProvider } {
  const ua = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.userAgent : "";
  const apple = !/\bLine\//i.test(ua) && (Platform.OS === "ios" || /iPhone|iPad|Macintosh/i.test(ua));
  return apple ? { order: ["apple", "line", "google"], pick: "apple" } : { order: ["line", "apple", "google"], pick: "line" };
}

/**
 * 登入面板（杜杜龍 2026-12-21「登入 UI 排版亂七八糟，請重新優化」）：未登入時設定頁最上面的唯一一塊。
 * - 最上面是寰宇 logo＋「寰宇行動大學」彩色漸變標題（和首頁同一個共用元件 BrandTitle）；登入成功後整塊不顯示，標題也跟著消失。
 * - 所有登入方式排成同一疊、每顆同寬，順序見 deviceOrder（Google 最後）；「推薦」那顆與「上次使用」那顆都是深綠實心，其餘外框（杜杜龍 2026-12-21）；
 *   最後一顆是 Face ID／指紋（瀏覽器支援才有）。只顯示會員中心有開通的登入方式（GET /v1/auth/providers）。
 * - 第一次用任何一種方式登入＝自動註冊，不另外做註冊頁。
 */
export function LoginPanel({ busy, onLogin, onPasskeyDone }: { busy?: boolean; onLogin: (p: AuthProvider) => void; onPasskeyDone?: () => void }) {
  const [list, setList] = useState<AuthProvider[]>(["google"]);
  // 讀取動畫（瓢蟲）只出現在真正按下的那一顆（杜杜龍 2026-12-21：按 Apple，瓢蟲卻跑到 LINE）。
  const [pressed, setPressed] = useState<AuthProvider | null>(null);
  useEffect(() => {
    let alive = true;
    void authProviders().then((x) => alive && x.length && setList(x));
    return () => {
      alive = false;
    };
  }, []);
  const last = lastProvider();
  const { order: base, pick } = deviceOrder();
  const order = [...list].sort((a, b) => base.indexOf(a) - base.indexOf(b));
  const rec = order.includes(pick) ? pick : order[0];
  return (
    <View style={styles.wrap}>
      <BrandTitle />
      <Card style={styles.card}>
        <AppText variant="headline" style={styles.center}>登入／註冊</AppText>
        <AppText variant="callout" tone="muted" style={styles.center}>登入後即可報名課程、記錄學習進度。</AppText>
        <View style={styles.stack}>
          {order.map((p) => (
            <Button key={p} fullWidth variant={p === rec || p === last ? "primary" : "secondary"} icon={ICON[p]} iconNode={p === "line" ? <LineLogo size={22} /> : undefined} label={`用 ${PROVIDER_LABEL[p]} 登入`} sub={p === last ? "（上次使用）" : p === rec ? "（推薦）" : undefined} loading={busy && pressed === p} disabled={busy} onPress={() => {
                setPressed(p);
                onLogin(p);
              }} />
          ))}
          <PasskeySignInButton soft onDone={onPasskeyDone} />
        </View>
        <AppText variant="caption" tone="muted" style={styles.center}>第一次使用？選一種方式登入，就會自動完成註冊。</AppText>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", maxWidth: 560, alignSelf: "center", alignItems: "center", gap: space.md },
  card: { alignSelf: "stretch", gap: space.sm },
  stack: { gap: space.sm, marginVertical: space.sm },
  center: { textAlign: "center" },
});
