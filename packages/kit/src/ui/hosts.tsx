/** 詢問、提醒、復原列的出口：App 最外層放一個 `<KitHosts />` 就好。真正的畫面第一次用到才下載。 */
import { lazy, Suspense } from "react";
import { asks } from "./confirm.tsx";
import { flashNow } from "./flash.ts";
import { undoNow } from "./undo.ts";

const Dialogs = lazy(() => import("./dialog-host"));
const Notices = lazy(() => import("./notice-host"));

export function KitHosts() {
  const asking = asks.use((a) => a.length > 0);
  const flash = flashNow.use((f) => !!f);
  const undo = undoNow.use((u) => !!u);
  return (
    <Suspense fallback={null}>
      {flash || undo ? <Notices /> : null}
      {asking ? <Dialogs /> : null}
    </Suspense>
  );
}
