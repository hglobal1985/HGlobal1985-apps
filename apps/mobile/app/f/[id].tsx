import { useLocalSearchParams } from "expo-router";
import { LockerItemScreen } from "@/features/locker/locker-item-page";
import { LineWaitScreen } from "@/features/locker/line-wait";

/** /f/檔案編號：Line儲存櫃每個檔案自己的永久分享網址（杜杜龍 2026-12-11）。/f/L訊息編號＝LINE 大檔案還在存時的專屬連結（杜杜龍 2026-12-20）。 */
export default function LockerItemRoute() {
  const { id, k, t } = useLocalSearchParams<{ id: string; k?: string; t?: string }>();
  const raw = String(id ?? "");
  if (/^L\d{6,30}$/.test(raw)) return <LineWaitScreen messageId={raw.slice(1)} />;
  return <LockerItemScreen id={raw} linkToken={k} shareToken={t} />;
}
