import { router } from "expo-router";
import { LOCKER_NAME } from "@/api/client";
import { Button, EmptyState, Screen } from "@/ui";

/**
 * 舊的共同協作者邀請連結（/locker-join?t=…）：共同協作者已於杜杜龍 2026-12-16 永久移除，
 * 打開只顯示說明，並帶到自己的儲存櫃。每個檔案改成自己設定「誰看得到」。
 */
export default function LockerJoinScreen() {
  return (
    <Screen header={false}>
      <EmptyState icon="file-tray-full-outline" title={`${LOCKER_NAME}改成每個檔案自己設定誰看得到`} body="主人可以把檔案設成公開、有連結的人、我的團隊或寰宇白金以上，就能分享給你。" />
      <Button label={`打開我的${LOCKER_NAME}`} icon="file-tray-full-outline" onPress={() => router.replace({ pathname: "/learning", params: { tab: "locker" } })} fullWidth />
    </Screen>
  );
}
