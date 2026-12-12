import { useState } from "react";
import { View } from "react-native";
import { SharerPhotoPanel } from "@/features/admin/person-photo";
import { afterSheetClose } from "@/lib/sheet-back";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, LoadingLadybug } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { AvatarSheet } from "./avatar-part";

/**
 * 大頭照管理（共用模組，杜杜龍 2026-12-12：把「我 › 上台」下方的人物照功能併入上方的大頭照，原本的人物照區塊移除）。
 * 點大頭照就開這個面板，一個地方管理所有大頭照：
 * - 本人（不給 name）：有上台者名字的會員＝管理人物照（新增多張、裁切、刪除；頁首大頭照就是從這些照片輪播）＋「更換會員大頭照」；
 *   沒有上台者名字的會員＝直接是原本的更換大頭照（拍照／相簿＋裁切）。
 * - 超級管理員幫別人管理（給 name）：這位上台者的人物照（含封面庫）。
 * 全站要「點大頭照管理照片」的地方都用這一個，不可另做。
 */
export function AvatarManageSheet({ onClose, name }: { onClose: () => void; /** 超級管理員幫這位上台者管理人物照；不給＝本人。 */ name?: string }) {
  const mine = useApi<{ names: string[] }>(name ? null : "/my/sharer-names");
  const [avatar, setAvatar] = useState(false);
  if (avatar) return <AvatarSheet onClose={onClose} />;
  // 本人、沒有上台者名字：就是原本的更換大頭照。
  if (!name && mine.data && !mine.data.names.length) return <AvatarSheet onClose={onClose} />;
  const names = name ? [name] : (mine.data?.names ?? []);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{name ? `「${name}」的大頭照` : "我的大頭照"}</AppText>
      {name ? null : (
        <AppText variant="caption" tone="muted">
          這裡的人物照會在你的大頭照位置輪流顯示，也會用在你上台的教材上。可以新增多張、重新裁切或刪除。
        </AppText>
      )}
      <SheetScroll>
        {!name && !mine.data ? <LoadingLadybug /> : null}
        <View style={{ gap: space.md }}>
          {names.map((n) => (
            <SharerPhotoPanel key={n} name={n} library={!!name} />
          ))}
        </View>
      </SheetScroll>
      {name ? null : <Button variant="secondary" icon="camera-outline" label="更換會員大頭照" onPress={() => afterSheetClose(() => setAvatar(true))} fullWidth />}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}
