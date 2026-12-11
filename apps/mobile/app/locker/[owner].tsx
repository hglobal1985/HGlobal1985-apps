import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { LOCKER_NAME } from "@/api/client";
import { LockerBody } from "@/features/locker/locker-body";
import { LockerAddFab } from "@/features/locker/locker-fab";
import { Screen } from "@/ui";
import { HeaderSlotScreen } from "@/ui/header-slot";

/** /locker/會員編號：某位會員的 Line儲存櫃（分享連結、後台空間統計點進來；「不公開、有連結可看」的帶 ?k=鑰匙）。杜杜龍 2026-12-11。 */
export default function LockerRoute() {
  const { owner, k } = useLocalSearchParams<{ owner: string; k?: string }>();
  return (
    <View style={{ flex: 1 }}>
      <HeaderSlotScreen title={LOCKER_NAME} backTo="/finder" />
      <Screen wide>
        <LockerBody owner={String(owner ?? "")} linkToken={k} alias />
      </Screen>
      <LockerAddFab />
    </View>
  );
}
