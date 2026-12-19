import { MemberAvatar } from "@/features/avatar/member-avatar";
import { MemberFaceButton } from "@/features/people/member-sheet";
import { useState } from "react";
import { Image, View } from "react-native";
import { centerTitle } from "@/features/format";
import { useTheme } from "@/theme/theme";
import { AppText } from "@/ui";

/**
 * 會員一列的左側資訊：頭像＋本名（沒有本名用顯示名稱，兩者不同時顯示名稱在下方）＋中心。
 * 杜杜龍 2026-12-06：所有會員相關頁面（職務指派、選會員…）一律顯示本名＋頭像＋中心，只用這一個元件；要改長相只改這個檔案。
 * 本名、頭像、中心都由伺服器即時向中央讀（不保存），讀不到的項目略過。
 */
export function PersonLine({ name, legalName, avatarUrl, center, size = 44, extra, memberSub, tapInfo }: { /** 管理頁：點頭像打開共用的會員資訊面板（MemberSheet，杜杜龍 2026-12-19）。 */ tapInfo?: boolean; /** 會員編號：有手動上傳的頭像庫就優先輪播（全站統一頭像）。 */ memberSub?: string | null; name: string; legalName?: string | null; avatarUrl?: string | null; center?: string | null; size?: number; extra?: React.ReactNode }) {
  const { c } = useTheme();
  const [failed, setFailed] = useState(false);
  const main = legalName || name || "（沒有顯示名稱）";
  const sub = legalName && name && name !== legalName ? name : "";
  return (
    <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}>
      {tapInfo ? (
        <MemberFaceButton sub={memberSub} name={main} avatarUrl={avatarUrl}>
          <MemberAvatar sub={memberSub} size={size} name={main} fallback={avatarUrl && !failed ? (
        <Image source={{ uri: avatarUrl }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted }} accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="headline" style={{ color: c.accentText }}>{main.trim().slice(0, 1) || "?"}</AppText>
        </View>
      )} />
        </MemberFaceButton>
      ) : (
        <MemberAvatar sub={memberSub} size={size} name={main} fallback={avatarUrl && !failed ? (
        <Image source={{ uri: avatarUrl }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surfaceMuted }} accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="headline" style={{ color: c.accentText }}>{main.trim().slice(0, 1) || "?"}</AppText>
        </View>
      )} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="body" numberOfLines={1}>{main}</AppText>
        {sub ? <AppText variant="caption" tone="muted" numberOfLines={1}>{sub}</AppText> : null}
        {center ? <AppText variant="caption" tone="muted" numberOfLines={1}>{centerTitle(center)}</AppText> : null}
        {extra}
      </View>
    </View>
  );
}
