/** 最上面的提示條：預覽版、用別人的身分看畫面、沒有網路、有新版。平常完全沒有，不佔位置。 */
import { lazy, Suspense, type ReactNode } from "react";
import { useSession } from "@kit/session";
import { festNow } from "@kit/skin/fest.ts";
import { createStore, kv } from "@kit/store";
import { isTry } from "@shared/festival.ts";
import { fresh, preview, useNewVersion, useOffline } from "./watch";

/** 剛好就是斷線才下載不到：這次先不顯示，不可以讓整個 App 壞掉（平常在 always.tsx 就先下載好了）。 */
const BarRows = lazy(() => import("./bar-rows").catch(() => ({ default: (() => null) as unknown as typeof import("./bar-rows").default })));
/** 會員先按掉「有新版」了，這次打開就不再提。 */
export const later = createStore(false);

/** 這一個預覽版他按掉了：記在這支手機，換了新的預覽版才再提醒。 */
const SKIP = "hg_pre_skip";
export const skipped = createStore(kv.get(SKIP));
export const skipPreview = (id: string): void => {
  kv.set(SKIP, id);
  skipped.set(id);
};

/** null＝現在沒有提示條。有的話，下面的頁面不用再讓開手機最上面的狀態列（提示條已經讓了）。 */
export function useBars(): ReactNode {
  const { viewAs, viewer } = useSession();
  const offline = useOffline();
  const newer = useNewVersion();
  const skip = later.use();
  const pre = preview();
  const run = festNow.use();
  const worn = run && isTry(run) ? run.skin : null;
  const shut = skipped.use();
  const got = viewAs ? undefined : fresh();
  const look = got && got.id !== shut ? got : null;
  if (!viewAs && !offline && (!newer || skip) && !pre && !look && !worn) return null;
  return (
    <Suspense fallback={null}>
      <BarRows viewAs={viewAs} name={viewer?.name ?? null} offline={offline} newer={newer && !skip} pre={pre} worn={worn} look={look} />
    </Suspense>
  );
}
