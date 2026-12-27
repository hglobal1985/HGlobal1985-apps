/**
 * 下一首放哪一首：像抽籤，每一首都抽過一次才重新抽，不會一直聽到同一首（杜杜龍 2026-12-27：「三首音乐要随机播放」）。
 * heard＝這一輪放過的，照先後排。記在手機裡，關掉 App 再打開也接著抽。
 */
export function pickSong(ids: readonly string[], heard: readonly string[], rand: () => number = Math.random): { id: string; heard: string[] } | null {
  if (!ids.length) return null;
  const last = heard.at(-1);
  let past = heard.filter((x) => ids.includes(x));
  let left = ids.filter((x) => !past.includes(x));
  if (!left.length) {
    // 新的一輪：剛放完的那一首不要馬上又抽到。
    past = [];
    left = ids.length > 1 ? ids.filter((x) => x !== last) : [...ids];
  }
  const id = left[Math.min(left.length - 1, Math.floor(rand() * left.length))]!;
  return { id, heard: [...past, id] };
}
