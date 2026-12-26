/**
 * 用到才下載。每一頁、每個大面板都用它，首頁才不會變重。
 *   const Editor = lazyPart(() => import("./editor"));     // 檔案要 export default
 *   {open ? <Editor … /> : null}
 * 網站剛更新、舊的檔案不見了：自動重新載入一次，不會卡在錯誤畫面。
 * 先叫過 Editor.load() 的（手指碰到、手機有空時），打開時直接畫出來，中間不會空一下。
 */
import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { reloadOnce } from "../data/reload";
import { createStore } from "../store/store.ts";
import { Loading } from "./loading.tsx";

/** 畫面上還有幾塊正在下載：全部好了，外框才把伺服器先畫的那一層拿掉（apps/app/src/shell/hand-over.web.ts）。 */
export const loadingParts = createStore(0);
function Coming({ children }: { children: ReactNode }) {
  useEffect(() => {
    loadingParts.set((n) => n + 1);
    return () => loadingParts.set((n) => n - 1);
  }, []);
  return children;
}
export type LazyPart<P> = ComponentType<P> & { /** 先下載好。失敗不管，真的要用時會再試。 */ load: () => Promise<unknown> };

export function lazyPart<P extends object>(load: () => Promise<{ default: ComponentType<P> }>, waiting: ReactNode = null): LazyPart<P> {
  let ready: ComponentType<P> | null = null;
  const get = () => load().then((m) => ((ready = m.default), m));
  const make = (): ComponentType<P> =>
    lazy(() =>
      get().catch((e: unknown) => {
        if (reloadOnce()) return new Promise<never>(() => undefined);
        // 失敗的那一次會被記住：換一個新的，按「再試一次」才真的重新下載。
        Part = make();
        throw e;
      }),
    ) as unknown as ComponentType<P>;
  let Part = make();
  function LazyPart(props: P) {
    // 一開始是哪一種就一直是哪一種：中途換掉，裡面填到一半的東西會不見。
    const [Mine] = useState(() => ({ Ready: ready, Part }));
    if (Mine.Ready) return <Mine.Ready {...props} />;
    return (
      <Suspense fallback={<Coming>{waiting}</Coming>}>
        <Mine.Part {...props} />
      </Suspense>
    );
  }
  LazyPart.load = () => get().catch(() => undefined);
  return LazyPart;
}
/** 整頁用：等的時候顯示小樹苗。 */
export const lazyPage = <P extends object>(load: () => Promise<{ default: ComponentType<P> }>): LazyPart<P> => lazyPart(load, <Loading />);
