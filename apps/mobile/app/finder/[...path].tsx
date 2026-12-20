import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { type AlbumResolved } from "@/api/client";
import { AlbumPage } from "@/features/courses/album-page";
import { LockerBody } from "@/features/locker/locker-body";
import { setLockerStart } from "@/features/locker/locker-current";
import { saveAlbumPos, setAlbumDirect } from "@/lib/album-memory";
import { useApi } from "@/state/session";
import { ErrorView, LoadingView, Screen } from "@/ui";
import { HeaderSlotScreen } from "@/ui/header-slot";

/**
 * /finder/上一層…/這一層（杜杜龍 2026-12-11）：「檔案與相簿」每個類別、資料夾、自建相簿、會員的 Line儲存櫃都有自己的網址。
 * 直接開網址（分享連結、重新整理）時，先問伺服器這個網址是哪個位置，再打開相簿頁停在那裡；找不到就停在相簿首頁。
 * 沒有列在相簿總覽裡的儲存櫃（不公開、要有連結的）：直接顯示那個儲存櫃（網址上的 ?k= 是連結鑰匙）。
 */
export default function AlbumPathRoute() {
  const { path, k } = useLocalSearchParams<{ path: string[] | string; k?: string }>();
  const p = (Array.isArray(path) ? path : [path ?? ""]).filter(Boolean).join("/");
  const { data, error, reload } = useApi<AlbumResolved>(`/albums/resolve?path=${encodeURIComponent(p)}`);
  const [ready, setReady] = useState(false);
  const solo = data?.kind === "locker" && data.listed === false && !!data.owner;
  useEffect(() => {
    if (!data || ready) return;
    // 食譜已搬出相簿（杜杜龍 2026-12-20「皇后鍋食譜」）：舊的食譜網址轉到 /recipes。
    if (data.group === "recipe") return void router.replace("/recipes" as never);
    if (!solo) {
      if (data.kind !== "none") {
        // 相簿頁從「上次位置」開場：把網址指到的位置當成上次位置；儲存櫃再記下要從哪個資料夾開始。
        saveAlbumPos({ group: data.group, folder: data.folderId, photo: null, mode: "library" });
        setAlbumDirect(null);
        if (data.kind === "locker" && data.owner) setLockerStart({ owner: data.owner, folderId: data.lockerFolderId ?? "", linkToken: k });
      } else saveAlbumPos({ group: null, folder: null, photo: null, mode: "library" });
    }
    setReady(true);
  }, [data, ready, solo, k]);
  if (error && !data) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!ready || !data) return <Screen header={false}><LoadingView /></Screen>;
  if (solo)
    return (
      <View style={{ flex: 1 }}>
        <HeaderSlotScreen title="頻道" backTo="/finder" />
        <Screen wide>
          <LockerBody owner={data.owner!} linkToken={k} folderId={undefined} alias key={`${data.owner}:${data.lockerFolderId ?? ""}`} />
        </Screen>
      </View>
    );
  return <AlbumPage />;
}
