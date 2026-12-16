import { useLocalSearchParams } from "expo-router";
import { LockerItemScreen } from "@/features/locker/locker-item-page";

/** /f/檔案編號：Line儲存櫃每個檔案自己的永久分享網址（杜杜龍 2026-12-11）。 */
export default function LockerItemRoute() {
  const { id, k, t } = useLocalSearchParams<{ id: string; k?: string; t?: string }>();
  return <LockerItemScreen id={String(id ?? "")} linkToken={k} shareToken={t} />;
}
