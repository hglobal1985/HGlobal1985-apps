/** 最小的「大家共用的狀態」：放在 React 外面，哪裡都能讀、能改，有用到的畫面自動更新。 */
import { useSyncExternalStore } from "react";

export type Store<T> = {
  get(): T;
  /** 給新的值，或給一個「從舊的算出新的」的函式。一樣就不通知。 */
  set(next: T | ((old: T) => T)): void;
  subscribe(fn: () => void): () => void;
  /** 畫面用：只拿自己要的那一塊，其他變了不會重畫。 */
  use(): T;
  use<S>(pick: (value: T) => S): S;
};

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const subs = new Set<() => void>();
  const get = () => value;
  const subscribe = (fn: () => void) => {
    subs.add(fn);
    return () => void subs.delete(fn);
  };
  function use(): T;
  function use<S>(pick: (value: T) => S): S;
  function use<S>(pick?: (value: T) => S): T | S {
    const read = () => (pick ? pick(value) : value);
    // eslint-disable-next-line react-hooks/rules-of-hooks -- 這個函式就是給畫面呼叫的 hook，名字叫 use 才短
    return useSyncExternalStore<T | S>(subscribe, read, read);
  }
  return {
    get,
    set(next) {
      const v = typeof next === "function" ? (next as (old: T) => T)(value) : next;
      if (Object.is(v, value)) return;
      value = v;
      [...subs].forEach((fn) => fn());
    },
    subscribe,
    use,
  };
}
