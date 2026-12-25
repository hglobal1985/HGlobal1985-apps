/** 存在這個瀏覽器裡的小東西。私密模式存不了時改放記憶體，這次打開期間仍然有效。 */
function box(pick: () => Storage) {
  const memory = new Map<string, string>();
  return {
    get(key: string): string | null {
      try {
        return pick().getItem(key) ?? memory.get(key) ?? null;
      } catch {
        return memory.get(key) ?? null;
      }
    },
    set(key: string, value: string): void {
      try {
        pick().setItem(key, value);
        memory.delete(key);
      } catch {
        memory.set(key, value);
      }
    },
    del(key: string): void {
      memory.delete(key);
      try {
        pick().removeItem(key);
      } catch {
        /* 存不了的瀏覽器也沒有東西可以刪 */
      }
    },
  };
}
export const kvReady: Promise<void> = Promise.resolve();
export const kv = box(() => window.localStorage);
/** 關掉這個分頁就忘記的東西。 */
export const tabKv = box(() => window.sessionStorage);
