/** 縮圖左上角「誰看得到」的小圓記號。LINE 雲頻道、雲端檔案、中心相簿和 EDM 全部是這一個（杜杜龍 2026-12-31）。只給可以改的人看。 */
import { View } from "react-native";
import { Icon, type IconName } from "@kit/ui";
import { PHOTO_SCOPE_TEXT, type PhotoScope } from "@shared/gate.ts";

/** 記號多大：每一種縮圖都看得到，也不會蓋住太多。 */
export const markSize = (w: number): number => Math.round(Math.max(11, Math.min(22, w * 0.22)));
export function WhoMark({ icon, label, size }: { icon: IconName; label: string; size: number }) {
  return (
    <View aria-label={label} style={{ width: size, height: size, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)" }}>
      <Icon name={icon} size={size * 0.64} color="white" fixed />
    </View>
  );
}
export const scopeIcon = (s: PhotoScope): IconName => PHOTO_SCOPE_TEXT[s].icon as IconName;
export const ScopeMark = ({ scope, size }: { scope: PhotoScope; size: number }) => <WhoMark icon={scopeIcon(scope)} label={`誰看得到：${PHOTO_SCOPE_TEXT[scope].title}`} size={size} />;
