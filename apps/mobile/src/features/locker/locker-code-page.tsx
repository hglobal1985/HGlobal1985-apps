import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { LOCKER_NAME, type LockerByCode } from "@/api/client";
import { useApi } from "@/state/session";
import { AppText, EmptyState, ErrorView, Icon, LoadingView, Screen, SheetRow } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { HeaderSlotScreen } from "@/ui/header-slot";
import { useTheme } from "@/theme/theme";
import { LockerBody } from "./locker-body";
import { LockerAddFab } from "./locker-fab";

/**
 * 會員編號網址的 Line儲存櫃頁（/TW9475831/LINE、/TW9475831/LINE/資料夾…；杜杜龍 2026-12-12）。
 * 夫妻共用同一個會員編號、網址又沒寫 -1／-2：列出兩位讓人選（選了進 /TW9475831-1/LINE）。能不能看仍由儲存櫃的瀏覽權限決定。
 */
export function LockerCodeScreen({ code, path = "" }: { code: string; path?: string }) {
  const { c } = useTheme();
  const { k } = useLocalSearchParams<{ k?: string }>();
  // 上一頁＝這位會員的個人頁 /TW9475831（杜杜龍 2026-12-12；夫妻的 -1／-2 拿掉）。
  const personHref = `/${code.replace(/-\d$/, "").toUpperCase()}`;
  const { data, error, reload } = useApi<LockerByCode>(`/locker/by-code?code=${encodeURIComponent(code)}${path ? `&path=${encodeURIComponent(path)}` : ""}`);
  if (error && !data) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen header={false}><LoadingView /></Screen>;
  if (!data.owner)
    return (
      <View style={{ flex: 1 }}>
        <HeaderSlotScreen title={LOCKER_NAME} backTo={personHref} />
        <Screen wide>
          <EmptyState icon="file-tray-outline" title={data.choose.length ? "這個會員編號有兩位會員" : "找不到這個儲存櫃"} />
        </Screen>
        {data.choose.length ? (
          <BottomSheet onClose={() => router.replace("/finder" as never)}>
            <AppText variant="headline">要看哪一位的{LOCKER_NAME}？</AppText>
            {data.choose.map((x) => (
              <SheetRow key={x.code} leading={<Icon name="person-circle-outline" size={24} color={c.accent} />} title={x.name} subtitle={`learn.hglobal1985.com/${x.code}/LINE`} onPress={() => router.replace(`/${x.code}/LINE` as never)} />
            ))}
          </BottomSheet>
        ) : null}
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      <HeaderSlotScreen title={LOCKER_NAME} backTo={personHref} />
      <Screen wide>
        <LockerBody owner={data.owner} linkToken={k} startFolderId={data.folderId} alias key={`${data.owner}:${data.folderId}`} />
      </Screen>
      <LockerAddFab />
    </View>
  );
}
