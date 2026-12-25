/** 最上面的提示條：用別人的身分看畫面、沒有網路、有新版。平常完全沒有，不佔位置。 */
import { lazy, Suspense, type ReactNode } from "react";
import { useSession } from "@kit/session";
import { createStore } from "@kit/store";
import { useNewVersion, useOnline } from "./watch";

const BarRows = lazy(() => import("./bar-rows"));
/** 會員先按掉「有新版」了，這次打開就不再提。 */
export const later = createStore(false);

/** null＝現在沒有提示條。有的話，下面的頁面不用再讓開手機最上面的狀態列（提示條已經讓了）。 */
export function useBars(): ReactNode {
  const { viewAs, viewer } = useSession();
  const online = useOnline();
  const newer = useNewVersion();
  const skip = later.use();
  if (!viewAs && online && (!newer || skip)) return null;
  return (
    <Suspense fallback={null}>
      <BarRows viewAs={viewAs} name={viewer?.name ?? null} online={online} newer={newer && !skip} />
    </Suspense>
  );
}
