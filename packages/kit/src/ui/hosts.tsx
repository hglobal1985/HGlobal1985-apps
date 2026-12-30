/**
 * 詢問、提醒、復原列的出口：App 最外層放一個 `<KitHosts />` 就好。真正的畫面手機有空時先下載好。
 * 剛好斷線、下載不到：這一次不顯示，下一次再試，不可以讓整個畫面跟著壞掉。
 */
import { type ComponentType, useEffect, useState } from "react";
import { blockedNow } from "./blocked.ts";
import { asks } from "./confirm.tsx";
import { flashNow } from "./flash.ts";
import { undoNow } from "./undo.ts";

const loadDialogs = () => import("./dialog-host");
const loadNotices = () => import("./notice-host");

export function KitHosts() {
  const asking = useAsking();
  const flash = flashNow.use((f) => !!f);
  const undo = undoNow.use((u) => !!u);
  const Notices = useHost(loadNotices, flash || undo);
  const Dialogs = useHost(loadDialogs, asking);
  return (
    <>
      {(flash || undo) && Notices ? <Notices /> : null}
      {asking && Dialogs ? <Dialogs /> : null}
    </>
  );
}
function useAsking(): boolean {
  const [ask, stuck] = [asks.use((a) => a.length > 0), blockedNow.use((b) => !!b)];
  return ask || stuck;
}
/** 先下載好，斷了線才說得出話來。 */
const EARLY_MS = 4000;
function useHost(load: () => Promise<{ default: ComponentType }>, now: boolean): ComponentType | null {
  const [Host, setHost] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (Host) return;
    const t = setTimeout(() => void load().then((m) => setHost(() => m.default), () => undefined), now ? 0 : EARLY_MS);
    return () => clearTimeout(t);
  }, [Host, load, now]);
  return Host;
}
