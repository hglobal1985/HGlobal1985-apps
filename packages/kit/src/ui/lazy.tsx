/**
 * 用到才下載。每一頁、每個大面板都用它，首頁才不會變重。
 *   const Editor = lazyPart(() => import("./editor"));     // 檔案要 export default
 *   {open ? <Editor … /> : null}
 * 網站剛更新、舊的檔案不見了：自動重新載入一次，不會卡在錯誤畫面。
 * 先叫過 Editor.load() 的（手指碰到、手機有空時），打開時直接畫出來，中間不會空一下。
 */
import { lazy, Suspense, useState, type ComponentType, type ReactNode } from "react";
import { reloadOnce } from "../data/reload";
import { Loading } from "./loading.tsx";

export type LazyPart<P> = ComponentType<P> & { /** 先下載好。失敗不管，真的要用時會再試。 */ load: () => Promise<unknown> };

export function lazyPart<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, waiting: ReactNode = null): LazyPart<P> {
  let ready: ComponentType<P> | null = null;
  const get = () => load().then((m) => ((ready = m.default), m));
  const Part = lazy(() =>
    get().catch((e: unknown) => {
      if (reloadOnce()) return new Promise<never>(() => undefined);
      throw e;
    }),
  );
  function LazyPart(props: P) {
    // 一開始是哪一種就一直是哪一種：中途換掉，裡面填到一半的東西會不見。
    const [Ready] = useState(() => ready);
    if (Ready) return <Ready {...props} />;
    return (
      <Suspense fallback={waiting}>
        <Part {...props} />
      </Suspense>
    );
  }
  LazyPart.load = () => get().catch(() => undefined);
  return LazyPart;
}
/** 整頁用：等的時候顯示小樹苗。 */
export const lazyPage = <P extends object>(load: () => Promise<{ default: ComponentType<P> }>): LazyPart<P> => lazyPart(load, <Loading />);
