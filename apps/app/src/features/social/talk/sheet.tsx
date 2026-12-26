/** 留言面板（短影音、課程頁某一筆教材）：清單在上面、輸入框貼在最下面。寫到一半往下拉會先問。 */
import { type ReactNode, useCallback, useRef } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, type BottomSheetProps, IconButton, useSheetDismiss } from "@kit/ui";
import { type Ask, LeaveGuard } from "./guard.ts";
import { type TalkProps, useTalkParts } from "./talk.tsx";

type Props = TalkProps & {
  onClose: () => void;
  title?: string;
  subtitle?: string;
  /** 影片要留在上面繼續播（短影音）。 */
  beside?: BottomSheetProps["beside"];
  /** 留言上面先放的東西（影片的說明）。 */
  intro?: ReactNode;
};
export function TalkSheet({ onClose, title = "留言", subtitle, ...p }: Props) {
  const asks = useRef(new Map<string, Ask>());
  const guard = useCallback((id: string, ask: Ask | null) => void (ask ? asks.current.set(id, ask) : asks.current.delete(id)), []);
  const before = async () => {
    for (const ask of asks.current.values()) if (!(await ask())) return false;
    return true;
  };
  return (
    <LeaveGuard.Provider value={guard}>
      <Inside {...p} title={title} subtitle={subtitle} onClose={onClose} before={before} />
    </LeaveGuard.Provider>
  );
}
function Inside({ onClose, title, subtitle, before, beside, intro, ...p }: Props & { title: string; before: () => Promise<boolean> }) {
  const { sp } = useTheme();
  const { input, list, n } = useTalkParts(p);
  return (
    <BottomSheet tall title={n ? `${title} ${n}` : title} subtitle={subtitle} right={<Shut />} onClose={onClose} beforeClose={before} beside={beside} closeLabel={false} footer={<View style={{ paddingTop: sp(6) }}>{input}</View>}>
      {intro}
      {list}
    </BottomSheet>
  );
}
function Shut() {
  const { c } = useTheme();
  const close = useSheetDismiss();
  return <IconButton icon="close" label="關閉" color={c.textMuted} onPress={() => close()} />;
}
