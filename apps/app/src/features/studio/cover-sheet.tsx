/** 從現有的圖挑一張：正在用的封面、人物照、沒人在用的。挑了會另外存一張新的，原本那一張不受影響。 */
import { BottomSheet, useSheetDismiss } from "@kit/ui";
import type { CoverItem } from "@shared/covers.ts";
import { CoverLibrary, type CoverTab } from "./covers.tsx";

type Props = { start?: CoverTab; onPick: (x: CoverItem) => void; onClose: () => void };
export default function CoverSheet({ start, onPick, onClose }: Props) {
  return (
    <BottomSheet title="從現有的圖挑" subtitle="會另外存一張，原本那一張不會變" tall onClose={onClose}>
      <Body {...(start ? { start } : {})} onPick={onPick} />
    </BottomSheet>
  );
}
function Body({ start, onPick }: Omit<Props, "onClose">) {
  const close = useSheetDismiss();
  return <CoverLibrary loose {...(start ? { start } : {})} onPic={(x) => close(() => onPick(x))} />;
}
