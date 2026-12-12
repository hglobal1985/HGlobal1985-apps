import { View } from "react-native";
import { TeamLearningBody } from "@/features/team/team-learning";
import { ViewAsButton } from "@/features/view-as/view-as";
import { HeaderSlotScreen, useHeaderSlot } from "@/ui/header-slot";

/**
 * /team：我的團隊整頁（杜杜龍 2026-12-12：在「我」頁按「我的團隊」另開這一頁）。
 * 上方工具列照常顯示（返回＝回「我」頁）；下面整頁都是圈圈組織圖，不用 Screen（不捲動、沒有右下角上下快捷鈕）。
 * 工具列右邊和「我」頁一樣有「檢視身份」（只有超級管理員看得到，杜杜龍 2026-12-12）。
 */
export default function TeamRoute() {
  useHeaderSlot(1, <ViewAsButton />);
  return (
    <View style={{ flex: 1 }}>
      <HeaderSlotScreen title="我的團隊" backTo="/learning" />
      <TeamLearningBody />
    </View>
  );
}
