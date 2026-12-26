/**
 * 盯著一份資料，和 TanStack 的 useQuery 一樣，只差在「什麼時候重畫」：畫面用得到的東西（內容、錯誤、還有沒有下一頁）變了才重畫。
 * 為什麼不直接用 useQuery：回到看過的頁時它會在背後重新抓，光是「開始抓了」就會把整頁重畫一遍，換頁就慢了
 * （中階手機的首頁要多花 0.1 秒）。
 */
import { InfiniteQueryObserver, notifyManager, QueryObserver, type InfiniteData, type InfiniteQueryObserverOptions, type InfiniteQueryObserverResult, type QueryClient, type QueryKey, type QueryObserverOptions, type QueryObserverResult } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { sight, type Seen, type Sight } from "./sight.ts";

type Watcher<R, O> = { subscribe(fn: () => void): () => void; updateResult(): void; getCurrentResult(): R; getOptimisticResult(o: O): R; setOptions(o: O): void; options: { queryHash?: string } };

function useWatcher<R extends Seen, O>(make: (o: O) => Watcher<R, O>, full: O): [R, Sight<R>] {
  const [o] = useState(() => make(full));
  const [eye] = useState(() => sight<R>());
  const result = o.getOptimisticResult(full);
  // full 每次畫都是新的一份：每次都交給它，它自己會比有沒有不一樣。
  useEffect(() => o.setOptions(full));
  const look = () => eye.look(o.getCurrentResult(), o.options.queryHash ?? "");
  useSyncExternalStore(
    useCallback(
      (changed: () => void) => {
        const stop = o.subscribe(notifyManager.batchCalls(changed));
        o.updateResult(); // 建好到開始聽之間可能已經有新的
        return stop;
      },
      [o],
    ),
    look,
    look,
  );
  return [result, eye];
}
/** 先照記憶體裡有的算出第一個畫面（TanStack 自己的 useQuery 也是這樣設）。 */
const first = { _optimisticResults: "optimistic" } as const;

type One<T> = QueryObserverResult<T, Error>;
/** 一份資料。 */
export function useOne<T>(client: QueryClient, opt: QueryObserverOptions<T, Error>): [One<T>, Sight<One<T>>] {
  return useWatcher<One<T>, never>((o) => new QueryObserver<T, Error>(client, o) as unknown as Watcher<One<T>, never>, { ...client.defaultQueryOptions(opt as never), ...first } as never);
}
type List<P> = InfiniteQueryObserverResult<InfiniteData<P>, Error>;
/** 一頁一頁往下載的清單。 */
export function useList<P>(client: QueryClient, opt: InfiniteQueryObserverOptions<P, Error, InfiniteData<P>, QueryKey, string>): [List<P>, Sight<List<P>>] {
  return useWatcher<List<P>, never>((o) => new InfiniteQueryObserver<P, Error, InfiniteData<P>, QueryKey, string>(client, o) as unknown as Watcher<List<P>, never>, { ...client.defaultQueryOptions(opt as never), ...first } as never);
}
