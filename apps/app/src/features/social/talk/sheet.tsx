/** 留言面板（短影音、課程頁某一筆教材）：清單在上面、輸入框貼在最下面。寫到一半往下拉會先問。 */
import { useCallback, useRef } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet } from "@kit/ui";
import { type Ask, LeaveGuard } from "./guard.ts";
import { type TalkProps, useTalkParts } from "./talk.tsx";

export function TalkSheet({ onClose, title = "留言", subtitle, ...p }: TalkProps & { onClose: () => void; title?: string; subtitle?: string }) {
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
function Inside({ onClose, title, subtitle, before, ...p }: TalkProps & { onClose: () => void; title: string; subtitle?: string; before: () => Promise<boolean> }) {
  const { sp } = useTheme();
  const { input, list, n } = useTalkParts(p);
  return (
    <BottomSheet tall title={n ? `${title} ${n}` : title} subtitle={subtitle} onClose={onClose} beforeClose={before} closeLabel={false} footer={<View style={{ paddingTop: sp(6) }}>{input}</View>}>
      {list}
    </BottomSheet>
  );
}
