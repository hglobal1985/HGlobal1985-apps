import { Platform, View } from "react-native";
import { LOCKER_NAME, type LockerMine } from "@/api/client";
import { QrCode } from "@/features/invite-button";
import { useTheme } from "@/theme/theme";
import { useLayout } from "@/theme/layout";
import { space } from "@/theme/tokens";
import { AppText, Button, Card } from "@/ui";
import { openExternal } from "./locker-util";

/**
 * 「打開官方 LINE」橫幅（杜杜龍 2026-12-22，共用元件）：我 › Line雲端頻道、聊天 › AI助理(LINE) 最上面都用這一個，不可另做。
 * ①已綁定但還不是官方帳號好友＝紅框提醒＋紅色「加官方帳號好友」（電腦、平板多 QR Code）；
 * ②已綁定的人一律一列「LINE 名稱＋已綁定 LINE＋打開官方帳號 ›」（是好友＝打開聊天室；不是好友＝先到加好友畫面）。
 * 沒綁定或沒有官方帳號網址＝不顯示。資料＝GET /locker/mine。
 */
export function LineOaBar({ data }: { data: LockerMine | null | undefined }) {
  const { c } = useTheme();
  const lay = useLayout();
  const url = data?.addFriendUrl;
  if (!data || !url || !data.lines.length) return null;
  return (
    <View style={{ gap: space.md }}>
      {data.lineNotFriend ? (
        <Card style={{ borderWidth: 2, borderColor: c.danger, backgroundColor: c.dangerSoft, gap: space.sm }}>
          <AppText style={{ fontWeight: "800", color: c.danger }}>⚠️ 還沒加官方帳號好友</AppText>
          <AppText>從 LINE 傳的照片、影片和檔案目前收不到。加好友後就能直接用 LINE 傳進{LOCKER_NAME}。</AppText>
          {Platform.OS === "web" && lay.size !== "compact" ? (
            <View style={{ alignItems: "center", gap: space.xs }}>
              <QrCode value={url} size={140} />
              <AppText variant="caption" tone="muted">用手機的 LINE 掃描</AppText>
            </View>
          ) : null}
          <Button variant="register" label="加官方帳號好友" icon="person-add-outline" onPress={() => openExternal(url)} fullWidth />
        </Card>
      ) : null}
      <Card style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.sm }}>
        <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: "#06C755", alignItems: "center", justifyContent: "center" }}>
          <AppText style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 11 }}>LINE</AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText numberOfLines={1} style={{ fontWeight: "700" }}>{data.lines.map((l) => l.lineName || "LINE 帳號").join("、")}</AppText>
          <AppText variant="caption" tone="muted">已綁定 LINE</AppText>
        </View>
        <Button variant="secondary" label="打開官方帳號 ›" onPress={() => openExternal(url)} />
      </Card>
    </View>
  );
}
