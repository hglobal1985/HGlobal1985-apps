import { View } from "react-native";
import { space } from "@/theme/tokens";
import { AppText, Button } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";

/** iOS／Android App：更換大頭照目前只在網頁版提供（拍照、相簿、裁切都在瀏覽器裡完成）。 */
export function AvatarSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ gap: space.md, paddingVertical: space.sm }}>
        <AppText variant="title">更換大頭照</AppText>
        <AppText tone="muted">請用手機瀏覽器開啟行動大學網站更換大頭照。</AppText>
        <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
      </View>
    </BottomSheet>
  );
}
