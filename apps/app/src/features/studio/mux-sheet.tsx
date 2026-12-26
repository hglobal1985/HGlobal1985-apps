/** 從 Mux 影片庫挑一支：挑好給它的播放編號，後面和貼網址一樣。 */
import { BottomSheet, useSheetDismiss } from "@kit/ui";
import { MuxList } from "./mux.tsx";

type Props = { onPick: (ref: string) => void; onClose: () => void };
export default function MuxSheet({ onPick, onClose }: Props) {
  return (
    <BottomSheet title="從 Mux 影片庫挑" tall onClose={onClose}>
      <Body onPick={onPick} />
    </BottomSheet>
  );
}
function Body({ onPick }: Pick<Props, "onPick">) {
  const close = useSheetDismiss();
  return <MuxList onPick={(x) => x.ref && close(() => onPick(x.ref!))} />;
}
