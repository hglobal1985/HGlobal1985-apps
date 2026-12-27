/** AI助理的對話裡，兩邊來的東西怎麼排在一起（純計算，測試看 tests/weave.test.ts）。 */
type At = { at: string };
/**
 * 照時間排，舊的在上面。own 是一次 30 則接著拿的（新的在前面），還有更舊的沒拿到（more）時，
 * 另外那一份先只放到 own 最舊的那一則為止，往上捲才不會突然插進中間。
 */
export function weave<T extends At>(own: readonly T[], other: readonly T[], more: boolean): T[] {
  const from = more ? (own.at(-1)?.at ?? "") : "";
  return [...[...own].reverse(), ...other.filter((x) => x.at >= from)].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
