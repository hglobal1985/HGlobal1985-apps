/**
 * 「首頁短影音第一批已經出來了」的訊號（杜杜龍 2026-12-22 嫌第一次進短影音的瓢蟲要等約 3 秒）。
 * 其他分頁的預先載入（app/_layout.tsx 的 warmTabChunks）會等這個訊號再開始，
 * 不要跟短影音搶網路和伺服器；最多等 6 秒，沒等到也照常預載。
 */
let done: () => void = () => undefined;
const ready = new Promise<void>((r) => (done = r));

/** 短影音第一批畫出來時呼叫一次（重複呼叫沒關係）。 */
export function markFirstFeed(): void {
  done();
}

/** 等短影音第一批出來（最多 ms 毫秒）。 */
export function afterFirstFeed(ms = 6000): Promise<void> {
  return Promise.race([ready, new Promise<void>((r) => setTimeout(r, ms))]);
}
