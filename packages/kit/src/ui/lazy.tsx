/**
 * 用到才下載。每一頁、每個大面板都用它，首頁才不會變重。
 *   const Editor = lazyPart(() => import("./editor"));     // 檔案要 export default
 *   {open ? <Editor … /> : null}
 * 網站剛更新、舊的檔案不見了：自動重新載入一次，不會卡在錯誤畫面。
 */
import { lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { reloadOnce } from "../data/reload";
import { Loading } from "./loading.tsx";

export function lazyPart<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, waiting: ReactNode = null): ComponentType<P> {
  const Part = lazy(() =>
    load().catch((e: unknown) => {
      if (reloadOnce()) return new Promise<never>(() => undefined);
      throw e;
    }),
  );
  return function LazyPart(props: P) {
    return (
      <Suspense fallback={waiting}>
        <Part {...props} />
      </Suspense>
    );
  };
}
/** 整頁用：等的時候顯示小樹苗。 */
export const lazyPage = <P extends object>(load: () => Promise<{ default: ComponentType<P> }>): ComponentType<P> => lazyPart(load, <Loading />);
