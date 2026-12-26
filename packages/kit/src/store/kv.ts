/**
 * 存在這支手機裡的小東西（手機 App 版）。網頁版是 kv.web.ts（localStorage）。
 * 打開 App 時先把全部讀進記憶體（kvReady），之後就能馬上拿到，畫面不會先閃一下預設值。
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const cache = new Map<string, string>();

export const kvReady: Promise<void> = AsyncStorage.getAllKeys()
  .then((keys) => AsyncStorage.multiGet(keys))
  .then((rows) => rows.forEach(([k, v]) => v !== null && !cache.has(k) && cache.set(k, v)))
  .catch(() => undefined);

export const kv = {
  get: (key: string): string | null => cache.get(key) ?? null,
  set(key: string, value: string): void {
    cache.set(key, value);
    void AsyncStorage.setItem(key, value).catch(() => undefined);
  },
  del(key: string): void {
    cache.delete(key);
    void AsyncStorage.removeItem(key).catch(() => undefined);
  },
};
/** 關掉這個分頁就忘記的東西（手機 App 沒有分頁，放記憶體就好）。 */
const tab = new Map<string, string>();
export const tabKv = {
  get: (key: string): string | null => tab.get(key) ?? null,
  set: (key: string, value: string): void => void tab.set(key, value),
  del: (key: string): void => void tab.delete(key),
};
