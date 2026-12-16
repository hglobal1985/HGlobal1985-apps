import { Image, Platform, View } from "react-native";
import { api, type LineMenuStatus } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, LoadingView, NoticeBox, Screen, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const SITE = "https://learn.hglobal1985.com";
const img = (path: string) => (Platform.OS === "web" ? path : `${SITE}${path}`);

/**
 * 設定 › Line儲存櫃 › LINE 選單（超級管理員，杜杜龍 2026-12-16 從「LINE 收回設定」獨立出來）：
 * LINE 聊天室下方的圖文選單有兩張：還沒綁定（綁定／我的儲存櫃／小編專區）、已綁定（容量統計／我的儲存櫃／小編專區）。
 * 系統自動設定、不用登入 LINE 後台、不花錢；這頁看狀態、按「重新設定選單」。只能看，沒有要儲存的欄位。
 */
export default function LineMenuScreen() {
  const { member } = useSession();
  const menu = useApi<LineMenuStatus>("/admin/line-menu");
  if (!canUseSuperPage(member, "admin/line-menu")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const m = menu.data;
  if (!m) return <Screen header={false}><LoadingView /></Screen>;
  const redo = async () => {
    try {
      await api("POST", "/admin/line-menu");
      menu.reload();
      flashText("10 分鐘內會重新設定選單");
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const one = (title: string, who: string, uri: string, buttons: string[]) => (
    <View style={{ gap: space.xs }}>
      <AppText variant="headline">{title}</AppText>
      <AppText tone="muted">{who}：{buttons.join("、")}</AppText>
      <Image source={{ uri: img(uri) }} style={{ width: "100%", aspectRatio: 2500 / 843, borderRadius: 8 }} resizeMode="contain" accessibilityLabel={`${title}底圖`} />
    </View>
  );
  return (
    <Screen header={false}>
      <Section title="LINE 聊天室下方選單">
        <Card style={{ gap: space.md }}>
          {one("還沒綁定", "第一格是「綁定」", m.imageUrl, m.buttons)}
          {one("已綁定", "綁定成功後第一格自動換成「容量統計」", m.boundImageUrl, m.boundButtons)}
          <NoticeBox tone={m.error ? "danger" : m.ok ? "success" : "info"} text={m.error ? `上次設定失敗：${m.error}（6 小時後自動再試，或按下面的按鈕）` : m.ok ? `已設定好（${m.at ? new Date(m.at).toLocaleString("zh-TW") : ""}）` : "等待設定中：10 分鐘內會自動設定好"} />
          <Button variant="secondary" label="重新設定選單" icon="refresh-outline" onPress={() => void redo()} fullWidth />
        </Card>
      </Section>
    </Screen>
  );
}
