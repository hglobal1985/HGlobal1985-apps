/**
 * 讀資料。
 *   const { data, error, loading, reload } = useApi<Center>("/centers/" + id);
 * 同一個網址全站只抓一次、先顯示舊的再換新的、換人自動清空（TanStack Query 負責）。
 * 改完只讓相關的重抓：refresh("/centers")；先改畫面再送出：mutate(路徑, 改法, 送出)。
 */
import { keepPreviousData, QueryClient, QueryClientProvider, useInfiniteQuery, useQuery, type QueryKey } from "@tanstack/react-query";
import { createElement, useCallback, useMemo, type ReactElement, type ReactNode } from "react";
import { createStore } from "../store/store.ts";
import { api } from "./client.ts";
import { errorText, RequestError } from "./errors.ts";
import { underPath } from "./path.ts";
import { PendingBook, type Change } from "./pending.ts";

const book = new PendingBook();
/** 換人（登入、登出、換身分看畫面）就加一：舊的人的資料全部作廢，途中的回應也不會寫進來。 */
const person = createStore(0);

export const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      gcTime: 30 * 60_000,
      // 沒有網路時照樣試一次、馬上告訴會員，不要一直轉圈。
      networkMode: "always",
      retry: (count, e) => count < 1 && e instanceof RequestError && (e.status === 0 || e.status >= 500) && !e.cancelled && !e.offline,
      retryDelay: 1500,
      refetchOnWindowFocus: true,
      refetchOnReconnect: "always",
    },
  },
});
const keyOf = (path: string, kind: "one" | "more" = "one"): QueryKey => [person.get(), kind, path];
const load = async <T>(path: string, signal?: AbortSignal): Promise<T> => {
  const got = await api<T>("GET", path, undefined, { signal });
  raw.set(path, got);
  return book.apply(path, got === undefined ? (null as T) : got);
};
/** 伺服器最後一次說的（還沒加上「在路上的改動」）；退回時要用。 */
const raw = new Map<string, unknown>();

/** App 最外層包一次。 */
export const DataProvider = ({ children }: { children: ReactNode }): ReactElement => createElement(QueryClientProvider, { client }, children);

export type ApiState<T> = {
  /** 還沒有資料時是 undefined。 */
  data: T | undefined;
  /** 給會員看的一句話；有舊資料可以看的時候不會給（畫面照常顯示舊的）。 */
  error: string | null;
  fail: RequestError | null;
  /** 第一次載入中（完全沒有東西可以看）。 */
  loading: boolean;
  /** 背後正在更新（畫面上已經有舊的）。 */
  busy: boolean;
  reload: () => Promise<void>;
};
export type UseApiOptions = {
  /** 幾秒內算新鮮、不重抓；預設 20 秒。0＝每次進來都重抓。 */
  fresh?: number;
  /** 每隔幾秒自動更新（最少 15 秒；沒在看就停）。 */
  poll?: number;
  /** 換了網址時先留著上一份（改篩選、搜尋時不會閃一下空白）。 */
  keep?: boolean;
};

/** path 給 null＝先不要抓。 */
export function useApi<T>(path: string | null, opt: UseApiOptions = {}): ApiState<T> {
  const who = person.use();
  const q = useQuery<T, Error>({
    queryKey: [who, "one", path],
    queryFn: ({ signal }) => load<T>(path!, signal),
    enabled: path !== null,
    staleTime: opt.fresh === undefined ? undefined : opt.fresh * 1000,
    refetchInterval: opt.poll ? Math.max(15, opt.poll) * 1000 : false,
    refetchIntervalInBackground: false,
    placeholderData: opt.keep ? keepPreviousData : undefined,
  });
  const { refetch } = q;
  const reload = useCallback(async () => void (await refetch()), [refetch]);
  const fail = q.error ? (q.error instanceof RequestError ? q.error : new RequestError(errorText(q.error))) : null;
  return {
    data: (q.data as T | undefined) ?? undefined,
    error: fail && q.data === undefined ? fail.message : null,
    fail,
    loading: path !== null && q.data === undefined && !fail,
    busy: q.isFetching && q.data !== undefined,
    reload,
  };
}

