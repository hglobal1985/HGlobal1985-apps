import { StyleSheet, View } from "react-native";
import { InviteStatsBody } from "@/features/invite/invite-page";
import { HeaderSlotScreen } from "@/ui/header-slot";

/**
 * /invite：「邀請註冊」整頁（杜杜龍 2026-12-15：「我」頁宮格的「邀請註冊」按了另開這一頁）。
 * 專屬註冊連結（固定不變）＋大大的分享鈕、QR Code、點擊次數、註冊人數、名單。規則見 docs/rules/member-central.md「邀請註冊頁」。
 */
export default function InviteRoute() {
  return (
    <View style={styles.fill}>
      <HeaderSlotScreen title="邀請註冊" backTo="/learning" />
      <InviteStatsBody />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
