/** 一次改很多位時，每一位問的都是同一句（同一位上手、同一個詞）：問過的記著，不再問第二次。只活在這一次請求裡。 */
export type Once = Map<string, Promise<unknown>>;
export function once<T>(kept: Once | undefined, key: string, ask: () => Promise<T>): Promise<T> {
  if (!kept) return ask();
  const had = kept.get(key) as Promise<T> | undefined;
  if (had) return had;
  const now = ask();
  kept.set(key, now);
  return now;
}