/** 一頁一頁往下載的清單。伺服器回 `{ items, next }`；next 是下一頁的記號，沒有了就是 null。 */
export type Page<T> = { items: T[]; next?: string | null };
/** 第一頁還帶了別的東西（例如還有幾筆要審）：`useMore<列, 整頁>(…)`，用 first 拿。 */
export function useMore<T, P extends Page<T> = Page<T>>(path: string | null, opt: { fresh?: number } = {}): Omit<ApiState<T[]>, "data"> & { items: T[]; more: (() => void) | null; loadingMore: boolean; first: P | undefined } {
  const who = person.use();
  const q = useInfiniteQuery({
    queryKey: [who, "more", path],
    queryFn: ({ pageParam, signal }) => api<P>("GET", pageParam ? `${path}${path!.includes("?") ? "&" : "?"}after=${encodeURIComponent(pageParam)}` : path!, undefined, { signal }),
    initialPageParam: "",
    getNextPageParam: (last: P) => last.next || undefined,
    enabled: path !== null,
    staleTime: opt.fresh === undefined ? undefined : opt.fresh * 1000,
  });
  const { refetch, fetchNextPage } = q;
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const reload = useCallback(async () => void (await refetch()), [refetch]);
  const more = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const fail = q.error ? (q.error instanceof RequestError ? q.error : new RequestError(errorText(q.error))) : null;
  return {
    items,
    first: q.data?.pages[0],
    more: q.hasNextPage && !q.isFetchingNextPage ? more : null,
    loadingMore: q.isFetchingNextPage,
    error: fail && !q.data ? fail.message : null,
    fail,
    loading: path !== null && !q.data && !fail,
    busy: q.isFetching && !!q.data,
    reload,
  };
}

/** 這些網址的資料過期了：正在看的馬上重抓，沒在看的下次進來再抓。可以一次給好幾個開頭。 */
export async function refresh(...prefixes: string[]): Promise<void> {
  const who = person.get();
  await client.invalidateQueries({ predicate: ({ queryKey: k }) => k[0] === who && typeof k[2] === "string" && prefixes.some((p) => underPath(k[2] as string, p)) });
}
/** 直接看記憶體裡有沒有（點清單進內頁時，先用清單上的那一份把標題畫出來）。 */
export const peek = <T>(path: string): T | undefined => client.getQueryData<T>(keyOf(path));
/** 把已經拿到的資料放進去（伺服器在別的回應裡順便給的）。 */
export function put<T>(path: string, data: T): void {
  raw.set(path, data);
  client.setQueryData(keyOf(path), book.apply(path, data));
}
/** 先抓好（手指碰到、滑鼠移上去時）。 */
export const warm = (path: string): void => void client.prefetchQuery({ queryKey: keyOf(path), queryFn: ({ signal }) => load(path, signal) });

/**
 * 先改畫面、再送出；失敗只退回這一次的改動，錯誤照樣丟出來讓畫面決定要不要說。
 *   await mutate<Post>(`/posts/${id}`, (p) => ({ ...p, liked: true, likes: p.likes + 1 }), () => api("POST", `/posts/${id}/like`));
 */
export async function mutate<T, R = void>(path: string, change: Change<T>, send: () => Promise<R>): Promise<R> {
  const key = keyOf(path);
  await client.cancelQueries({ queryKey: key, exact: true });
  const id = book.add(path, change);
  const paint = () => {
    const base = raw.get(path);
    if (base !== undefined && client.getQueryData(key) !== undefined) client.setQueryData(key, book.apply(path, base));
  };
  if (!raw.has(path) && client.getQueryData(key) !== undefined) raw.set(path, client.getQueryData(key));
  paint();
  try {
    const out = await send();
    // 成功了：把這個改動算進「伺服器說的」，再和伺服器對一次。
    if (raw.has(path)) raw.set(path, change(raw.get(path) as T));
    if (!book.done(path, id)) void client.invalidateQueries({ queryKey: key, exact: true });
    else paint();
    return out;
  } catch (e) {
    book.done(path, id);
    paint();
    if (!book.busy(path)) void client.invalidateQueries({ queryKey: key, exact: true });
    throw e;
  }
}

/** 換人了：舊的全部丟掉、途中的停掉，畫面上的自動用新的身分重抓。 */
export function resetData(): void {
  void client.cancelQueries();
  book.clear();
  raw.clear();
  person.set((n) => n + 1);
  client.removeQueries({ predicate: ({ queryKey: k }) => k[0] !== person.get() });
}
/** 伺服器先給的資料（`window.__BOOT__.data`）放進去，第一頁不用再問一次。 */
export function seedData(data: Record<string, unknown> | undefined): void {
  for (const [path, value] of Object.entries(data ?? {})) put(path.replace(/^\/api\/v3/, ""), value);
}
